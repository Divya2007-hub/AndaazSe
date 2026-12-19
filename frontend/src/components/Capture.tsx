import { Dialog } from "./Recipe";
import { useBlocker } from "react-router-dom";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Mic, Square, Languages, ChevronDown } from "lucide-react";
import { Recorder, StudioStatus } from "./StudioArt";
import { api } from "../services/api";
import { AmazonSpeech } from "../services/transcribe";
import { BrowserSpeech, type Transcriber } from "../services/speech";
import { useTranscript } from "../hooks/useTranscript";
import type { State } from "../types";

export default function Capture({
  id,
  accept,
  complete,
  finish,
  drain,
}: {
  id: string;
  accept: (s: State) => void;
  complete: boolean;
  finish: () => void;
  drain: MutableRefObject<() => Promise<void>>;
}) {
  const t = useTranscript(id, accept);
  const [language, lang] = useState("hi-IN"),
    [mode, choose] = useState("amazon"),
    [store, save] = useState(false),
    [asking, ask] = useState(false),
    [consent, agree] = useState(false),
    [active, setActive] = useState(false),
    [stage, setStage] = useState(""),
    [error, fail] = useState(""),
    [partial, hear] = useState(""),
    [elapsed, tick] = useState(0),
    [status, report] = useState(""),
    [quiet, silence] = useState(false);
  const rec = useRef<MediaRecorder | null>(null),
    speech = useRef<Transcriber | null>(null),
    rid = useRef(""),
    chunks = useRef<Blob[]>([]),
    interval = useRef(0),
    audio = useRef<AudioContext | null>(null),
    mounted = useRef(true),
    stopping = useRef(false),
    failed = useRef(false),
    received = useRef(false);
  const analyser = useRef<AnalyserNode | null>(null);
  const desk = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active && !stage)
      desk.current
        ?.closest(".studioSpread")
        ?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [active, stage]);
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = transcript.current;
    if (box && active) box.scrollTop = box.scrollHeight;
  }, [t.lines, t.waiting, partial, active]);
  const path = () => t.base + "/recordings/" + rid.current;
  function release() {
    clearInterval(interval.current);
    rec.current?.stream.getTracks().forEach((x) => x.stop());
    void audio.current?.close().catch(() => {});
    audio.current = null;
    analyser.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
      void speech.current?.stop(true);
    };
  }, []);
  drain.current = async () => {
    await t.flush();
  };
  const [paused, setPaused] = useState(false),
    [switching, setSwitching] = useState(false);
  const clock = useRef({ since: 0, accumulated: 0 });
  function recordedMs() {
    const { since, accumulated } = clock.current;
    return accumulated + (since ? performance.now() - since : 0);
  }
  function listen(
    stream: MediaStream,
    registration: Promise<unknown>,
    prepared: AudioContext | undefined,
    offset: number,
  ) {
    const engine = (speech.current =
      mode === "amazon"
        ? new AmazonSpeech(
            t.base + "/audio/" + rid.current,
            stream.getAudioTracks()[0],
            report,
            registration,
            prepared,
          )
        : new BrowserSpeech());
    report(mode === "amazon" ? "Connecting" : "Browser speech");
    if (!engine.supported)
      throw Error("Browser speech unavailable. Choose Amazon Transcribe.");
    engine.start(
      language,
      hear,
      (
        text: string,
        meta?: { start_seconds?: number; end_seconds?: number },
      ) => {
        if (mounted.current && text.trim()) {
          received.current = true;
          t.add(
            text,
            "speech",
            rid.current,
            meta && {
              ...meta,
              start_seconds:
                meta.start_seconds == null
                  ? undefined
                  : Math.min(900, meta.start_seconds + offset),
              end_seconds:
                meta.end_seconds == null
                  ? undefined
                  : Math.min(900, meta.end_seconds + offset),
            },
          );
        }
      },
      (reason) => {
        if (!mounted.current) return;
        failed.current = true;
        const messages: Record<string, string> = {
          RecordingLimit:
            "The shared monthly transcription allowance cannot cover another session. Try again next month.",
          SessionLimit:
            "This recipe has reached its audio or connection limit. Review your saved words.",
          SessionInvalid:
            "This session is no longer active. Check your sign-in.",
          StreamBusy:
            "The previous stream is still closing. Pause and resume in a moment.",
          LimitExceededException:
            "Amazon Transcribe is at capacity. Try again later.",
          BadRequestException:
            "Amazon Transcribe rejected this audio or language setting.",
          InvalidAudio: "The audio format or sending speed was rejected.",
          network:
            "The speech connection could not recover. Check your network, then pause and resume.",
          registration:
            "Could not register the recording. Check your connection.",
          capture: "Could not process microphone audio for live speech.",
          timeout:
            "The last words did not arrive in time. Check your transcript for gaps.",
        };
        fail(
          mode === "browser"
            ? "Browser speech recognition was interrupted. Check browser permissions and your connection."
            : (messages[reason] ??
                (/credential|expired|token|accessdenied|signature/i.test(reason)
                  ? "AWS speech access failed. The app owner needs to check the server's AWS permissions."
                  : "The transcription service was interrupted. Check your saved words, then pause and resume.")),
        );
      },
    );
  }
  async function togglePause() {
    const recorder = rec.current;
    if (!recorder || switching || stopping.current) return;
    setSwitching(true);
    try {
      if (recorder.state === "recording") {
        if (recordedMs() >= 900000) {
          void end();
          return;
        }
        recorder.pause();
        clock.current = { accumulated: recordedMs(), since: 0 };
        setPaused(true);
        recorder.stream
          .getAudioTracks()
          .forEach((track) => (track.enabled = false));
        const old = speech.current;
        speech.current = null;
        await old?.stop();
        await api(path(), "PUT", {
          status: "paused",
          consent: true,
          language,
          active_seconds: Math.min(900, clock.current.accumulated / 1000),
        });
      } else if (recorder.state === "paused") {
        const prepared =
          mode === "amazon" ? await AmazonSpeech.prepare() : undefined;
        try {
          await api(path(), "PUT", {
            status: "active",
            consent: true,
            language,
          });
          if (!mounted.current || stopping.current) {
            await prepared?.close();
            return;
          }
          failed.current = false;
          fail("");
          hear("");
          silence(false);
          listen(
            recorder.stream,
            Promise.resolve(),
            prepared,
            clock.current.accumulated / 1000,
          );
          recorder.stream
            .getAudioTracks()
            .forEach((track) => (track.enabled = true));
          recorder.resume();
          clock.current.since = performance.now();
          setPaused(false);
        } catch (e) {
          await prepared?.close();
          throw e;
        }
      }
    } catch {
      fail(
        "Recording paused. Check your connection, then resume or end the recording.",
      );
    } finally {
      setSwitching(false);
    }
  }
  async function begin() {
    if (!consent || !asking) return;
    ask(false);
    setStage("Opening your microphone");
    fail("");
    failed.current = false;
    received.current = false;
    report("");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setStage("");
      fail(
        "Microphone recording needs HTTPS or localhost and a recent browser such as Edge or Chrome.",
      );
      return;
    }
    let stream: MediaStream | undefined;
    let prepared: AudioContext | undefined;
    try {
      if (mode === "amazon") prepared = await AmazonSpeech.prepare();
      rid.current = crypto.randomUUID();
      chunks.current = [];
      await api(t.base + "/cloud", "PUT", {
        audio: mode === "amazon",
        text: consent,
        storage: store,
      });
      if (!mounted.current) {
        await prepared?.close();
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      rec.current = recorder;
      if (!mounted.current) {
        release();
        await prepared?.close();
        return;
      }
      const registration = api(path(), "PUT", {
        status: "active",
        consent: true,
        language,
      });
      let bytes = 0;
      recorder.ondataavailable = (e) => {
        if (e.data.size) {
          chunks.current.push(e.data);
          bytes += e.data.size;
          if (bytes > 60 * 1024 * 1024 && recorder.state === "recording")
            void end();
        }
      };
      const interrupted = () => {
        if (!mounted.current || stopping.current) return;
        failed.current = true;
        fail(
          "Recording stopped. Check your microphone connection and start again.",
        );
        void end();
      };
      recorder.onerror = interrupted;
      stream.getAudioTracks()[0].onended = interrupted;
      recorder.start(1000);
      setActive(true);
      setStage("");
      tick(0);
      silence(false);
      hear("");
      setPaused(false);
      clock.current = { since: performance.now(), accumulated: 0 };
      const start = Date.now();
      const ctx = (audio.current = new AudioContext());
      const meter = ctx.createAnalyser();
      analyser.current = meter;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      ctx.createMediaStreamSource(stream).connect(meter);
      const samples = new Uint8Array(meter.fftSize);
      let last = start;
      interval.current = window.setInterval(() => {
        if (recorder.state !== "recording") return;
        meter.getByteTimeDomainData(samples);
        if (samples.some((x) => Math.abs(x - 128) > 6)) last = Date.now();
        silence(Date.now() - last > 3000);
        const seconds = Math.min(900, Math.floor(recordedMs() / 1000));
        tick(seconds);
        if (seconds >= 900) void end();
      }, 500);
      listen(stream, registration, prepared, 0);
      await registration;
    } catch (e) {
      void speech.current?.stop(true);
      if (prepared && prepared.state !== "closed")
        void prepared.close().catch(() => {});
      speech.current = null;
      stream?.getTracks().forEach((x) => x.stop());
      release();
      rec.current = null;
      setActive(false);
      fail(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Allow microphone access in your browser to start recording."
          : e instanceof DOMException && e.name === "NotFoundError"
            ? "No microphone found. Connect one and try again."
            : e instanceof DOMException && e.name === "NotReadableError"
              ? "Your microphone is unavailable. Close other apps using it and check Windows microphone settings."
              : mode === "amazon" && !prepared
                ? "Live audio processing is unavailable. Choose browser speech under Recording options & privacy."
                : !stream
                  ? "We couldn’t open your microphone. Check your browser settings."
                  : "We couldn’t start recording. Check your connection and try again.",
      );
    } finally {
      setStage("");
    }
  }
  async function end() {
    if (stopping.current) return;
    stopping.current = true;
    try {
      const recorder = rec.current;
      if (recorder && (speech.current || recorder.state !== "inactive")) {
        setStage("Finishing the recording");
        const stopped = new Promise<void>(
          (resolve) => (recorder.onstop = () => resolve()),
        );
        const running = recorder.state !== "inactive";
        clock.current = { since: 0, accumulated: recordedMs() };
        if (running) recorder.stop();
        const finalSpeech = speech.current?.stop();
        speech.current = null;
        if (running) await stopped;
        release();
        setActive(false);
        setStage("Receiving the last spoken words");
        await finalSpeech;
      }
      if (recorder && store && chunks.current.length) {
        setStage("Saving your private audio");
        const blob = new Blob(chunks.current, {
          type: recorder.mimeType.split(";")[0],
        });
        const response = await fetch("/api" + path() + "/audio", {
          method: "POST",
          body: blob,
        });
        if (!response.ok)
          throw Error(
            "Audio upload failed. Retry, or untick storage and continue without saving audio.",
          );
      }
      setStage("Checking ingredients and cooking instructions");
      await t.flush();
      if (recorder) {
        await api(path(), "PUT", {
          status: "finished",
          active_seconds: Math.min(900, recordedMs() / 1000),
          consent: true,
          language,
        });
        rec.current = null;
        chunks.current = [];
      }
      if (failed.current) return;
      if (recorder && !received.current) {
        fail(
          "No words were recognised. Check the microphone and selected language, then record again.",
        );
        return;
      }
      finish();
    } catch (e) {
      fail(String(e));
    } finally {
      setStage("");
      stopping.current = false;
    }
  }
  const capturing = active || !!stage || !!rec.current;
  const blocker = useBlocker(capturing);
  useEffect(() => {
    if (!capturing) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [capturing]);
  if (complete) return <p>Your recording has finished.</p>;
  if (stage) return <StudioStatus stage={stage} />;
  const stopped = !!rec.current && !active;
  const seconds = active || stopped ? elapsed : 0;
  return (
    <article className={"studioSpread" + (active && !paused ? " onAir" : "")}>
      <h1>
        {paused && active
          ? "Recording paused"
          : active
            ? "Recording your recipe"
            : "Record a recipe"}
      </h1>
      <Recorder
        meter={active && !paused ? analyser.current : null}
        seconds={seconds}
        status={
          active
            ? paused
              ? "Paused"
              : failed.current
                ? "Recording audio only"
                : "Recording"
            : stopped
              ? "Stopped"
              : mode === "demo"
                ? "Sample recipe"
                : "Standby"
        }
      >
        {active || rec.current ? (
          <>
            {active && (
              <button
                type="button"
                className="btn outline"
                disabled={switching}
                onClick={togglePause}
              >
                {paused ? "Resume" : "Pause"}
              </button>
            )}
            <button className="voiceAction" disabled={switching} onClick={end}>
              <Square />
              {active ? "End Recording" : "Retry finishing"}
            </button>
          </>
        ) : mode === "demo" ? (
          <button
            className="voiceAction"
            onClick={() => {
              t.add(
                "Sabse pehle do katori gajar le lo. Ab ismein do chamach ghee daalenge. Thodi si chini daal dena. Isko achhe se bhun lo. Jab gajar soft ho jaye tab doodh daalna. Phir isko pakne dena jab tak doodh achhe se reduce na ho jaye.",
                "typed",
              );
              void end();
            }}
          >
            Try the sample
          </button>
        ) : (
          <button
            className="voiceAction"
            onClick={() => {
              agree(false);
              save(false);
              ask(true);
            }}
          >
            <Mic size={36} /> Start Recording
          </button>
        )}
      </Recorder>
      <div ref={desk} className="voiceDesk">
        {blocker.state === "blocked" && (
          <p role="alert">
            Please finish the recording before leaving this page.
          </p>
        )}
        {stopped && <p>Recording stopped. Your audio is ready to save.</p>}
        {active && (
          <p role="status" className="voicePrompt">
            {paused
              ? "Paused. Your timer and audio are on hold."
              : failed.current
                ? "Live transcription stopped. End Recording when you’re ready."
                : status === "Reconnecting"
                  ? "Reconnecting to speech… Your recording continues."
                  : status === "Recovered"
                    ? "Listening again. Check the last few words for gaps."
                    : quiet
                      ? "Still listening. Continue whenever you’re ready."
                      : status === "Connecting"
                        ? "Connecting to the speech service…"
                        : "Listening to your recipe… Pause whenever you like."}
          </p>
        )}
        <fieldset hidden={active || !!rec.current}>
          <label className="voiceLanguage">
            <Languages aria-hidden /> Language
            <select value={language} onChange={(e) => lang(e.target.value)}>
              <option value="hi-IN">हिन्दी · Hindi</option>
              <option value="gu-IN">ગુજરાતી · Gujarati</option>
              <option value="en-IN">English</option>
              {mode === "amazon" && (
                <option value="multi">Hindi and English · automatic</option>
              )}
            </select>
            <ChevronDown aria-hidden />
          </label>
          <details className="options">
            <summary>Recording options &amp; privacy</summary>
            <label>
              Transcription
              <select
                value={mode}
                onChange={(e) => {
                  choose(e.target.value);
                  if (language === "multi") lang("hi-IN");
                  agree(false);
                  save(false);
                }}
              >
                <option value="amazon">Cloud speech recognition</option>
                <option value="browser">Use browser speech</option>
                <option value="demo">Try a sample recipe</option>
              </select>
            </label>
            <p>
              Amazon Transcribe or your browser turns speech into text. Google
              Gemini or Ollama may process your transcript. Private recordings
              use Amazon S3. You can delete the audio later without losing your
              recipe.
            </p>
          </details>
        </fieldset>
        {asking && (
          <Dialog title="Before you record" close={() => ask(false)}>
            <label className="voicePermission">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              <span>
                <strong>Allow recording and transcription</strong>I agree to
                record my voice and let{" "}
                {mode === "amazon"
                  ? "Amazon Transcribe"
                  : "my browser’s speech service"}{" "}
                turn it into text. My words will be saved and may be analysed
                online to create this recipe.
              </span>
            </label>
            <label className="voicePermission">
              <input
                type="checkbox"
                checked={store}
                onChange={(e) => save(e.target.checked)}
              />
              <span>
                <strong>Save audio privately (optional)</strong>
                Keep the cook’s voice for playback. You can share it later with
                a private circle if the cook agrees.
              </span>
            </label>
            <div className="dialogBottom">
              <button type="button" onClick={() => ask(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                disabled={!consent}
                onClick={begin}
              >
                <Mic size={18} /> Start Recording
              </button>
            </div>
          </Dialog>
        )}
        {(error || t.error) && <p role="alert">{error || t.error}</p>}
        {!active && !rec.current && mode !== "demo" && (
          <p className="voiceLimit">Up to 15 minutes per recording.</p>
        )}
        {!active && !stopped && (
          <details className="vkTips">
            <summary>Recording tips</summary>
            <p>
              Keep the microphone close and away from the stove. Name the dish
              first, then describe each step. Silence won’t stop the recording.
            </p>
          </details>
        )}
        {(active || t.lines.length > 0 || t.waiting.length > 0) && (
          <>
            <h3>Your words</h3>
            <div ref={transcript} aria-live="polite" className="segments">
              {t.lines.map((x) => (
                <div key={x.id}>
                  {active ? (x.original ?? x.text) : x.text}{" "}
                  {!active && (
                    <button onClick={() => t.change(x, true)}>
                      Edit words
                    </button>
                  )}
                </div>
              ))}
              {t.waiting.map((x) => (
                <p key={x.id}>{x.text}</p>
              ))}
              {partial && <p>{partial}</p>}
              {!failed.current &&
                !partial &&
                !t.lines.length &&
                !t.waiting.length && (
                  <p>Your words will appear here as you speak.</p>
                )}
            </div>
          </>
        )}
        {!active && !rec.current && t.lines.length > 0 && (
          <button className="btn outline" onClick={finish}>
            Review recipe
          </button>
        )}
      </div>
    </article>
  );
}
