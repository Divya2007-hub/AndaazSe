import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { AmazonSpeech } from "../services/transcribe";
import { Cloud, off } from "./Cloud";
import { api } from "../services/api";
import { BrowserSpeech, type Transcriber } from "../services/speech";
import { useTranscript, type Frame } from "../hooks/useTranscript";
import type { State } from "../types";
type Kind = "audio" | "video";
const time = (t: string) => new Date(t).toLocaleTimeString();
export default function Capture({
  id,
  complete,
  accept,
  finish,
  drain,
}: {
  id: string;
  complete: boolean;
  accept: (s: State) => void;
  finish: () => void;
  drain: MutableRefObject<() => Promise<void>>;
}) {
  const t = useTranscript(id, accept);
  const [stream] = useState(() => new MediaStream()),
    [browserSpeech] = useState(() => new BrowserSpeech());
  const speech = useRef<Transcriber>(browserSpeech);
  const [cloud, setCloud] = useState(off),
    [provider, setProvider] = useState("Idle");
  const [duration, setDuration] = useState(600);
  useEffect(() => {
    api<{ limits: { seconds: number } }>(t.base + "/cloud")
      .then((s) => setDuration(s.limits.seconds))
      .catch(() => {});
  }, [id]);
  useEffect(() => {
    if (!cloud.audio && language === "multi") lang("hi-IN");
  }, [cloud.audio]);

  const preview = useRef<HTMLVideoElement>(null),
    panel = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  const [devices, list] = useState<MediaDeviceInfo[]>([]),
    [selection, select] = useState({ audio: "", video: "" });
  const [camera, show] = useState(false),
    [mic, hear] = useState(false),
    [consent, agree] = useState(false);
  const [language, lang] = useState("hi-IN"),
    [seconds, setSeconds] = useState(30),
    [elapsed, tick] = useState(0);
  const [interim, partial] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const [state, status] = useState<"idle" | "active" | "paused">("idle");
  const completion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (t.done) completion.current?.scrollIntoView({ block: "center" });
  }, [t.done]);
  const active = state === "active",
    recording = state !== "idle";
  const recorder = useRef<MediaRecorder | null>(null),
    rid = useRef(""),
    left = useRef(false),
    last = useRef(0);
  const download = useRef(""),
    [file, url] = useState(""),
    [typed, type] = useState("");
  const track = (kind: Kind) => stream.getTracks().find((x) => x.kind === kind);
  function release() {
    stream.getTracks().forEach((x) => {
      x.stop();
      stream.removeTrack(x);
    });
    if (preview.current) preview.current.srcObject = null;
    show(false);
    hear(false);
    partial("");
  }
  async function attempt(fn: () => Promise<void>) {
    lock(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Permission denied. Allow access in site settings or use typed input."
          : e instanceof DOMException &&
              [
                "NotFoundError",
                "NotReadableError",
                "OverconstrainedError",
              ].includes(e.name)
            ? "Device unavailable. Check the connection or choose another input."
            : String(e),
      );
    } finally {
      lock(false);
    }
  }
  async function enable(kind: Kind) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("Media unavailable. Use localhost or HTTPS.");
    const choice = selection[kind];
    const constraints = !choice
      ? true
      : ["user", "environment"].includes(choice)
        ? { facingMode: { ideal: choice } }
        : { deviceId: { exact: choice } };
    const media = await navigator.mediaDevices.getUserMedia({
      [kind]: constraints,
    });
    const device = media.getTracks()[0];
    if (left.current) {
      device.stop();
      return;
    }
    stream.addTrack(device);
    device.onended = () => {
      fail("Device disconnected. Reconnect before recording again.");
      void stop().catch((e) => fail(String(e)));
    };
    if (kind === "video") {
      show(true);
      if (preview.current) {
        preview.current.srcObject = new MediaStream([device]);
        void preview.current.play().catch(() => {
          if (device.readyState === "live")
            fail("Preview paused. Use Play preview.");
        });
      }
    } else hear(true);
    list(await navigator.mediaDevices.enumerateDevices());
  }
  function listen() {
    if (!track("audio")?.enabled) return;
    speech.current = cloud.audio
      ? new AmazonSpeech(
          t.base + "/audio/" + rid.current,
          track("audio")!,
          setProvider,
        )
      : browserSpeech;
    speech.current.start(
      language,
      partial,
      (text) => {
        t.add(text, "speech", rid.current);
        void snapshot();
      },
      fail,
    );
  }
  async function toggle(kind: Kind) {
    const device = track(kind);
    if (!device) return enable(kind);
    device.enabled = !device.enabled;
    if (kind === "video") show(device.enabled);
    else {
      hear(device.enabled);
      if (!device.enabled) {
        await speech.current.stop(true);
        partial("");
      } else if (recorder.current?.state === "recording") listen();
    }
    if (!recorder.current && !device.enabled) {
      device.stop();
      stream.removeTrack(device);
      if (kind === "video" && preview.current) preview.current.srcObject = null;
    }
  }
  const recordingPath = (key: string) => t.base + "/recordings/" + key;
  async function update(value: string) {
    await api(recordingPath(rid.current), "PUT", {
      consent: true,
      status: value,
    });
  }
  async function snapshot() {
    const v = preview.current;
    if (
      !v ||
      v.readyState < 2 ||
      !v.videoWidth ||
      !track("video")?.enabled ||
      recorder.current?.state !== "recording" ||
      Date.now() - last.current < 1500
    )
      return;
    last.current = Date.now();
    const key = rid.current,
      stamp = new Date().toISOString(),
      c = document.createElement("canvas");
    const ratio = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    c.width = v.videoWidth * ratio;
    c.height = v.videoHeight * ratio;
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        c.toBlob(resolve, "image/jpeg", 0.68),
      );
      if (
        !blob ||
        key !== rid.current ||
        recorder.current?.state !== "recording"
      )
        return;
      const r = await fetch(
        "/api" +
          t.base +
          "/frames/" +
          key +
          "?timestamp=" +
          encodeURIComponent(stamp),
        { method: "POST", body: blob },
      );
      if (!r.ok)
        throw Error(
          r.status === 413
            ? "Frame storage full. Delete older frames."
            : "Frame upload failed.",
        );
      const frame: Frame = await r.json();
      t.images((old) => [...old, frame]);
    } catch (e) {
      fail(String(e));
    }
  }
  async function begin() {
    if (!window.MediaRecorder)
      throw Error("Recording unavailable in this browser.");
    const rec = new MediaRecorder(stream),
      chunks: Blob[] = [];
    let size = 0;
    rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunks.push(e.data);
      size += e.data.size;
      if (size >= 64000000 && rec.state !== "inactive") {
        fail("64 MB reached. Recording stopped.");
        void stop().catch((e) => fail(String(e)));
      }
    };
    rec.onstop = () => {
      if (left.current) return;
      URL.revokeObjectURL(download.current);
      download.current = URL.createObjectURL(
        new Blob(chunks, { type: rec.mimeType }),
      );
      url(download.current);
    };
    rec.onerror = () => {
      fail("Recorder failed. Check devices.");
      void stop().catch((e) => fail(String(e)));
    };
    rid.current = crypto.randomUUID();
    await update("active");
    if (left.current) {
      await update("finished");
      return;
    }
    recorder.current = rec;
    try {
      rec.start(1000);
      status("active");
      tick(0);
      listen();
      void snapshot();
    } catch (e) {
      await stop();
      throw e;
    }
  }
  async function pause() {
    const rec = recorder.current!;
    if (rec.state === "recording") {
      rec.pause();
      status("paused");
      await speech.current.stop();
      partial("");
      await update("paused");
    } else {
      await update("active");
      if (left.current) return;
      rec.resume();
      status("active");
      listen();
    }
  }
  async function stop() {
    const rec = recorder.current;
    if (rec && rec.state !== "inactive") rec.stop();
    status("idle");
    const stopped = speech.current.stop();
    release();
    recorder.current = null;
    await stopped;
    partial("");
    if (rid.current) {
      await update("finished");
      rid.current = "";
    }
  }
  useEffect(() => {
    if (active && elapsed >= duration) {
      fail("Recording duration limit reached.");
      void stop().catch((e) => fail(String(e)));
    }
  }, [active, elapsed, duration]);
  drain.current = async () => {
    await stop();
    await t.flush();
  };
  useEffect(() => {
    if (complete) void stop().catch((e) => fail(String(e)));
  }, [complete]);
  useEffect(() => {
    const unload = () => {
      left.current = true;
      void speech.current.stop(true);
      const rec = recorder.current;
      if (rec && rec.state !== "inactive") rec.stop();
      release();
      if (rid.current)
        void fetch("/api" + recordingPath(rid.current), {
          method: "PUT",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "finished", consent: true }),
        }).catch(() => {});
      URL.revokeObjectURL(download.current);
    };
    window.addEventListener("pagehide", unload);
    return () => {
      window.removeEventListener("pagehide", unload);
      unload();
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => tick((v) => v + 1), 1000),
      frames = setInterval(() => void snapshot(), seconds * 1000);
    return () => {
      clearInterval(timer);
      clearInterval(frames);
    };
  }, [active, seconds]);
  useEffect(() => {
    if (follow.current && panel.current)
      panel.current.scrollTop = panel.current.scrollHeight;
  }, [t.lines, t.waiting, interim]);
  return (
    <>
      {!complete && (
        <fieldset disabled={busy} className="paper capture">
          <div className="camera">
            <video
              ref={preview}
              autoPlay
              playsInline
              muted
              hidden={!camera}
              className="w-full"
            />
            {camera && error.includes("Play preview") && (
              <button
                className="btn"
                onClick={() =>
                  attempt(async () => {
                    await preview.current?.play();
                  })
                }
              >
                Play preview
              </button>
            )}
            {!camera && <h3>Camera off</h3>}
            <div aria-live="polite">
              {active ? "Recording" : recording ? "Paused" : "Preview"} ·{" "}
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}{" "}
              · Mic {mic ? "on" : "off"}
            </div>
          </div>
          {(["video", "audio"] as Kind[]).map((kind) => {
            const video = kind === "video",
              device = track(kind);
            return (
              <div key={kind} className="device">
                <select
                  aria-label={video ? "Camera device" : "Microphone device"}
                  disabled={recording || !!device}
                  value={selection[kind]}
                  onChange={(e) =>
                    select({ ...selection, [kind]: e.target.value })
                  }
                >
                  <option value="">
                    Default {video ? "camera" : "microphone"}
                  </option>
                  {video && (
                    <>
                      <option value="environment">Rear camera</option>
                      <option value="user">Front camera</option>
                    </>
                  )}
                  {devices
                    .filter((d) => d.kind === kind + "input" && d.deviceId)
                    .map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || "Device " + (i + 1)}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={recording && !device}
                  onClick={() => attempt(() => toggle(kind))}
                >
                  {video
                    ? camera
                      ? "Camera off"
                      : "Enable camera"
                    : mic
                      ? "Mute mic"
                      : device
                        ? "Unmute mic"
                        : "Enable mic"}
                </button>
              </div>
            );
          })}
          <small>Turn devices off to switch inputs before recording.</small>
          <label>
            Speech language
            <select
              disabled={recording}
              value={language}
              onChange={(e) => lang(e.target.value)}
            >
              <option value="hi-IN">Hindi (India)</option>
              <option value="en-IN">English (India)</option>
              {cloud.audio && (
                <option value="multi">Hindi + English · automatic</option>
              )}
            </select>
          </label>
          <p>
            {cloud.audio
              ? "Amazon Transcribe · " + provider
              : browserSpeech.supported
                ? "Browser-based development transcription. Speech may use a remote service and the default microphone. Hinglish accuracy varies."
                : "Browser speech unavailable. Use typed transcript below."}
          </p>
          <label>
            Save camera frames every
            <select
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value))}
            >
              {[10, 30, 60, 120].map((n) => (
                <option key={n} value={n}>
                  {n} seconds
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={consent}
              disabled={recording}
              onChange={(e) => agree(e.target.checked)}
            />{" "}
            I consent to recording enabled inputs, the selected speech provider
            and local storage of transcripts and camera frames, including around
            speech.
          </label>
          <div className="actions">
            {recording ? (
              <>
                <button className="btn outline" onClick={() => attempt(pause)}>
                  {active ? "Pause" : "Resume"}
                </button>
                <button className="btn" onClick={() => attempt(stop)}>
                  Finish recording
                </button>
              </>
            ) : (
              <button
                className="btn"
                disabled={!consent || (!mic && !camera)}
                onClick={() => attempt(begin)}
              >
                Start recording
              </button>
            )}
            {file && (
              <a download="AndaazSe-recording" href={file}>
                Download last recording
              </a>
            )}
          </div>
          <p>
            Recording stays in this tab until replaced or you leave. Download
            before finishing cooking. Limit about 64 MB.
          </p>
        </fieldset>
      )}
      <Cloud
        base={t.base}
        recording={recording || busy || complete}
        settings={cloud}
        update={setCloud}
        processing={!!t.waiting.length}
      />
      <article className="paper capture">
        <h3>Live transcript</h3>
        <small role="status">
          {t.waiting.length
            ? "Processing context?"
            : "Ready for the next instruction"}
        </small>
        {(error || t.error) && <p role="alert">{error || t.error}</p>}
        <div
          ref={panel}
          className="segments"
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 50;
          }}
        >
          {!t.lines.length && !t.waiting.length && (
            <p>Final speech and typed entries appear here.</p>
          )}
          {t.lines.map((l) => (
            <div key={l.id}>
              <small>
                {time(l.timestamp)} · {l.source} · Final
              </small>
              <div>{l.text}</div>
              {l.original !== l.text && <div>Original · {l.original}</div>}
              <div>
                {l.proposals?.length
                  ? l.proposals
                      .map((p) =>
                        p.status === "unresolved"
                          ? "Unresolved estimate ? see review panel"
                          : p.action === "ignore"
                            ? "Conversation only"
                            : p.action === "negative"
                              ? "No addition"
                              : p.action === "fragment"
                                ? "Waiting for more detail"
                                : p.action,
                      )
                      .join(" ? ")
                  : l.processed
                    ? "Processed · see event history"
                    : l.proposal.kind === "unresolved"
                      ? "Unresolved estimate · enter quantity manually"
                      : l.proposal.kind === "correction"
                        ? "Correction · edit the addition manually"
                        : [
                            l.proposal.kind,
                            l.proposal.ingredient,
                            l.proposal.quantity,
                            l.proposal.unit,
                          ].join(" ")}
              </div>
              {!complete && (
                <div className="actions">
                  <button onClick={() => t.change(l, true)}>
                    Correct text
                  </button>
                  {!l.proposals?.length &&
                    !l.processed &&
                    ["proposal", "add", "plan", "observation"].includes(
                      l.proposal.kind,
                    ) && (
                      <button onClick={() => t.change(l, false)}>
                        {l.proposal.kind === "observation"
                          ? "Save as cue"
                          : "Confirm event"}
                      </button>
                    )}
                </div>
              )}
            </div>
          ))}
          {t.waiting.map((l) => (
            <div key={l.id}>
              {time(l.timestamp)} · Pending · {l.text}
            </div>
          ))}
          {interim && <em>Interim · {interim}</em>}
        </div>
        {!complete && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              t.add(typed, "typed", recording ? rid.current : undefined);
              type("");
              void snapshot();
            }}
          >
            <label>
              Typed transcript fallback
              <input
                required
                maxLength={2000}
                value={typed}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <button className="btn outline" disabled={!typed.trim()}>
              Submit transcript
            </button>
          </form>
        )}
        {t.done && !complete && (
          <div ref={completion} role="alert">
            <h3>Is the dish ready?</h3>
            <button className="btn" disabled={busy} onClick={finish}>
              Finish & review
            </button>{" "}
            <button onClick={() => t.promptDone(false)}>Keep cooking</button>
          </div>
        )}
      </article>
      <article className="paper capture">
        <h3>Visual evidence · {t.frames.length}/100</h3>
        {!t.frames.length && <p>No saved frames.</p>}
        <div className="grid grid-cols-2 gap-3 max-h-96 overflow-auto">
          {t.frames.map((f) => (
            <figure key={f.id}>
              <img
                loading="lazy"
                src={"/api" + t.base + "/frames/" + f.id}
                alt={"Kitchen at " + time(f.timestamp)}
              />
              <figcaption>
                {time(f.timestamp)}{" "}
                <button
                  onClick={() =>
                    attempt(async () => {
                      await api(t.base + "/frames/" + f.id, "DELETE");
                      t.images((old) => old.filter((x) => x.id !== f.id));
                    })
                  }
                >
                  Delete frame
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      </article>
    </>
  );
}
