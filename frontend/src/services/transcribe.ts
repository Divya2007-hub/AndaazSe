import type { Transcriber } from "./speech";
export class AmazonSpeech implements Transcriber {
  supported = true;
  private socket?: WebSocket;
  private audio?: AudioContext;
  private active = false;
  private attempts = 0;
  private retry = 0;
  private seen = new Set<string>();
  private last = "";
  private time = 0;
  constructor(
    private base: string,
    private device: MediaStreamTrack,
    private report: (s: string) => void,
  ) {}
  start(
    language: string,
    partial: (s: string) => void,
    final: (s: string,meta?:{start_seconds?:number;end_seconds?:number;confidence?:number}) => void,
    error: (s: string) => void,
  ) {
    this.active = true;
    const failed = (message: string) => {
      partial("");
      this.report("Unavailable");
      error("Amazon Transcribe · " + message + ". Use browser speech fallback if needed.");
      void this.stop(true).then(() => this.report("Unavailable"));
    };
    const connect = () => {
      if (!this.active) return;
      this.report("Connecting");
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
        if (m.type === "partial") partial(m.text);
        if (m.type === "final" && !this.seen.has(m.id)) {
          this.seen.add(m.id);
          partial("");
          const text = m.text.trim().toLowerCase();
          if (text !== this.last || Date.now() - this.time > 4000) {
            final(m.text,{start_seconds:m.start_seconds,end_seconds:m.end_seconds,confidence:m.confidence});
            this.last = text;
            this.time = Date.now();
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
      const ctx = (this.audio = new AudioContext({ sampleRate: 16000 }));
      if (ctx.sampleRate !== 16000) throw Error();
      await ctx.resume();
      await ctx.audioWorklet.addModule("/pcm.js");
      if (!this.active) return;
      const node = new AudioWorkletNode(ctx, "kitchen-pcm", {
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      const source = ctx.createMediaStreamSource(
        new MediaStream([this.device]),
      );
      source.connect(node);
      node.connect(ctx.destination);
      node.port.onmessage = (e) => {
        const ws = this.socket;
        if (this.active && ws?.readyState === WebSocket.OPEN) {
          if (ws.bufferedAmount > 64000) {
            failed("network too slow");
            return;
          }
          ws.send(e.data);
        }
      };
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
          const timer = setTimeout(resolve, 12000);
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
