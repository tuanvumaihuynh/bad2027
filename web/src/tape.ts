// Remembers the last seconds of play, keeps the best points of a match and
// shows them again in slow motion, a step at a time if asked.
import { STEP, STROKES, type Sim, type Stroke } from "./sim"
import type { Key } from "./words"

const SHOWN = 250, KEPT = 5
// How fast a replay runs: slowest from just before a hit until the cork has come round, and quick in between.
const SLOW = 0.12, FAST = 0.7
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The speed `t` seconds after a hit, or before it when negative. */
const pace = (t: number) => SLOW + (FAST - SLOW) * (t < 0 ? ease(0.03, 0.11, -t) : ease(0.06, 0.24, t))

// One point: the match at every step, and what there is to say about it.
export interface Clip { steps: Float64Array[], side: 1 | -1, stroke: Stroke, kmh: number, shots: number, good: boolean, trick: Key | "", score: [number, number] }   // `trick`: what to say when a feint or a save of the user won it
// A point won by a fine shot comes before one lost by a mistake.
const worth = (c: Clip) => c.kmh / 15 + c.shots + (c.good ? 40 : 0) + (c.trick ? 25 : 0)

export class Tape {
  readonly clips: Clip[] = []   // the best of the match, in the order played
  latest: Clip | null = null
  clip: Clip | null = null      // the one on screen
  paused = false
  rate = FAST                   // how fast the last frame ran
  private hits: number[] = []   // the steps at which the racket meets the shuttle
  private ring: Float64Array[]
  private at = 0
  private filled = 0
  private back: Float64Array
  private i = 0

  constructor(private sim: Sim) {
    this.ring = Array.from({ length: SHOWN }, () => new Float64Array(sim.size))
    this.back = new Float64Array(sim.size)
  }
  get playing() { return !!this.clip }
  get fresh() { return this.i < 3 }
  get place() { return Math.floor(this.i) }
  get last() { return this.clip ? this.clip.steps.length - 1 : 0 }

  clear() { this.at = this.filled = 0; this.clips.length = 0; this.latest = this.clip = null }
  record() { this.sim.save(this.ring[this.at]); this.at = (this.at + 1) % SHOWN; this.filled = Math.min(SHOWN, this.filled + 1) }
  // A new point starts, so the end of the last one is not part of it.
  begin() { this.filled = 0 }
  // Keeps the point that has just been played.
  cut(good: boolean, trick: Clip["trick"]) {
    const m = this.sim.m, from = this.at - this.filled + SHOWN
    this.latest = {
      steps: Array.from({ length: this.filled }, (_, i) => this.ring[(from + i) % SHOWN].slice()), side: m.land_x > 0 ? 1 : -1,
      stroke: STROKES[m.last_stroke], kmh: m.last_speed * 3.6, shots: m.rally, good, trick, score: [m.score0, m.score1],
    }
    this.clips.push(this.latest)
    if (this.clips.length > KEPT) this.clips.splice(this.clips.indexOf(this.clips.reduce((a, b) => worth(b) < worth(a) ? b : a)), 1)
  }

  play(clip: Clip) {
    if (!this.clip) this.sim.save(this.back)
    this.clip = clip; this.i = 0; this.paused = false
    const hits = clip.steps.map(s => { this.sim.restore(s); return this.sim.m.hits })
    this.hits = hits.flatMap((n, i) => i && n > hits[i - 1] ? [i] : [])
    this.show(0)
  }
  // Puts the match back as it was, unless it is about to be thrown away.
  stop(drop = false) { if (this.clip && !drop) this.sim.restore(this.back); this.clip = null }
  show(i: number) { this.i = Math.max(0, Math.min(this.last, i)); this.sim.restore(this.clip!.steps[this.place]) }
  // Moves on by real time and returns how far the picture lies past the last step, or -1 at the end.
  step(dt: number): number {
    this.rate = Math.min(FAST, ...this.hits.map(h => pace((this.i - h) * STEP)))
    const i = this.i + dt * this.rate / STEP
    this.show(i)
    if (i >= this.last) return -1
    // The next step is known. So slow, a shuttle that only flew on would pass the racket and jump back to it.
    const now = this.sim.raw(), next = this.clip!.steps[this.place + 1]
    for (let k = 0; k < 3; k++) now[k] += (next[k] - now[k]) * (i % 1)
    return (i % 1) * STEP
  }
}
