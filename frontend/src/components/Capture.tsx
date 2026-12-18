import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Mic, Square, LoaderCircle } from "lucide-react";
import { motion } from "framer-motion";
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
    failed = useRef(false);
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
  async function begin() {
    setStage("Opening your microphone");
    fail("");
    failed.current = false;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      rec.current = recorder;
      rid.current = crypto.randomUUID();
      chunks.current = [];
      await api(t.base + "/cloud", "PUT", {
        audio: mode === "amazon",
        text: consent,
        storage: store,
      });
      await api(path(), "PUT", { status: "active", consent: true, language });
      if (!mounted.current) {
        release();
        return;
      }
      let bytes = 0;
      recorder.ondataavailable = (e) => {
        if (e.data.size) {
          chunks.current.push(e.data);
          bytes += e.data.size;
          if (bytes > 60 * 1024 * 1024 && recorder.state === "recording")
            void end();
        }
      };
      recorder.onerror = () =>
        fail("Recording error. End recording to review the transcript.");
      recorder.start(1000);
      setActive(true);
      tick(0);
      silence(false);
      hear("");
      const start = Date.now();
      const ctx = (audio.current = new AudioContext());
      const meter = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(meter);
      const samples = new Uint8Array(meter.fftSize);
      let last = start;
      interval.current = window.setInterval(() => {
        meter.getByteTimeDomainData(samples);
        if (samples.some((x) => Math.abs(x - 128) > 6)) last = Date.now();
        silence(Date.now() - last > 3000);
        const seconds = Math.floor((Date.now() - start) / 1000);
        tick(seconds);
        if (seconds >= 600) void end();
      }, 500);
      const engine = (speech.current =
        mode === "amazon"
          ? new AmazonSpeech(
              t.base + "/audio/" + rid.current,
              stream.getAudioTracks()[0],
              report,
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
          if (mounted.current) t.add(text, "speech", rid.current, meta);
        },
        () => {
          failed.current = true;
          fail(
            "We couldn’t keep up with your words. Recording continues. Check the transcript for gaps.",
          );
        },
      );
    } catch (e) {
      stream?.getTracks().forEach((x) => x.stop());
      release();
      rec.current = null;
      setActive(false);
      fail(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Allow microphone access in your browser to start recording."
          : "We couldn’t start recording. Check your microphone or choose another option under Recording options & privacy.",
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
      if (recorder && recorder.state !== "inactive") {
        setStage("Finishing the recording");
        const stopped = new Promise<void>(
          (resolve) => (recorder.onstop = () => resolve()),
        );
        recorder.stop();
        const finalSpeech = speech.current?.stop();
        await stopped;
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
          consent: true,
          language,
        });
        rec.current = null;
        chunks.current = [];
      }
      if (failed.current) {
        fail(
          "Transcription was interrupted. Check for gaps before reviewing, or start another recording with browser speech.",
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
  if (complete) return <p>Your recording has finished.</p>;
  if (stage)
    return (
      <motion.article
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="paper center"
        role="status"
      >
        <LoaderCircle className="animate-spin mx-auto" />
        <h2>{stage}</h2>
      </motion.article>
    );
  return (
    <article className={"paper capture" + (active ? " recording" : "")}>
      <div className="center recorderTop">
        <div className="eyebrow">{active ? "Recording" : "Family recipes"}</div>
        <h1>{active ? "Listening to your recipe…" : "Record your recipe"}</h1>
        {active ? (
          <>
            <div className="soundMark">
              <Mic size={42} />
            </div>
            <div className="clock" role="timer">
              {String(Math.floor(elapsed / 60)).padStart(2, "0")}:
              {String(elapsed % 60).padStart(2, "0")}
            </div>
            <p role="status">
              {quiet
                ? "Still listening. Continue whenever you’re ready."
                : status === "Connecting"
                  ? "Connecting to the speech service…"
                  : "Speak naturally and pause whenever you like."}
            </p>
          </>
        ) : (
          <p>Talk us through your dish, one step at a time.</p>
        )}
      </div>
      <fieldset hidden={active || !!rec.current}>
        <label>
          Language
          <select value={language} onChange={(e) => lang(e.target.value)}>
            <option value="hi-IN">हिन्दी · Hindi</option>
            <option value="gu-IN">ગુજરાતી · Gujarati</option>
            <option value="en-IN">English</option>
            {mode === "amazon" && (
              <option value="multi">Hindi and English · automatic</option>
            )}
          </select>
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
            Gemini or Ollama may process your transcript. Private recordings use
            Amazon S3. You can delete the audio later without losing your
            recipe.
          </p>
        </details>
        {mode !== "demo" && (
          <label className="permission">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => agree(e.target.checked)}
            />{" "}
            <span>
              I agree to record my voice, save my words and let{" "}
              {mode === "amazon"
                ? "a cloud speech service"
                : "my browser’s speech service"}{" "}
              transcribe them. My words may be analysed online to write this
              recipe.
            </span>
          </label>
        )}
      </fieldset>
      {!active && mode !== "demo" && (
        <label className="permission">
          <input
            disabled={active}
            type="checkbox"
            checked={store}
            onChange={(e) => save(e.target.checked)}
          />{" "}
          <span>Save my original audio privately online (optional)</span>
        </label>
      )}
      {active || rec.current ? (
        <>
          {!active && <p>Recording stopped. Your audio is ready to save.</p>}
          <button className="btn record" onClick={end}>
            <Square />
            {active ? "End Recording" : "Retry finishing"}
          </button>
        </>
      ) : mode === "demo" ? (
        <button
          className="btn record"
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
        <button className="btn record" disabled={!consent} onClick={begin}>
          <Mic size={36} /> Start Recording
        </button>
      )}
      {(error || t.error) && <p role="alert">{error || t.error}</p>}
      {!active && !rec.current && mode !== "demo" && (
        <p className="limit">Up to 10 minutes per recording</p>
      )}
      {(active || t.lines.length > 0 || t.waiting.length > 0) && (
        <>
          <h3>Your words</h3>
          <div ref={transcript} aria-live="polite" className="segments">
            {t.lines.map((x) => (
              <div key={x.id}>
                {x.text}{" "}
                {!active && (
                  <button onClick={() => t.change(x, true)}>Edit words</button>
                )}
              </div>
            ))}
            {t.waiting.map((x) => (
              <p key={x.id}>{x.text} · Writing this down…</p>
            ))}
            {partial && <p>{partial}</p>}
            {!partial && !t.lines.length && !t.waiting.length && (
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
    </article>
  );
}
