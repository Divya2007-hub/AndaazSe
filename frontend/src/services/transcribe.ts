import type { Transcriber } from "./speech";
export class AmazonSpeech implements Transcriber {
  supported = true;
  private socket?: WebSocket;
  private audio?: AudioContext;
  private active = false;
  private onTimeout?: () => void;
  private attempts = 0;
  private retry = 0;
  private seen = new Set<string>();
  constructor(
    private base: string,
    private device: MediaStreamTrack,
    private report: (s: string) => void,
    private registration: Promise<unknown> = Promise.resolve(),
    private prepared?: AudioContext,
  ) {}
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
    this.active = true;
    this.onTimeout = () => error("timeout");
    const failed = (message: string) => {
      partial("");
      this.report("Unavailable");
      error(message);
      void this.stop(true).then(() => this.report("Unavailable"));
    };
    const connect = () => {
      if (!this.active) return;
      this.report("Connecting");
      partial("");
      const socket = (this.socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api" +
          this.base +
          "?language=" +
          language,
      ));
      socket.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "error") {
          failed(m.code);
          return;
        }
        if (m.type === "connected") this.report("Connected");
        if (
          (m.type === "partial" || m.type === "final") &&
          !this.seen.has(m.id)
        ) {
          if (m.type === "partial") {
            partial(m.text);
          } else {
            this.seen.add(m.id);
            partial("");
            final(m.text, {
              start_seconds: m.start_seconds,
              end_seconds: m.end_seconds,
              confidence: m.confidence,
            });
          }
        }
        if (m.type === "ended") {
          this.report("Stream ended");
          socket.close();
        }
      };
      socket.onclose = (e) => {
        if (!this.active) return;
        if (e.code !== 1008 && this.attempts++ < 1) {
          this.report("Reconnecting · audio gap");
          this.retry = window.setTimeout(connect, 1000);
        } else failed("connection closed");
      };
    };
    const setup = async () => {
      const ctx = (this.audio =
        this.prepared ?? (await AmazonSpeech.prepare()));
      await ctx.resume();
      if (!this.active) return;
      const node = new AudioWorkletNode(ctx, "kitchen-pcm", {
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      const source = ctx.createMediaStreamSource(
        new MediaStream([this.device]),
      );
      node.onprocessorerror = () => {
        if (this.active) failed("capture");
      };
      source.connect(node);
      node.connect(ctx.destination);
      // Keep the first words while the authenticated WebSocket opens.
      const queued: ArrayBuffer[] = [];
      node.port.onmessage = (e) => {
        const ws = this.socket;
        if (!this.active) return;
        if (!ws || ws.readyState === WebSocket.CONNECTING) {
          if (queued.length >= 15) {
            failed("connection too slow");
            return;
          }
          queued.push(e.data);
        } else if (ws?.readyState === WebSocket.OPEN) {
          while (queued.length) ws.send(queued.shift()!);
          if (ws.bufferedAmount > 64000) {
            failed("network too slow");
            return;
          }
          ws.send(e.data);
        }
      };
      await this.registration;
      connect();
    };
    void setup().catch(() => {
      if (this.active) failed("16 kHz microphone capture unavailable");
    });
  }
  async stop(discard = false) {
    this.active = false;
    clearTimeout(this.retry);
    const ws = this.socket;
    if (this.audio && this.audio.state !== "closed")
      await this.audio.close().catch(() => {});
    if (ws) {
      if (!discard && ws.readyState === WebSocket.OPEN) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            this.report("Unavailable");
            this.onTimeout?.();
            resolve();
          }, 12000);
          ws.addEventListener(
            "close",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
          ws.send("finish");
        });
      }
      ws.onmessage = null;
      ws.close();
    }
    this.report("Stopped");
  }
}
