// The sounds before issue #6, kept only so /sounds.html can play old against new.
// Delete this file once the new ones are approved by ear.
export class OldSound {
  private c: BaseAudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private crowd!: GainNode
  volume = 0.8
  murmur = 0.05

  start(into?: BaseAudioContext) {
    if (this.c) { if (this.c instanceof AudioContext) void this.c.resume(); return }
    const c = this.c = into ?? new AudioContext()
    const comp = new DynamicsCompressorNode(c, { threshold: -14, ratio: 5 })
    this.out = new GainNode(c, { gain: this.volume })
    this.out.connect(comp).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // Murmur of the hall.
    this.crowd = new GainNode(c, { gain: this.murmur })
    for (const [f, q, g] of [[320, 0.7, 1], [780, 0.9, 0.5], [1500, 1.2, 0.18]]) {
      const n = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true, playbackRate: 0.6 + Math.random() * 0.3 })
      const lfo = new OscillatorNode(c, { frequency: 0.13 + Math.random() * 0.2 }), depth = new GainNode(c, { gain: g * 0.3 }), amp = new GainNode(c, { gain: g })
      lfo.connect(depth).connect(amp.gain); lfo.start()
      n.connect(new BiquadFilterNode(c, { type: "bandpass", frequency: f, Q: q })).connect(amp).connect(this.crowd); n.start()
    }
    this.crowd.connect(this.out)
  }
  setMurmur(v: number) { this.murmur = v; if (this.c) this.crowd.gain.setTargetAtTime(v, this.c.currentTime, 0.02) }
  setVolume(v: number) { this.volume = v; if (this.c) this.out.gain.setTargetAtTime(v, this.c.currentTime, 0.02) }

  private burst(freq: number, q: number, gain: number, len: number, type: BiquadFilterType = "bandpass", pan = 0, delay = 0) {
    const c = this.c; if (!c) return
    const t = c.currentTime + delay, n = new AudioBufferSourceNode(c, { buffer: this.noise }), g = new GainNode(c, { gain: 0 })
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    n.connect(new BiquadFilterNode(c, { type, frequency: freq, Q: q })).connect(g).connect(new StereoPannerNode(c, { pan })).connect(this.out)
    n.start(t, Math.random() * 2, len + 0.02)
  }
  private tone(from: number, to: number, gain: number, len: number, type: OscillatorType = "sine", pan = 0, delay = 0) {
    const c = this.c; if (!c) return
    const t = c.currentTime + delay, o = new OscillatorNode(c, { type, frequency: from }), g = new GainNode(c, { gain: 0 })
    o.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(new StereoPannerNode(c, { pan })).connect(this.out); o.start(t); o.stop(t + len + 0.02)
  }

  // The stringbed: a crack, a hollow pop from the cork, and a ring on hard hits.
  hit(speed: number, x: number, far: boolean) {
    const p = Math.min(1, speed / 70), v = (0.25 + 0.95 * p) * (far ? 0.6 : 1), pan = x / 5
    this.burst(2600 + 1500 * p, 0.8, v, 0.035 + 0.03 * p, "bandpass", pan)
    this.tone(880 + 500 * p, 240, v * 0.55, 0.05 + 0.03 * p, "triangle", pan)
    if (p > 0.55) { this.burst(900, 0.7, v * 0.8, 0.10, "lowpass", pan); this.tone(1760, 1500, v * 0.10, 0.16, "sine", pan); this.burst(3200, 0.5, v * 0.10, 0.45, "bandpass", -pan, 0.05) }
  }
  // The machine: a servo whirr and a puff.
  launch(speed: number, x: number) { const p = Math.min(1, speed / 60); this.burst(520 + 500 * p, 0.9, 0.35 + 0.3 * p, 0.07, "bandpass", x / 5); this.tone(190 + 90 * p, 70, 0.3, 0.09, "triangle", x / 5) }
  swish(power: number, x: number) { this.burst(1100 + 900 * power, 1.4, 0.06 + 0.12 * power, 0.13, "bandpass", x / 5) }
  land(x: number) { this.tone(300, 120, 0.22, 0.05, "triangle", x / 5); this.burst(1900, 1, 0.12, 0.03, "bandpass", x / 5) }
  net(x: number) { this.burst(700, 0.8, 0.32, 0.09, "bandpass", x / 5) }
  squeak(x: number) { const f = 1700 + Math.random() * 900; this.tone(f, f * (0.75 + Math.random() * 0.5), 0.022, 0.05 + Math.random() * 0.05, "sawtooth", x / 5) }
  thud(x: number) { this.tone(130, 60, 0.35, 0.09, "sine", x / 5); this.burst(420, 0.7, 0.14, 0.05, "lowpass", x / 5) }
  click() { this.tone(660, 880, 0.08, 0.05, "triangle") }
  cheer(power: number) {
    const c = this.c; if (!c) return
    const t = c.currentTime, g = this.crowd.gain
    g.cancelScheduledValues(t); g.setValueAtTime(Math.max(this.murmur, g.value), t)
    g.linearRampToValueAtTime(this.murmur + 0.34 * power, t + 0.16); g.setTargetAtTime(this.murmur, t + 0.5 + power, 0.75)
    for (let i = 0; i < 26 * power; i++) this.burst(1500 + Math.random() * 1500, 1.6, 0.05 + 0.05 * Math.random(), 0.022, "bandpass", Math.random() * 2 - 1, 0.15 + Math.random() * 1.7)
  }
}
