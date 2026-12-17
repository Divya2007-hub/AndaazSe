import assert from "node:assert/strict";
import test from "node:test";

test("AudioWorklet sends 100 ms mono little-endian PCM at 16 kHz", async () => {
  let Processor;
  globalThis.AudioWorkletProcessor = class {};
  globalThis.registerProcessor = (name, constructor) => {
    assert.equal(name, "kitchen-pcm");
    Processor = constructor;
  };
  await import("../public/pcm.js");
  const node = new Processor();
  const packets = [];
  node.port = {postMessage: buffer => packets.push(new DataView(buffer))};
  const left = new Float32Array(800).fill(1);
  const right = new Float32Array(800).fill(-1);
  node.process([[left,right]]);
  assert.equal(packets.length,0);
  node.process([[left]]);
  assert.equal(packets.length,1);
  assert.equal(packets[0].byteLength,3200);
  assert.equal(packets[0].getInt16(0,true),0);
  assert.equal(packets[0].getInt16(1600,true),32767);
});
