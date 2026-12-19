import type { Transcriber } from "./speech";
export class AmazonSpeech implements Transcriber {
  supported = true;
  private finish?: (discard: boolean) => Promise<void>;
  private base: string;
  private device: MediaStreamTrack;
  private report: (status: string) => void;
  private registration: Promise<unknown>;
  private prepared?: AudioContext;
  constructor(
    base: string,
    device: MediaStreamTrack,
    report: (s: string) => void,
    registration: Promise<unknown> = Promise.resolve(),
    prepared?: AudioContext,
  ) {
    this.base = base;
    this.device = device;
    this.report = report;
    this.registration = registration;
    this.prepared = prepared;
  }
  static async prepare() {
    const ctx = new AudioContext({ sampleRate: 16000 });
    try {
      if (ctx.sampleRate !== 16000) throw Error("Audio format unavailable");
      await ctx.audioWorklet.addModule("/pcm.js");
      return ctx;
    } catch (error) {
      await ctx.close();
      throw error;
    }
  }
  start(
    language: string,
    partial: (s: string) => void,
    final: (
      s: string,
      meta?: {
        start_seconds?: number;
        end_seconds?: number;
        confidence?: number;
      },
    ) => void,
    error: (s: string) => void,
  ) {
    // Each worklet packet represents exactly 100 ms. Never replay data already
    // handed to a socket: a final for that packet may already be persisted.
    const queue: ArrayBuffer[] = [],
      seen = new Set<string>();
    let ws: WebSocket | undefined,
      ctx = this.prepared;
    let closed = false,
      stopping = false,
      finishing = false,
      attempts = 0,
      sent = 0,
      gap = false;
    let opened = 0,
      offset = 0,
      lastPong = 0,
      ping = 0,
      retry = 0,
      deadline = 0,
      pump = 0,
      watchdog = 0;
    let resolve!: () => void;
    const done = new Promise<void>((r) => (resolve = r));
    const closeAudio = () => {
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    };
    const end = (reason?: string) => {
      if (closed) return;
      closed = true;
      clearInterval(pump);
      clearTimeout(retry);
      clearTimeout(deadline);
      clearTimeout(watchdog);
      closeAudio();
      ws?.close();
      queue.length = 0;
      partial("");
      this.report(reason ? "Unavailable" : "Stopped");
      if (reason) error(reason);
      resolve();
    };
    const recover = (socket: WebSocket, reason: string) => {
      if (closed || ws !== socket) return;
      ws = undefined;
      clearTimeout(watchdog);
      socket.close();
      if (finishing || attempts >= 3) {
        end(reason);
        return;
      }
      gap ||= sent > offset;
      partial("");
      this.report("Reconnecting");
      retry = window.setTimeout(connect, [600, 1500, 3200][attempts++]);
    };
    const flush = () => {
      if (closed || finishing || !ws || ws.readyState !== WebSocket.OPEN)
        return;
      const now = performance.now();
      if (now - lastPong > 9000 || ws.bufferedAmount > 64000) {
        recover(ws, "network");
        return;
      }
      if (!stopping && now - ping > 3000) {
        ping = now;
        ws.send("ping");
      }
      // Stay inside the backend's two-second PCM burst allowance, including
      // after a delayed handshake. Drain remaining packets on pause/end.
      while (
        queue.length &&
        sent - offset + 0.1 <= (now - opened) / 1000 + 1.25
      ) {
        ws.send(queue.shift()!);
        sent += 0.1;
      }
      if (stopping && !queue.length) {
        finishing = true;
        ws.send("finish");
        clearTimeout(deadline);
        deadline = window.setTimeout(() => end("timeout"), 13000);
      }
    };
    const connect = () => {
      if (closed) return;
      offset = sent;
      const socket = (ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api" +
          this.base +
          "?language=" +
          encodeURIComponent(language),
      ));
      watchdog = window.setTimeout(() => recover(socket, "network"), 6500);
      socket.onopen = () => {
        if (ws !== socket || closed) return;
        clearTimeout(watchdog);
        opened = lastPong = ping = performance.now();
        flush();
      };
      socket.onmessage = (e) => {
        if (closed || ws !== socket) return;
        const m = JSON.parse(e.data);
        lastPong = performance.now();
        if (m.type === "error") {
          const code = String(m.code);
          if (
            /^(StreamBusy|StreamTimeout|InternalFailureException|ServiceUnavailableException|TimeoutError|RuntimeError|BrokenPipeError|ConnectionResetError)$/.test(
              code,
            )
          )
            recover(socket, code);
          else end(code);
        } else if (m.type === "connected") {
          this.report(gap ? "Recovered" : "Connected");
        } else if (m.type === "ended") {
          if (finishing) end();
          else recover(socket, "StreamInterrupted");
        } else if (m.id && !seen.has(m.id)) {
          if (m.type === "partial") partial(m.text);
          if (m.type === "final") {
            seen.add(m.id);
            partial("");
            final(m.text, {
              start_seconds:
                m.start_seconds == null ? undefined : offset + m.start_seconds,
              end_seconds:
                m.end_seconds == null ? undefined : offset + m.end_seconds,
              confidence: m.confidence,
            });
          }
        }
      };
      socket.onclose = (e) => {
        if (ws !== socket || closed) return;
        if (e.code === 1008) end("SessionInvalid");
        else recover(socket, "network");
      };
    };
    this.finish = async (discard) => {
      if (discard) end();
      if (!closed && !stopping) {
        stopping = true;
        closeAudio();
        deadline = window.setTimeout(() => end("timeout"), 18000);
        flush();
      }
      return done;
    };
    const setup = async () => {
      this.report("Connecting");
      ctx = ctx ?? (await AmazonSpeech.prepare());
      if (closed || stopping) {
        closeAudio();
        end();
        return;
      }
      await ctx.resume();
      if (closed || stopping) {
        end();
        return;
      }
      const node = new AudioWorkletNode(ctx, "kitchen-pcm", {
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      node.onprocessorerror = () => end("capture");
      node.port.onmessage = (e) => {
        if (stopping || closed) return;
        if (queue.length >= 150) {
          end("network");
          return;
        }
        queue.push(e.data);
        flush();
      };
      ctx.createMediaStreamSource(new MediaStream([this.device])).connect(node);
      node.connect(ctx.destination);
      pump = window.setInterval(flush, 80);
      try {
        await this.registration;
      } catch {
        end("registration");
        return;
      }
      connect();
    };
    void setup().catch(() => end("capture"));
  }
  async stop(discard = false) {
    await this.finish?.(discard);
  }
}
