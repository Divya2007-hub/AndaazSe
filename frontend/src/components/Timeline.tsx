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
        if (e.currentTarget.open)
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
        <button
          key={id}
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
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
export function Archive() {
  const [clips, load] = useState<Record<string, string[]>>({});
  async function list(id: string) {
    try {
      const { recordings } = await api<{ recordings: { id: string }[] }>(
        "/sessions/" + id + "/capture",
      );
      load((old) => ({ ...old, [id]: recordings.map((r) => r.id) }));
    } catch (e) {
      fail(String(e));
    }
  }
  const [items, set] = useState<string[]>([]),
    [error, fail] = useState("");
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open)
          api<string[]>("/sessions")
            .then(set)
            .catch((e) => fail(String(e)));
      }}
    >
      <summary>My recordings</summary>
      {error}
      {items.map((id, i) => (
        <div key={id} className="paper">
          <a href={"/studio/" + id}>Open recording {i + 1}</a>{" "}
          <button onClick={() => list(id)}>Manage recordings</button>
          {clips[id]?.length === 0 && <p>No recordings left</p>}
          {clips[id]?.map((rid, n) => (
            <button
              key={rid}
              onClick={async () => {
                if (
                  !confirm(
                    "Delete this recording permanently? The recipe and transcript will stay.",
                  )
                )
                  return;
                try {
                  await api("/sessions/" + id + "/recordings/" + rid, "DELETE");
                  await list(id);
                } catch (e) {
                  fail(String(e));
                }
              }}
            >
              Delete recording {n + 1}
            </button>
          ))}
          <button
            onClick={async () => {
              try {
                const base = "/sessions/" + id;
                const { recordings } = await api<{
                  recordings: { id: string }[];
                }>(base + "/capture");
                if (!recordings.length) return alert("No recordings");
                if (
                  confirm(
                    "Delete all recordings in this session? Recipe text and transcripts will remain.",
                  )
                ) {
                  for (const r of recordings)
                    await api(base + "/recordings/" + r.id, "DELETE");
                  await list(id);
                  alert("Recording data deleted");
                }
              } catch (e) {
                fail(String(e));
              }
            }}
          >
            Delete audio
          </button>
        </div>
      ))}
    </details>
  );
}
