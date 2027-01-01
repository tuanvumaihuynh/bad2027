// A taunt is one bit among the keys of each step, held for as long as the dance lasts. The simulation keeps what was held
// and asks nothing of this bit, so a friend, a correction online and a replay all find the dance in the state of the match.
import { BITS, APART } from "./actions.ts"
import { STEP, type PlayerState } from "./sim.ts"

/** Seconds a taunt lasts. */
export const TAUNT = 2.1
const LONG = Math.round(TAUNT / STEP)
const GAP = 60       // steps without the bit between two dances: longer than any guess online, so nobody takes two for one
const PATIENCE = 90  // steps a press waits for the end of a stroke

/** Whether this player's keys say that they are taunting. */
export const taunts = (p: PlayerState) => (p.prev & BITS.taunt) > 0

export class Taunt {
  private left = 0
  private gap = 0
  private asked = 0
  stop() { if (this.left) this.gap = GAP; this.left = this.asked = 0 }
  /** Turns a press into a dance. Any other key ends it, and it waits until a stroke, a jump or a dive is over. */
  hold(keys: number, me: PlayerState): number {
    const own = keys & ~BITS.taunt, busy = me.stroke > 0 || me.save > 0 || me.down > 0 || me.y > 0
    this.gap = Math.max(0, this.gap - 1)
    if (own & ~APART) { this.stop(); return own }
    if (keys & BITS.taunt && !this.left) this.asked = PATIENCE
    if (busy && this.left) this.stop()
    if (this.asked && !busy && !this.gap) { this.asked = 0; this.left = LONG }
    this.asked = Math.max(0, this.asked - 1)
    if (!this.left) return own
    if (!--this.left) this.gap = GAP
    return own | BITS.taunt
  }
}
