type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<Result> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};
const browser = window as SpeechWindow;
const Engine = browser.SpeechRecognition || browser.webkitSpeechRecognition;
export interface Transcriber {
  supported: boolean;
  start(
    language: string,
    partial: (s: string) => void,
    final: (s: string) => void,
    error: (s: string) => void,
  ): void;
  stop(discard?: boolean): Promise<void>;
}
export class BrowserSpeech implements Transcriber {
  supported = !!Engine;
  private current?: Recognizer;
  private running = false;
  private retry = 0;
  private ended = Promise.resolve();
  private last = "";
  private when = 0;
  start(
    language: string,
    partial: (s: string) => void,
    final: (s: string) => void,
    error: (s: string) => void,
  ) {
    if (!Engine || this.running) return;
    this.running = true;
    const listen = () => {
      if (!this.running) return;
      const r = (this.current = new Engine());
      r.lang = language;
      r.continuous = true;
      r.interimResults = true;
      const seen = new Set<number>();
      let done: () => void;
      this.ended = new Promise<void>((resolve) => (done = resolve));
      r.onresult = (e) => {
        if (this.current !== r) return;
        let draft = "";
        for (let i = 0; i < e.results.length; i++) {
          const result = e.results[i],
            text = result[0].transcript.trim();
          if (!result.isFinal) {
            draft += text + " ";
            continue;
          }
          if (seen.has(i) || !text) continue;
          seen.add(i);
          const normalized = text
            .toLowerCase()
            .replace(/[\s.,!?।]+/g, " ")
            .trim();
          if (normalized === this.last && Date.now() - this.when < 4000)
            continue;
          this.last = normalized;
          this.when = Date.now();
          final(text);
        }
        partial(draft);
      };
      r.onerror = (e) => {
        if (e.error === "aborted" || e.error === "no-speech") return;
        if (e.error !== "network") this.running = false;
        error(
          "Browser speech: " + e.error + ". Use typed transcript if needed.",
        );
      };
      r.onend = () => {
        done();
        if (this.current !== r) return;
        this.current = undefined;
        partial("");
        if (this.running) this.retry = window.setTimeout(listen, 1000);
      };
      try {
        r.start();
      } catch {
        this.running = false;
        this.current = undefined;
        done!();
        error("Could not start browser speech. Use typed transcript.");
      }
    };
    listen();
  }
  async stop(discard = false) {
    this.running = false;
    clearTimeout(this.retry);
    const r = this.current;
    if (!r) return;
    if (discard) {
      this.current = undefined;
      r.abort();
      return;
    }
    r.stop();
    await Promise.race([
      this.ended,
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    if (this.current === r) {
      this.current = undefined;
      r.abort();
    }
  }
}
