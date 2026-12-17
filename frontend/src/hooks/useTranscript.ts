import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import type { State } from "../types";
export type Line = {
  id: string;
  timestamp: string;
  text: string;
  source: "typed" | "speech";
  recording?: string;
};
export type Segment = Line & {
  processed: number;
  proposals?: { id: string; action: string; outcome: string; status: string }[];
  original: string;
  proposal: {
    kind: string;
    ingredient?: string;
    quantity?: string;
    unit?: string;
  };
};
export type Frame = { id: string; timestamp: string };
export function useTranscript(id: string, accept: (state: State) => void) {
  const base = "/sessions/" + id,
    key = "pending:" + id;
  const [lines, set] = useState<Segment[]>([]),
    [frames, images] = useState<Frame[]>([]),
    [error, fail] = useState(""),
    [done, promptDone] = useState(false);
  const queue = useRef<Line[]>(JSON.parse(localStorage.getItem(key) || "[]"));
  const [waiting, pending] = useState(queue.current);
  const task = useRef<Promise<void> | null>(null);
  function persist() {
    localStorage.setItem(key, JSON.stringify(queue.current));
    pending([...queue.current]);
  }
  function upsert(row: Segment) {
    set((old) =>
      old.some((x) => x.id === row.id)
        ? old.map((x) => (x.id === row.id ? row : x))
        : [...old, row],
    );
    if (row.proposal.kind === "completion") promptDone(true);
  }
  async function sync() {
    while (queue.current.length) {
      const line = queue.current[0];
      const row = await api<Segment>(base + "/segments", "POST", line);
      accept(await api<State>(base));
      upsert(row);
      queue.current.shift();
      persist();
      fail("");
    }
  }
  function flush(): Promise<void> {
    if (!task.current)
      task.current = sync().finally(() => (task.current = null));
    return task.current.then(() =>
      queue.current.length ? flush() : undefined,
    );
  }
  function retry() {
    flush().catch(() => fail("Transcript pending. Retrying automatically."));
  }
  function add(text: string, source: Line["source"], recording?: string) {
    if (!text.trim()) return;
    queue.current.push({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      text: text.trim(),
      source,
      recording,
    });
    persist();
    retry();
  }
  async function change(row: Segment, edit: boolean) {
    const text = edit
      ? window.prompt(
          "Correct transcript only. Use Edit additions to change recorded quantities.",
          row.text,
        )
      : null;
    if (edit && !text?.trim()) return;
    try {
      const updated = await api<Segment>(
        base + "/segments/" + row.id + (edit ? "" : "/confirm"),
        edit ? "PATCH" : "POST",
        edit ? { text } : undefined,
      );
      upsert(updated);
      accept(await api<State>(base));
      fail(
        !edit && !updated.processed ? "Check units and correct manually." : "",
      );
    } catch (e) {
      fail(String(e));
    }
  }
  useEffect(() => {
    let left = false,
      timer = 0;
    async function init() {
      try {
        const data = await api<{ segments: Segment[]; frames: Frame[] }>(
          base + "/capture",
        );
        if (left) return;
        set((old) => [
          ...data.segments.filter((x) => !old.some((y) => y.id === x.id)),
          ...old,
        ]);
        images((old) => [
          ...data.frames.filter((x) => !old.some((y) => y.id === x.id)),
          ...old,
        ]);
        fail("");
        retry();
      } catch {
        if (!left) {
          fail("Reconnecting to transcript storage…");
          timer = window.setTimeout(init, 3000);
        }
      }
    }
    init();
    const interval = setInterval(retry, 3000);
    return () => {
      left = true;
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [id]);
  return {
    base,
    lines,
    frames,
    images,
    error,
    fail,
    done,
    promptDone,
    waiting,
    flush,
    add,
    change,
  };
}
