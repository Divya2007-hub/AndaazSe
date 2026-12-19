import type { State } from "../types";
import { api } from "../services/api";
import { useState } from "react";

export type Evidence = {
  id: string;
  timestamp: string;
  kind: string;
  text: string;
  ingredient?: string;
  replacement?: string;
  quantity?: string;
  unit?: string;
  target?: string;
  segments?: string[];
};
export function Timeline({ s }: { s: State }) {
  const [audio, setAudio] = useState<string[]>([]);
  const [error, fail] = useState("");
  const [deleting, setDeleting] = useState("");
  const base = "/sessions/" + s.session_id;
  const rows =
    s.reconciliation?.timeline.filter(
      (r) => r.kind === "speech" || r.kind === "typed",
    ) || [];
  if (!s.complete) return null;
  return (
    <details
      className="fold tools"
      onToggle={(e) => {
        if (e.currentTarget.open && !deleting)
          api<{ recordings: string[] }>(base + "/cloud")
            .then((r) => setAudio(r.recordings))
            .catch(() => fail("Couldn’t check for saved audio."));
      }}
    >
      <summary>Original words &amp; recordings</summary>
      {rows.map((r, i) => (
        <p key={i}>{r.text}</p>
      ))}
      {!rows.length && <p>No spoken words saved.</p>}
      {audio.map((id, i) => (
        <div className="flex flex-wrap items-center gap-4" key={id}>
          <button
            type="button"
            disabled={!!deleting}
            className="btn outline"
            onClick={async () => {
              try {
                const { url } = await api<{ url: string }>(
                  base + "/private/" + id + "/link",
                  "POST",
                );
                const link = document.createElement("a");
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.href = url;
                link.click();
              } catch {
                fail("Couldn’t open the recording. Please try again.");
              }
            }}
          >
            Open private recording {audio.length > 1 ? i + 1 : ""} ↗
          </button>
          <button
            type="button"
            disabled={!!deleting}
            aria-label={"Delete recording " + (i + 1)}
            onClick={async () => {
              if (
                !confirm(
                  "Permanently delete this recording? Your recipe and transcript will stay.",
                )
              )
                return;
              setDeleting(id);
              fail("");
              try {
                await api(base + "/recordings/" + id, "DELETE");
                setAudio((current) => current.filter((key) => key !== id));
                window.dispatchEvent(
                  new CustomEvent("recording-deleted", {
                    detail: { session: s.session_id, id },
                  }),
                );
              } catch (e) {
                fail(
                  e instanceof Error
                    ? e.message
                    : "Couldn’t delete the recording. Try again.",
                );
              } finally {
                setDeleting("");
              }
            }}
          >
            {deleting === id ? "Deleting…" : "Delete recording"}
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
