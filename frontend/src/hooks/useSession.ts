import { useState, useEffect } from "react";
import type { State } from "../types";
import { api } from "../services/api";
export function useSession(id: string) {
  const [state, set] = useState<State>(),
    [live, online] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const base = "/sessions/" + id;
  function accept(s: State) {
    set((old) => (old && old.history.length > s.history.length ? old : s));
  }
  useEffect(() => {
    let stop = false,
      ws: WebSocket,
      timer: number;
    function connect() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api" +
          base +
          "/ws",
      );
      ws.onmessage = (e) => {
        online(true);
        accept(JSON.parse(e.data));
      };
      ws.onclose = (e) => {
        online(false);
        if (!stop && e.code !== 1008) timer = window.setTimeout(connect, 2500);
      };
    }
    api<State>(base)
      .then(accept)
      .catch((e) => fail(e.message));
    connect();
    return () => {
      stop = true;
      clearTimeout(timer);
      ws.close();
    };
  }, [id]);
  async function run(fn: () => Promise<void>) {
    lock(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function send(path: string, data: unknown, method = "POST") {
    const s = await api<State>(base + path, method, data);
    accept(s);
    return s;
  }
  return { state, live, busy, error, run, send, accept };
}
