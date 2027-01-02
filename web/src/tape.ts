// Remembers the point being played from its serve, keeps the best points of a match and
// shows them again, slow at the end, a step at a time if asked.
import { STEP, STROKES, type Sim, type Stroke } from "./sim"
import { taunts } from "./taunt"
import type { Key } from "./words"

// In steps: what is kept of the time before a serve, and the longest point, 90 seconds.
const LEAD = 100, LONGEST = 10800, KEPT = 5
// The last two hits are slow, from just before the hit until the cork has come round, and quick in between. All before them runs as it was played.
const SLOW = 0.12, FAST = 0.7
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The speed `t` seconds after a hit, or before it when negative. */
const pace = (t: number) => SLOW + (FAST - SLOW) * (t < 0 ? ease(0.03, 0.11, -t) : ease(0.06, 0.24, t))

// One point: the match at every step, and what there is to say about it.
export interface Clip { steps: Float64Array[], danced: number[], side: 1 | -1, stroke: Stroke, kmh: number, shots: number, good: boolean, trick: Key | "", score: [number, number] }   // `danced`: how many steps the user had been dancing at each, as a taunt may begin before the clip. `trick`: what to say when a feint or a save of the user won it
// A point won by a fine shot comes before one lost by a mistake.
const worth = (c: Clip) => c.kmh / 15 + c.shots + (c.good ? 40 : 0) + (c.trick ? 25 : 0)

export class Tape {
  readonly clips: Clip[] = []   // the best of the match, in the order played
  latest: Clip | null = null
  clip: Clip | null = null      // the one on screen
  paused = false
  near = 0                      // 0 while the whole rally is shown, 1 for its last two hits
  rate = 1                      // how fast the last frame ran
  private end: number[] = []    // the steps of the last two hits
  private steps: Float64Array[] = []
  private danced: number[] = []
  private dance = 0
  private waiting = true        // for the serve
  private back: Float64Array
  private i = 0

  constructor(private sim: Sim) {
    this.back = new Float64Array(sim.size)
  }
  get playing() { return !!this.clip }
  get fresh() { return this.i < 3 }
  get place() { return Math.floor(this.i) }
  /** Seconds the user has been dancing at the step on screen, 0 without a dance. */
  get dancing() { return (this.clip?.danced[this.place] ?? 0) * STEP }
  get last() { return this.clip ? this.clip.steps.length - 1 : 0 }

  clear() { this.begin(); this.clips.length = 0; this.latest = this.clip = null }
  record() {
    const full = this.steps.length >= (this.waiting ? LEAD : LONGEST), s = full ? this.steps.shift()! : new Float64Array(this.sim.size)
    if (full) this.danced.shift()
    this.dance = taunts(this.sim.players[0]) ? this.dance + 1 : 0
    this.sim.save(s); this.steps.push(s); this.danced.push(this.dance)
  }
  // A new point starts, so the end of the last one is not part of it.
  begin() { this.steps = []; this.danced = []; this.waiting = true }
  /** The serve has been hit. */
  served() { this.waiting = false }
  // Keeps the point that has just been played.
  cut(good: boolean, trick: Clip["trick"]) {
    const m = this.sim.m
    this.latest = {
      steps: this.steps, danced: this.danced, side: m.land_x > 0 ? 1 : -1,
      stroke: STROKES[m.last_stroke], kmh: m.last_speed * 3.6, shots: m.rally, good, trick, score: [m.score0, m.score1],
    }
    this.begin()
    this.clips.push(this.latest)
    if (this.clips.length > KEPT) this.clips.splice(this.clips.indexOf(this.clips.reduce((a, b) => worth(b) < worth(a) ? b : a)), 1)
  }

  play(clip: Clip) {
    if (!this.clip) this.sim.save(this.back)
    this.clip = clip; this.i = 0; this.paused = false
    const hits = clip.steps.map(s => { this.sim.restore(s); return this.sim.m.hits })
    this.end = hits.flatMap((n, i) => i && n > hits[i - 1] ? [i] : []).slice(-2)
    this.show(0)
  }
  // Puts the match back as it was, unless it is about to be thrown away.
  stop(drop = false) { if (this.clip && !drop) this.sim.restore(this.back); this.clip = null }
  show(i: number) { this.i = Math.max(0, Math.min(this.last, i)); this.near = ease(-0.9, -0.1, (this.i - this.end[0]) * STEP); this.sim.restore(this.clip!.steps[this.place]) }
  // Moves on by real time and returns how far the picture lies past the last step, or -1 at the end.
  step(dt: number): number {
    const since = (h: number) => (this.i - h) * STEP
    this.rate = Math.min(1 - (1 - FAST) * ease(-0.5, -0.15, since(this.end[0])), ...this.end.map(h => since(h) < -0.15 ? 1 : pace(since(h))))
    const i = this.i + dt * this.rate / STEP
    this.show(i)
    if (i >= this.last) return -1
    // The next step is known. So slow, a shuttle that only flew on would pass the racket and jump back to it.
    const now = this.sim.raw(), next = this.clip!.steps[this.place + 1]
    for (let k = 0; k < 3; k++) now[k] += (next[k] - now[k]) * (i % 1)
    return (i % 1) * STEP
  }
}
