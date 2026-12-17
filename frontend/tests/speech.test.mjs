// Run with Node 25's native TypeScript stripping. No microphone or network.
import { test } from "node:test";
import assert from "node:assert/strict";

test("interim, repeated finals, restart and stop", async () => {
  let current,
    starts = 0;
  class Recognition {
    start() {
      current = this;
      starts++;
    }
    stop() {
      this.onend();
    }
    abort() {
      this.onend();
    }
    emit(text, isFinal) {
      this.onresult({
        resultIndex: 0,
        results: [{ 0: { transcript: text }, isFinal }],
      });
    }
  }
  globalThis.window = { webkitSpeechRecognition: Recognition, setTimeout };
  const { BrowserSpeech } = await import("../src/services/speech.ts");
  const provider = new BrowserSpeech(),
    finals = [];
  let interim = "";
  provider.start(
    "hi-IN",
    (s) => (interim = s),
    (s) => finals.push(s),
    assert.fail,
  );
  assert.equal(current.lang, "hi-IN");
  current.emit("ek kilo", false);
  assert.equal(interim.trim(), "ek kilo");
  assert.equal(finals.length, 0);
  current.emit("ek kilo gajar", true);
  current.emit("ek kilo gajar", true);
  current.onend();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(starts, 2);
  current.emit("Ek kilo gajar.", true);
  assert.deepEqual(finals, ["ek kilo gajar"]);
  await provider.stop();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(starts, 2);
});
