// Ten milliseconds of mono, little-endian PCM per message at 48 kHz.
class MicrophoneSink extends AudioWorkletProcessor {
  samples = new Int16Array(480)
  count = 0
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel)
      for (const value of channel) {
        this.samples[this.count++] = Math.round(Math.min(1, Math.max(-1, value)) * 32767)
        if (this.count === this.samples.length) {
          this.port.postMessage(this.samples.buffer)
          this.count = 0
        }
      }
    return true
  }
}
registerProcessor('lenssync-mic', MicrophoneSink)
