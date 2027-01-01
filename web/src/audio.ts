import type { Stroke } from "./sim"

// Every sound is synthesised, but for the squeaks of the shoes: those are real, cut from CC0 recordings.
// They share one file; each is [start, length] in seconds. sounds/LICENSE-shoes.txt names the sources.
type Cut = [at: number, len: number]
const SHOES = new URL("./sounds/shoes.mp3", import.meta.url).href
const LIGHT: Cut[] = [[0.04, 0.265], [0.385, 0.23], [0.695, 0.34], [1.115, 0.35], [1.545, 0.25]]
const HARD: Cut[] = [[1.875, 0.45], [2.405, 0.455], [2.94, 0.425], [3.445, 0.405], [3.93, 0.4], [4.41, 0.445], [4.935, 0.52]]

// How one kind of stroke sounds. A layer is [Hz, seconds, amount]; seconds is
// the fall to silence, of which the ear hears about the first third.
type Layer = [hz: number, len: number, amount: number]
interface Voice {
  level: number   // loudness of a full-blooded one
  soft: number    // share of it left when barely touched
  top: number     // shuttle speed, m/s, of a full-blooded one
  click: number   // the cork meeting the strings: about a millisecond of hiss
  snap: Layer     // the strings slapping back
  pop: Layer      // the hollow cork
  ring: Layer     // the string bed humming on
  body: number    // weight underneath
  room: number    // how much the hall answers
}
const SMASH: Voice = { level: 0.9, soft: 0.6, top: 76, click: 1.1, snap: [3300, 0.085, 1.5], pop: [640, 0.07, 0.5], ring: [1260, 0.2, 0.16], body: 0.35, room: 0.5 }
const CLEAR: Voice = { level: 0.72, soft: 0.55, top: 75, click: 0.5, snap: [2100, 0.07, 1], pop: [500, 0.1, 0.8], ring: [1080, 0.24, 0.2], body: 0.2, room: 0.35 }
// Dry: the strings slide off the cork, so there is a crack and hardly anything after it.
const CHOP: Voice = { level: 0.6, soft: 0.65, top: 34, click: 1, snap: [4100, 0.05, 1.5], pop: [760, 0.035, 0.35], ring: [1500, 0.07, 0.08], body: 0, room: 0.3 }
const DRIVE: Voice = { level: 0.66, soft: 0.6, top: 30, click: 0.8, snap: [3500, 0.045, 1.1], pop: [840, 0.045, 0.6], ring: [1420, 0.1, 0.16], body: 0, room: 0.2 }
const DROP: Voice = { level: 0.36, soft: 0.65, top: 25, click: 0.1, snap: [1500, 0.05, 0.8], pop: [600, 0.07, 0.7], ring: [960, 0.18, 0.24], body: 0, room: 0.15 }
const NET: Voice = { level: 0.33, soft: 0.6, top: 15, click: 0.25, snap: [2500, 0.028, 0.8], pop: [930, 0.04, 0.8], ring: [1560, 0.08, 0.2], body: 0, room: 0.08 }
const VOICES: Record<Stroke, Voice> = {
  none: CLEAR, smash: SMASH, kill: SMASH, clear: CLEAR, lift: CLEAR, serveHigh: CLEAR,
  drive: DRIVE, drop: DROP, chop: CHOP, net: NET, block: NET, serveShort: NET,
}
const clamp = (v: number) => Math.min(1, Math.max(0, v))
// No two hits are alike: a factor of up to `by` either way.
const vary = (by: number) => 1 + (Math.random() * 2 - 1) * by
const SCALE = [0, 2, 4, 7, 9]   // semitones: every clean hit in a row rings one step higher, for two octaves

export class Sound {
  private c: AudioContext | null = null      // null until someone has pressed something
  private made: AudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private crowd!: GainNode
  private room!: ConvolverNode
  private quiet = [0, 0]   // near and far: no squeak of these shoes before this time
  private shoes: AudioBuffer | null = null
  private last: Cut[] = []   // the squeaks heard last, which wait for their next turn
  volume = 0.8

