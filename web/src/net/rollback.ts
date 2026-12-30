// Keeps one match the same on two machines that hear each other's keys late. It plays on with a
// guess, and when the real keys differ it goes back to that step and plays forward again.
import type { Sim } from "../sim"

export const DELAY = 2    // steps between a key and its effect: 17 ms that hide much of the way across
export const BACK = 24    // it never plays further than this past what it knows for sure: 200 ms
const RING = 128          // steps kept; more than either side can be ahead of the other

export class Rollback {
  step = 0                // the next step to play
  known = DELAY           // the other's keys are known for every step before this one
  depth = 0               // steps played again by the last correction
  private mine = new Uint16Array(RING)
  private theirs = new Uint16Array(RING)
  private used = new Uint16Array(RING)      // what stood in for them
  private states: Float64Array[]            // the match before each step
  private wrong = Infinity                  // the first step played with a wrong guess

  constructor(private world: Sim, private seat: number) {
    this.states = Array.from({ length: RING }, () => new Float64Array(world.size))
    world.save(this.states[0])
  }

  /** False while it has to wait for the other side. */
  get free() { return this.step - this.known < BACK }
  /** Every step before this one is final, on both machines. */
  get sure() { return Math.min(this.known, this.step) }
  /** The match before a step, as far as it is still kept. Final up to `sure`, once `correct` has run. */
  state(step: number) { return this.states[step % RING] }
  /** My keys from a step on, as far as they are set. */
  keys(from: number) { return Array.from({ length: Math.max(0, this.step + DELAY - from) }, (_, i) => this.mine[(from + i) % RING]) }

  hear(from: number, keys: ArrayLike<number>) {
    for (let i = 0; i < keys.length; i++) {
      const s = from + i
      if (s < this.known) continue
      if (s > this.known || s >= this.step + RING / 2) return   // a gap, or nothing an honest side would send
      this.theirs[s % RING] = keys[i]; this.known++
      if (s < this.step && this.used[s % RING] !== keys[i]) this.wrong = Math.min(this.wrong, s)
    }
  }

  /** Puts right what was guessed wrong. Returns true when the picture changed. */
  correct(): boolean {
    if (this.wrong >= this.step) { this.depth = 0; return false }
    const to = this.step
    this.depth = to - this.wrong; this.step = this.wrong; this.wrong = Infinity
    this.world.restore(this.state(this.step))
    while (this.step < to) this.play()
    return true
  }

  /** Plays one step. `keys` count from `DELAY` steps later on. */
  advance(keys: number) { this.mine[(this.step + DELAY) % RING] = keys; this.play() }

  private play() {
    const i = this.step % RING, me = this.mine[i]
    // Whoever holds a key most likely still holds it.
    const them = this.used[i] = this.theirs[(this.step < this.known ? this.step : this.known - 1) % RING]
    if (this.seat) this.world.versus(them, me); else this.world.versus(me, them)
    this.world.save(this.states[++this.step % RING])
  }
}

/** A short print of a state. Two machines that agree on it agree on every bit, for all that matters here. */
export function print(state: Float64Array) {
  const words = new Uint32Array(state.buffer, state.byteOffset, state.length * 2)
  let h = 0x811c9dc5
  for (const w of words) { h = Math.imul(h ^ w, 0x01000193); h ^= h >>> 15 }
  return h >>> 0
}
