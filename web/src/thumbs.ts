// Two thumbs as the bits the simulation reads. The left one only runs. The right one holds a shot, and
// where it drags is where the shot goes: a small loop here drives the mark to the place it points at.
// It knows nothing of the browser, so sim/thumbs.mjs and dev/inputcheck.ts play with it.
import { AIM, APART, BITS, type Move } from "./actions.ts"
import type { Own, Source } from "./input.ts"
import { STEP, type PlayerState } from "./sim.ts"

const LEFT = BITS.left * AIM, RIGHT = BITS.right * AIM, LONG = BITS.up * AIM, SHORT = BITS.down * AIM
export type Shot = "drop" | "clear" | "smash"
/** A place in the reach of a stick: -1 to 1 across, and from short to long. */
export interface Lean { x: number, z: number }

// Seconds before the release at which an ordered jump leaves the floor. The hit then comes at the top of it.
const HOP = 0.14
const ROUND = 0.33                                // the same out of the backhand corner, which takes time to turn round in
const ROLL = 15                                   // steps between two shots that still make one feint
const GONE = 8                                    // steps until a shot let go must have reached the match, online too
const WAIT = 90                                   // steps a serve waits for its mark at most
const SMASH_AT = 4.2, BACK = 6.58                 // as in main.blood: where a smash is aimed at first, and where every aim stops
const PULL = 36, TOP = 9.8, SERVE = 2.9           // how the aim gets going and how fast it can be there, in units a second
const NEAR = 0.008                                // as close to the place as it needs to get, in units of the aim

interface Held { shot: Shot, from: Lean, lean: Lean, moved: boolean, sent: boolean, spent: boolean }
const clamp = (v: number) => Math.max(-1, Math.min(1, v))

export class Thumbs implements Source {
  run = 0                                         // direction bits of the left thumb
  private held: Held[] = []                       // shots under a finger, the last pressed last
  private tapped = 0                              // shots that came and went between two steps
  private want: Lean | null = null                // where the thumb points, or pointed as it let go
  private since = Infinity                        // steps since a shot was let go
  private base = { x: 0, z: 0 }                   // the aim before the thumb moves it
  private hop: "" | "now" | "wait" = ""
  private serve: { shot: Shot, left: number } | null = null
  private sent: number[] = []                     // the last aims, for those still on their way in a match online

  press(shot: Shot) {
    // A second shot takes over from the first, place and all: that is the feint.
    const from = this.want && (this.held.some(h => h.sent && !h.spent) || this.since < ROLL) ? this.want : { x: 0, z: 0 }, h: Held = { shot, from, lean: from, moved: from.x !== 0 || from.z !== 0, sent: false, spent: false }
    this.held = [...this.held.filter(o => o.shot !== shot), h]
    if (!h.moved) this.want = null
    this.tapped |= BITS[shot]; this.serve = null
  }
  /** Where the thumb on a shot has dragged it to. */
  drag(shot: Shot, to: Lean) {
    const h = this.held.find(h => h.shot === shot)
    if (!h || !h.moved && !to.x && !to.z) return
    h.moved = true; h.lean = { x: clamp(h.from.x + to.x), z: clamp(h.from.z + to.z) }
  }
  release(shot: Shot) {
    const h = this.held.find(h => h.shot === shot)
    if (!h) return
    this.held = this.held.filter(o => o !== h); this.since = 0
    if (shot !== "smash" && !h.sent) this.serve = { shot, left: WAIT }   // means something only before a serve of one's own
  }
  jump() { this.hop = "now" }
  /** A jump has been ordered and waits for its moment. */
  get armed() { return this.hop === "wait" }
  /** The serve that a thumb is holding or has just let go. */
  get serving() { const shot = this.serve?.shot ?? this.held.at(-1)?.shot; return shot === "smash" ? null : shot ?? null }
  holds(move: Move) { return this.held.some(h => h.shot === move) || (this.run & BITS[move]) > 0 }
  clear() { this.run = this.tapped = 0; this.held = []; this.want = this.serve = null; this.hop = ""; this.since = Infinity }