  /** Lets the sound be heard, which browsers allow only once someone has pressed something. */
  start() {
    if (!this.c) { this.prepare(); this.c = this.made!; this.out.gain.value = this.volume }
    void this.c.resume()
  }
  /** Builds the hall's sound ahead. It takes a moment, which would show at the first press. */
  prepare() {
    if (this.made) return
    const c = this.made = new AudioContext()
    const comp = new DynamicsCompressorNode(c, { threshold: -14, ratio: 5 })
    this.out = new GainNode(c, { gain: this.volume })
    // The compressor lets the first milliseconds of a crack through, so a soft
    // limit follows it: straight up to 0.6, then bending towards 0.97. The shaper
    // only reads -1 to 1, hence the quarter in front of it.
    const bend = new Float32Array(4097).map((_, i) => { const v = (i / 2048 - 1) * 4, a = Math.abs(v); return a < 0.6 ? v : Math.sign(v) * (0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37)) })
    this.out.connect(comp).connect(new GainNode(c, { gain: 0.25 })).connect(new WaveShaperNode(c, { curve: bend })).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // The hall answers: noise that dies away in half a second, a little late.
    const tail = c.createBuffer(2, c.sampleRate * 0.55, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const b = tail.getChannelData(ch); let dull = 0
      for (let i = c.sampleRate * 0.012 | 0; i < b.length; i++) { const k = i / b.length; dull += (Math.random() * 2 - 1 - dull) * (0.6 - 0.45 * k); b[i] = dull * (1 - k) * Math.exp(-6 * k) }
    }
    this.room = new ConvolverNode(c, { buffer: tail })
    this.room.connect(this.out)
    // Voices far away, silent but for the applause and the sighs.
    this.crowd = new GainNode(c, { gain: 0 })
    for (const [f, q, g] of [[320, 0.7, 1], [780, 0.9, 0.5], [1500, 1.2, 0.18]]) {
      const n = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true, playbackRate: 0.6 + Math.random() * 0.3 })
      const lfo = new OscillatorNode(c, { frequency: 0.13 + Math.random() * 0.2 }), depth = new GainNode(c, { gain: g * 0.3 }), amp = new GainNode(c, { gain: g })
      lfo.connect(depth).connect(amp.gain); lfo.start()
      n.connect(new BiquadFilterNode(c, { type: "bandpass", frequency: f, Q: q })).connect(amp).connect(this.crowd); n.start()
    }
    this.crowd.connect(this.out)
    // Without the file the shoes only brush.
    void fetch(SHOES).then(r => r.arrayBuffer()).then(d => c.decodeAudioData(d)).then(b => { this.shoes = b }, () => {})
  }
  setVolume(v: number) { this.volume = v; if (this.c) this.out.gain.setTargetAtTime(v, this.c.currentTime, 0.02) }

  private place(n: AudioNode, pan: number, room: number) {
    const c = this.c!, p = new StereoPannerNode(c, { pan })
    n.connect(p).connect(this.out)
    if (room > 0) p.connect(new GainNode(c, { gain: room })).connect(this.room)
  }
  private burst(freq: number, q: number, gain: number, len: number, type: BiquadFilterType = "bandpass", pan = 0, delay = 0, room = 0) {
    const c = this.c; if (!c) return
    const t = c.currentTime + delay, n = new AudioBufferSourceNode(c, { buffer: this.noise }), g = new GainNode(c, { gain: 0 })
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    n.connect(new BiquadFilterNode(c, { type, frequency: freq, Q: q })).connect(g); this.place(g, pan, room)
    n.start(t, Math.random() * 2, len + 0.02)
  }
  private tone(from: number, to: number, gain: number, len: number, type: OscillatorType = "sine", pan = 0, delay = 0, room = 0) {
    const c = this.c; if (!c) return
    const t = c.currentTime + delay, o = new OscillatorNode(c, { type, frequency: from }), g = new GainNode(c, { gain: 0 })
    o.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g); this.place(g, pan, room); o.start(t); o.stop(t + len + 0.02)
  }

  // Air: noise that swells to `gain` after `rise` seconds and dies by `len`,
  // its pitch climbing to `freq` and falling back.
  private air(freq: number, q: number, gain: number, rise: number, len: number, pan: number, room = 0) {
    const c = this.c; if (!c) return
    const t = c.currentTime, n = new AudioBufferSourceNode(c, { buffer: this.noise }), f = new BiquadFilterNode(c, { type: "bandpass", frequency: freq * 0.4, Q: q }), g = new GainNode(c, { gain: 0 })
    f.frequency.setValueAtTime(freq * 0.4, t); f.frequency.exponentialRampToValueAtTime(freq, t + rise); f.frequency.exponentialRampToValueAtTime(freq * 0.5, t + len)
    g.gain.setValueAtTime(0.0005, t); g.gain.exponentialRampToValueAtTime(gain, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    n.connect(f).connect(g); this.place(g, pan, room)
    n.start(t, Math.random() * 2, len + 0.02)
  }

  // Cork on strings. Poor contact (`quality` well below 1) loses the crack and
  // knocks on the frame instead.
  hit(stroke: Stroke, speed: number, quality: number, x: number, far: boolean) {
    const v = VOICES[stroke], p = clamp(speed / v.top), miss = clamp((0.65 - quality) / 0.35), clean = 1 - 0.8 * miss, pan = x / 5
    const g = v.level * (v.soft + (1 - v.soft) * p) * (far ? 0.6 : 1) * (1 - 0.2 * miss) * vary(0.1), hz = (0.92 + 0.08 * p) * vary(0.05), room = v.room * (far ? 1.5 : 1)
    const [snap, pop, ring] = [v.snap, v.pop, v.ring]
    this.burst(5200, 0.7, g * v.click * clean * (0.4 + 0.6 * p) * (far ? 0.6 : 1), 0.012, "highpass", pan, 0, room)
    this.burst(snap[0] * hz * vary(0.06), 0.8, g * snap[2] * clean, snap[1] * vary(0.12), "bandpass", pan, 0, room)
    this.tone(pop[0] * hz * 1.9, pop[0] * hz, g * pop[2] * (1 - 0.5 * miss), pop[1] * vary(0.12), "triangle", pan, 0, room)
    // A string bed rings like a drum skin: its second note is not an octave.
    this.tone(ring[0] * hz, ring[0] * hz * 0.98, g * ring[2] * clean * vary(0.25), ring[1] * vary(0.15), "sine", pan)
    this.tone(ring[0] * hz * 1.59, ring[0] * hz * 1.56, g * ring[2] * 0.5 * clean * vary(0.4), ring[1] * 0.6, "sine", pan)
    if (v.body) this.tone(210 * hz, 85, g * v.body * clean, 0.11, "sine", pan)
    if (miss > 0) {
      const k = g * miss, late = 0.009 + Math.random() * 0.006
      this.tone(390 * hz, 330 * hz, k * 0.7, 0.09, "triangle", pan, 0, room)
      this.burst(1050 * hz, 3.5, k * 1.6, 0.06, "bandpass", pan, 0, room)
      // The cork leaves the strings and touches again.
      this.tone(870 * hz, 760 * hz, k * 0.4, 0.05, "triangle", pan, late, room)
      this.burst(1900 * hz, 2, k * 0.7, 0.04, "bandpass", pan, late, room)
    }
  }
  // The middle of the strings: a brighter crack on top of the hit, and a note that
  // climbs with `run`, the clean hits in a row.
  sweet(stroke: Stroke, x: number, run: number) {
    const v = VOICES[stroke], g = 0.35 + 0.65 * v.level, up = Math.min(run - 1, SCALE.length * 2), hz = 940 * 2 ** (Math.floor(up / SCALE.length) + SCALE[up % SCALE.length] / 12), pan = x / 5
    this.burst(7400, 0.7, g * 0.5, 0.02, "highpass", pan, 0, 0.3)
    this.tone(hz, hz, g * 0.17, 0.34, "sine", pan, 0.004, 0.5)
    this.tone(hz * 2.76, hz * 2.74, g * 0.06, 0.16, "sine", pan, 0.004, 0.3)
    if (v.body) this.tone(120, 46, g * 0.5, 0.2, "sine", pan)
  }
  // The machine: a servo whirr and a puff.
  launch(speed: number, x: number) { const p = Math.min(1, speed / 60); this.burst(520 + 500 * p, 0.9, 0.35 + 0.3 * p, 0.07, "bandpass", x / 5); this.tone(190 + 90 * p, 70, 0.3, 0.09, "triangle", x / 5) }
  // Called 0.07 s before contact, so the rush of air peaks as the strings meet the cork.
  swish(power: number, x: number) {
    const j = vary(0.08), g = (0.09 + 0.2 * power) * vary(0.12)
    this.air((900 + 900 * power) * j, 1.1, g, 0.07, 0.17 + 0.05 * power, x / 5, 0.1)
    // The shaft whistles on a full swing.
    if (power > 0.5) this.air((2300 + 900 * power) * j, 5, g * 0.6, 0.06, 0.13, x / 5)
  }
  // Cork first, a small bounce or two, then the feathers settle.
  land(speed: number, x: number) {
    const p = clamp(speed / 18), g = 0.24 + 0.2 * p, pan = x / 5
    let t = 0, k = g
    for (let i = 0; i < 3; i++) {
      const hz = vary(0.08)
      this.tone(520 * hz, 190 * hz, k, 0.055, "triangle", pan, t, 0.3); this.burst(2300 * hz, 1, k * 0.7, 0.022, "bandpass", pan, t, 0.3)
      t += (0.11 - 0.025 * i) * (0.7 + 0.5 * p) * vary(0.15); k *= 0.34
    }
    this.burst(3800, 0.8, 0.05 * vary(0.3), 0.12, "bandpass", pan, 0.02)
  }
  // The tape knocks; the mesh catches with a soft slap and shivers.
  net(tape: boolean, x: number) {
    const hz = vary(0.08), pan = x / 5
    if (tape) { this.tone(430 * hz, 210, 0.34, 0.06, "triangle", pan, 0, 0.2); this.burst(1500 * hz, 1.2, 0.36, 0.035, "bandpass", pan, 0, 0.2) }
    else { this.tone(170 * hz, 80, 0.16, 0.12, "sine", pan); this.burst(680 * hz, 0.7, 0.4, 0.11, "bandpass", pan, 0, 0.2) }
    for (let i = 1; i < 5; i++) this.burst((1500 + Math.random() * 1300) * hz, 2.5, (tape ? 0.05 : 0.11) * (1 - i * 0.17), 0.05, "bandpass", pan, i * 0.028 * vary(0.3))
  }
  // A shoe on the mat. A step is a mere brush, a landing from a jump has a little weight, and where the sole
  // brakes, turns or pushes off, `grip` from 0 to 1, it often squeaks: loud and long where it has to hold a lot.
  step(x: number, force: number, grip: number, far: boolean) {
    const c = this.c; if (!c) return
    const g = far ? 0.6 : 1, pan = x / 5, n = far ? 1 : 0
    if (force > 0) this.burst(1700 * vary(0.2), 0.6, g * (0.006 + 0.03 * force ** 2), 0.045, "bandpass", pan)
    if (force === 1) this.tone(120 * vary(0.1), 60, g * 0.07, 0.07, "sine", pan)
    // About as often as in recordings of real play, and rather for a hard brake than for a small turn.
    const hard = force > 0 && grip >= 0.3
    if (!this.shoes || c.currentTime < this.quiet[n] || Math.random() > grip * (hard ? 1 : 0.5)) return
    this.quiet[n] = c.currentTime + 1.5 + Math.random() * 2
    const fresh = (hard ? HARD : LIGHT).filter(s => !this.last.includes(s)), cut = fresh[Math.floor(Math.random() * fresh.length)]
    this.last = [cut, ...this.last].slice(0, 3)
    const s = new AudioBufferSourceNode(c, { buffer: this.shoes, playbackRate: vary(0.04) }), a = new GainNode(c, { gain: g * (hard ? 0.28 + 0.14 * grip : 0.19) * vary(0.12) })
    s.connect(a); this.place(a, pan, far ? 0.5 : 0.2); s.start(0, ...cut)
  }
  click() { this.tone(660, 880, 0.08, 0.05, "triangle") }
  // Raises the voices to `to` within `rise` seconds, and lets them die away from `hold` on.
  private swell(to: number, rise: number, hold: number, fall: number) {
    const t = this.c!.currentTime, g = this.crowd.gain
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(to, t + rise); g.setTargetAtTime(0, t + hold, fall)
    return t
  }
  // Hundreds of open mouths: "ooh" rises, "aww" sinks.
  gasp(power: number, up: boolean) {
    const c = this.c; if (!c) return
    const t = this.swell(0.07 * power, 0.12, 0.35, 0.4), len = up ? 0.75 : 1.05
    for (const [f, q, g] of up ? [[430, 5, 1], [820, 6, 0.55]] : [[560, 5, 1], [980, 6, 0.6]]) {
      const n = new AudioBufferSourceNode(c, { buffer: this.noise }), b = new BiquadFilterNode(c, { type: "bandpass", frequency: f, Q: q }), a = new GainNode(c, { gain: 0 })
      b.frequency.setValueAtTime(f, t); b.frequency.linearRampToValueAtTime(f * (up ? 1.18 : 0.72), t + len)
      a.gain.setValueAtTime(0.0005, t); a.gain.exponentialRampToValueAtTime(0.5 * power * g, t + len * 0.3); a.gain.exponentialRampToValueAtTime(0.0005, t + len)
      n.connect(b).connect(a); this.place(a, 0, 0.6); n.start(t, Math.random() * 1.5, len + 0.02)
    }
  }
  // Your own heart, when one point may end it.
  heart() { for (const [d, g] of [[0, 0.5], [0.17, 0.32]]) this.tone(72, 40, g, 0.16, "sine", 0, d) }
  cheer(power: number) {
    const c = this.c; if (!c) return
    this.swell(0.2 * power, 0.16, 0.5 + power, 0.75)
    for (let i = 0; i < 26 * power; i++) this.burst(1500 + Math.random() * 1500, 1.6, 0.05 + 0.05 * Math.random(), 0.022, "bandpass", Math.random() * 2 - 1, 0.15 + Math.random() * 1.7)
  }
}
