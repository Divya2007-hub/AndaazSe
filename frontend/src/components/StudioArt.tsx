import { useEffect, useRef } from "react";
import { AudioLines } from "lucide-react";
import "@fontsource/anton/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "../studio.css";

export function Recorder({
  children,
  status = "Ready",
  seconds = 0,
  meter = null,
}: {
  children: React.ReactNode;
  status?: string;
  seconds?: number;
  meter?: AnalyserNode | null;
}) {
  return (
    <div className="counterScene">
      <div className="counterStill" aria-hidden="true">
        <div className="teaCloth" />
        <img className="counterTea" src="/chai.webp" alt="" />
        <img className="counterSprig" src="/sprig.svg" alt="" />
        <img className="counterPepper" src="/chilli.webp" alt="" />
        <img className="counterLime" src="/lime.webp" alt="" />
      </div>
      <div className="counterDevice">
        <div className="deckFace">
          <div className="deckSpeaker" aria-hidden>
            <div />
            <span>Andaaz Se</span>
          </div>
          <div className="deckScreen">
            <div className="deckStatus" role="status">
              <i />
              {status}
            </div>
            <div className="deckTime" role="timer">
              {String(Math.floor(seconds / 60)).padStart(2, "0")}:
              {String(seconds % 60).padStart(2, "0")}
              <span> / 15:00</span>
            </div>
            <Waveform meter={meter} />
          </div>
        </div>
        <div className="deckKeys">{children}</div>
      </div>
    </div>
  );
}

export function StudioStatus({ stage }: { stage: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div className="studioStatus" ref={panel} role="status">
      <AudioLines aria-hidden size={42} />
      <h2 key={stage}>{stage}</h2>
      {stage.startsWith("Opening") && (
        <p>Allow microphone access when prompted.</p>
      )}
    </div>
  );
}
export function Waveform({ meter }: { meter: AnalyserNode | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!meter || !el || !ctx) return;
    const color = getComputedStyle(el).getPropertyValue("--leaf").trim();
    const data = new Float32Array(meter.fftSize);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      previous = -Infinity;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - previous < (reduce.matches ? 180 : 32)) return;
      previous = now;
      meter.getFloatTimeDomainData(data);
      ctx.clearRect(0, 0, 600, 100);
      ctx.fillStyle = color;
      // Plot the peak of each sample window. Silent buffers leave only the baseline.
      for (let i = 0; i < 75; i++) {
        let peak = 0;
        for (
          let j = Math.floor((i * data.length) / 75);
          j < Math.floor(((i + 1) * data.length) / 75);
          j++
        )
          peak = Math.max(peak, Math.abs(data[j]));
        const height = Math.min(100, peak * 350);
        ctx.fillRect(i * 8 + 1, 50 - height / 2, 5, height);
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, 600, 100);
    };
  }, [meter]);
  return (
    <canvas
      aria-hidden
      className="voiceTrace"
      width={600}
      height={100}
      ref={canvas}
    />
  );
}
