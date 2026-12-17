// AudioContext requests 16 kHz. Mix to mono and packetize 100 ms little-endian PCM.
class KitchenPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new ArrayBuffer(3200);
    this.view = new DataView(this.buffer);
    this.offset = 0;
  }
  process(inputs) {
    const channels = inputs[0];
    if (!channels?.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let v = 0;
      for (const channel of channels) v += channel[i] / channels.length;
      this.view.setInt16(
        this.offset,
        Math.round(Math.max(-1, Math.min(1, v)) * 32767),
        true,
      );
      this.offset += 2;
      if (this.offset === 3200) {
        this.port.postMessage(this.buffer, [this.buffer]);
        this.buffer = new ArrayBuffer(3200);
        this.view = new DataView(this.buffer);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("kitchen-pcm", KitchenPCM);
