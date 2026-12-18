import { useEffect, useRef } from "react";
import { AudioLines } from "lucide-react";
import "@fontsource/anton/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "../studio.css";

export function StudioTitle() {
  return (
    <div className="voiceTitle">
      <div className="vkLabel">
        <AudioLines aria-hidden />
        The Voice Kitchen
      </div>
      <h1>
        LESS TYPING.
        <br />
        <span>MORE TALKING.</span>
      </h1>
      <p>Turn your kitchen conversations into recipes.</p>
    </div>
  );
}

export function Orb({
  children,
  meter,
}: {
  children: React.ReactNode;
  meter?: AnalyserNode | null;
}) {
  return (
    <div className="orbField">
      <svg
        className="orbMesh"
        aria-hidden
        viewBox="0 0 720 240"
        preserveAspectRatio="none"
      >
        {Array.from({ length: 21 }, (_, i) => (
          <path
            key={i}
            d={`M-10 ${101 + i * 2} C130 ${50 + 7 * i},170 ${270 - 10 * i},360 120 S590 ${-20 + 12 * i},730 ${120 - i}`}
          />
        ))}
      </svg>
      <Waveform meter={meter ?? null} />
      <div className="orbHalo">{children}</div>
    </div>
  );
}

export function StudioStatus({ stage }: { stage: string }) {
  const opening = stage.startsWith("Opening");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, []);
  return (
    <div ref={panel} className="studioStatus" role="status">
      <div className="vkLabel">
        <AudioLines aria-hidden />
        The Voice Kitchen
      </div>
      {!opening && (
        <div className="signalToText" aria-hidden>
          {[32, 68, 45, 92, 26, 60].map((height, i) => (
            <i key={i} style={{ height, animationDelay: i * 0.07 + "s" }} />
          ))}
        </div>
      )}
      <h2 key={stage}>{stage}</h2>
      {opening && <p>Allow microphone access when prompted.</p>}
    </div>
  );
}

export function Waveform({ meter }: { meter: AnalyserNode | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!meter || !el || !ctx) return;
    const color = ctx.createLinearGradient(0, 0, 600, 0);
    color.addColorStop(0, "#c8b9ff");
    color.addColorStop(1, "#ff7849");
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