  /** The bits of one step. `late` is how many steps they take to count. */
  take(own: () => Own, late = 0): number {
    const o = own()
    let bits = APART | this.run, aim = 0
    this.since++
    if (o.serving) {
      // A press would serve at once, so the shot goes out only when it is let go and its mark is there.
      const h = this.held.filter(h => !h.spent).at(-1), { serve } = this
      if (h) { this.want = h.shot === "smash" ? null : h.lean }
      if (this.want) aim = this.steer(o.me, this.want, late, true)
      if (serve && o.me.stroke === 0 && (!aim || --serve.left <= 0)) { bits |= BITS[serve.shot]; this.serve = null }
    } else {
      this.serve = null
      if (o.coming) {
        for (const h of this.held) if (!h.spent) { bits |= BITS[h.shot]; h.sent = true }
        bits |= this.tapped
        const h = this.held.at(-1)
        if (h?.moved && !h.spent) this.want = h.lean
        // The mark goes on to its place after the thumb has let go, for as long as that shot is still to come.
        if (!h && this.since > GONE && o.me.hold === 0 && o.me.buffer <= 0 && (o.me.stroke === 0 || o.me.hit === 1)) this.want = null
        if (o.lock <= 1) this.base = { x: o.lock === 1 ? o.me.aim_x : 0, z: 0 }
        if (this.want) aim = o.lock < 1 ? this.toward(this.want) : this.steer(o.me, this.place(this.want, o), late, false)
      } else {
        // Whoever still holds a shot that has been played has to press again for the next one.
        for (const h of this.held) if (h.sent) h.spent = true
        this.want = null; this.since = Infinity
      }
    }
    this.tapped = 0
    if (this.leap(o)) bits |= BITS.jump
    this.sent = [...this.sent, aim].slice(-8)
    return bits | aim
  }

  // An order to jump waits until a high shuttle is there to be met at the top of it. Any other jump comes at once.
  private leap(o: Own) {
    if (!this.hop) return false
    if (this.hop === "wait" && !o.coming) { this.hop = ""; return false }
    if (o.coming && !o.rush && (o.cue > 8 || o.me.cy > 1.75 && o.cue > (o.back ? ROUND : HOP))) { this.hop = "wait"; return false }
    this.hop = ""; return true
  }
  // Units of the aim for a lean: an untouched stick leaves the aim where the stroke starts, a full one goes to the end of its range.
  private place({ x, z }: Lean, o: Own): Lean {
    const s = this.base.x, a = o.me.hold === 3 || o.me.stroke === 5 ? Math.max(0, (o.near - SMASH_AT) / (BACK - SMASH_AT)) : 0
    return { x: x < 0 ? s + (1 + s) * x : s + (1 - s) * x, z: z > 0 ? a + (1 - a) * z : z }
  }
  private toward(to: Lean) { return (to.x < 0 ? LEFT : to.x > 0 ? RIGHT : 0) | (to.z > 0 ? LONG : to.z < 0 ? SHORT : 0) }
  // Presses towards the place for as long as another step brings the aim nearer.
  private steer(p: PlayerState, to: Lean, late: number, serve: boolean) {
    const way = (at: number, pull: number, to: number, less: number, more: number) => {
      const sign = (bits: number) => bits & more ? 1 : bits & less ? -1 : 0
      for (const b of late ? this.sent.slice(-late) : []) { pull = serve ? SERVE * sign(b) : sign(b) && sign(b) * Math.max(PULL * STEP, sign(b) * pull); at = clamp(at + pull * STEP) }
      const left = to - at, next = (serve ? SERVE : Math.min(TOP, Math.max(0, pull * Math.sign(left)) + PULL * STEP)) * STEP
      return Math.abs(left) < Math.max(NEAR, next / 2) ? 0 : left > 0 ? more : less
    }
    return way(p.aim_x, p.pull_x, to.x, LEFT, RIGHT) | way(p.aim_z, p.pull_z, to.z, SHORT, LONG)
  }
}
