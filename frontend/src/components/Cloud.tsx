import { useEffect, useState } from "react";
import { api } from "../services/api";

export type Consent = {
  text: boolean;
  audio: boolean;
  vision: boolean;
  storage: boolean;
};
type Status = {
  consent: Consent;
  services: Record<string, string>;
  usage: Record<string, number>;
  limits: Record<string, number>;
  frames: string[];
  observations: {
    description: string;
    uncertain: boolean;
    timestamp: string;
    frames: { id: string; timestamp: string }[];
  }[];
};
export const off: Consent = {
  text: false,
  vision: false,
  storage: false,
  audio: false,
};
const labels = {
  text: "Send finalized text and compact context to Bedrock",
  vision: "Send selected frames and related text to Nova Lite",
  storage: "Save new camera frames privately in S3",
  audio: "Stream microphone audio to Amazon Transcribe",
};
export function Cloud({
  base,
  recording,
  settings,
  update,
  processing,
}: {
  base: string;
  recording: boolean;
  settings: Consent;
  update: (c: Consent) => void;
  processing: boolean;
}) {
  const [data, set] = useState<Status>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    let gone = false;
    async function refresh() {
      try {
        const status = await api<Status>(base + "/cloud");
        if (!gone && !busy) {
          set(status);
          update(status.consent);
          fail("");
        }
      } catch {
        if (!gone) {
          set(undefined);
          fail("Service status unavailable");
        }
      }
    }
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [base, processing, recording, busy]);
  async function save(next: Consent) {
    lock(true);
    try {
      const status = await api<Status>(base + "/cloud", "PUT", next);
      set(status);
      update(status.consent);
      fail("");
    } catch {
      fail("Could not update consent. Check the connection.");
    } finally {
      lock(false);
    }
  }
  const u = data?.usage,
    l = data?.limits;
  return (
    <article className="paper capture">
      <h3>Cloud services</h3>
      <small>Local recipe engine · {data ? "Connected" : "Checking"}</small>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {["Bedrock", "Vision", "Strands", "Transcribe", "S3"].map((name) => (
            <div className="line" key={name}>
              <b>
                {name === "Strands"
                  ? "Strands Agents"
                  : name === "Vision"
                    ? "Nova visual analysis"
                    : "Amazon " + name}
              </b>
              <span>
                {data.services[name] ||
                  (name === "Vision"
                    ? "Pending · no analysis"
                    : name === "Strands"
                      ? "Awaiting transcript"
                      : "Not tested this session")}
              </span>
            </div>
          ))}
          <p>
            {!settings.text
              ? "Local recipe processing"
              : data.services.Bedrock?.startsWith("Unavailable") ||
                  data.services.Bedrock?.startsWith("Verification")
                ? "Local fallback active"
                : "Bedrock requested · local fallback enabled"}
          </p>
          <details>
            <summary>Cloud consent & usage</summary>
            <p>
              Optional AWS requests may incur charges. Choices apply to this
              session. Turn them off to stop future requests. Stop recording
              before changing providers.
            </p>
            <fieldset disabled={busy || recording}>
              {(Object.keys(labels) as (keyof Consent)[]).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={settings[k]}
                    onChange={(e) =>
                      save({ ...settings, [k]: e.target.checked })
                    }
                  />{" "}
                  {labels[k]}
                </label>
              ))}
            </fieldset>
            <p>
              {u?.calls || 0}/{l?.calls} model attempts · {u?.visual || 0}/
              {l?.visual} visual attempts · {u?.input_tokens || 0} input and{" "}
              {u?.output_tokens || 0} output tokens reported · {u?.images || 0}/
              {l?.images} upload attempts ·{" "}
              {((u?.audio_bytes || 0) / 32000).toFixed(1)} s PCM received. Cloud
              window {l?.seconds}s.
            </p>
            {data.frames.map((key) => (
              <div key={key}>
                <a
                  href={"/api" + base + "/private/" + key}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open private frame {key.slice(0, 6)}
                </a>
              </div>
            ))}
          </details>
          {data.observations.map((o, i) => (
            <p key={i}>
              {o.uncertain ? "Uncertain" : "Visual observation"} ·{" "}
              {o.description} ·{" "}
              {o.frames
                .map((f) => new Date(f.timestamp).toLocaleTimeString())
                .join(" / ")}
            </p>
          ))}
        </>
      )}
    </article>
  );
}
