// The first minutes on court: small steps, each done by doing it.
import type { Move } from "./actions"
import type { Play } from "./play"
import { NONE, STROKES, type Stroke } from "./sim.ts"
import type { Key } from "./words"

const RUN: Move[] = ["up", "left", "down", "right"]
// `feed` and `pace` are places in FEEDS and SPEEDS. `done` is asked once a frame.
interface Step { title: Key, text: Key, needs: Move[], feed: number, pace: number, done(l: Lesson): boolean }
const CLEAR = 1   // as `keyOf` tells the buttons apart: a low smash lifts just like a clear, so the stroke is not enough
const landed = (l: Lesson, ...strokes: Stroke[]) => l.down && l.play.m.land_in > 0.5 && strokes.includes(l.shot)
const STEPS: Step[] = [
  { title: "Run to the ring", text: "The shuttle comes down there. The ring turns green once you are in it.", needs: RUN, feed: 1, pace: 2, done: ({ play: { m } }) => m.hitter === 1 && m.cue < 0.5 && m.fit === 1 },
  { title: "Hold a shot", text: "Stop in the ring and hold {clear}. Yellow is a forehand, blue a backhand.", needs: ["clear"], feed: 1, pace: 2, done: l => l.held > 0.2 },
  // Ends once that shot has landed, so nobody misses where it went.
  { title: "Let go on time", text: "Keep {clear} down. A white ring closes in: let go when it meets the circle.", needs: ["clear"], feed: 1, pace: 2, done: l => l.down && l.play.timed && l.play.by === CLEAR },
  { title: "Aim", text: "While you hold {clear}, steer the mark onto the orange circle. Aim with {aim}: a little for near, more for the lines.", needs: ["clear", ...RUN], feed: 1, pace: 1, done: l => l.down && l.onTarget && l.play.by === CLEAR },
  { title: "Drop it short", text: "Same timing, with {drop}. The shuttle falls just behind the net.", needs: ["drop"], feed: 1, pace: 1, done: l => landed(l, "drop", "net", "chop") },
  { title: "Smash", text: "Same timing, with {smash}, while the shuttle is high. {jump} first makes you jump.", needs: ["smash", "jump"], feed: 1, pace: 1, done: l => landed(l, "smash", "kill") },
  { title: "Fool them", text: "Hold {smash} as for a smash. Just as the white ring meets the circle, press {drop}: it drops instead. Changing later fools better, sooner is safer.", needs: ["smash", "drop"], feed: 1, pace: 1, done: l => landed(l, "drop", "chop") && l.play.me.trick > 0 },
  { title: "Block a smash", text: "Now it comes fast. Run into the ring and hold {drop}. The racket blocks by itself, best in the middle.", needs: ["drop", ...RUN], feed: 4, pace: 2, done: l => landed(l, "block") },
  { title: "You are ready", text: "In a match, {drop} serves short and {clear} serves high, onto the marks. Move them with {aim}. Win a rally, win a point. The bar at your feet is your breath for the rally, the thin one under it your strength for the match.", needs: [], feed: 0, pace: 1, done: () => false },
]

/** What the player is shown. */
export interface Card { at: number, of: number, title: Key, text: Key, needs: Move[] }

export class Lesson {
  private step = -1
  private hits = 0
  private lands = 0
  private on0 = 0
  held = 0                // seconds a clear has been held
  shot: Stroke = NONE     // my last one since this step began
  down = false            // it has just landed
  onTarget = false        // and on the target
  readonly play: Play
  private show: (card: Card | null) => void
  private over: () => void
  constructor(play: Play, show: (card: Card | null) => void, over: () => void) { this.play = play; this.show = show; this.over = over }

  get on() { return this.step >= 0 }
  start() { this.go(0) }
  stop() { if (this.on) this.play.feed = this.play.pace = 0; this.step = -1; this.show(null) }
  /** On to the next step, done or not. */
  next() { if (this.step + 1 < STEPS.length) this.go(this.step + 1); else this.over() }

  private go(to: number) {
    const { play } = this, s = STEPS[this.step = to]
    play.feed = s.feed; play.pace = s.pace
    this.held = 0; this.shot = NONE; this.on0 = play.score.on; this.hits = play.m.hits; this.lands = play.m.lands
    if (s.title === "Aim") play.newTarget([5.9]); else play.hideTarget()   // where a clear can land
    this.redraw()
  }
  /** Shows the card again, after the names of the controls have changed. */
  redraw() { if (this.on) { const { title, text, needs } = STEPS[this.step]; this.show({ at: this.step, of: STEPS.length, title, text, needs }) } }

  update(dt: number) {
    const { m, me, score } = this.play
    if (m.hits !== this.hits) { this.hits = m.hits; this.shot = m.hitter === 0 ? STROKES[m.last_stroke] : NONE }
    this.down = m.lands !== this.lands && this.shot !== NONE; this.lands = m.lands
    this.onTarget = score.on > this.on0; this.on0 = score.on
    this.held = me.hold === CLEAR ? this.held + dt : 0
    if (STEPS[this.step].done(this)) this.next()
  }
}
