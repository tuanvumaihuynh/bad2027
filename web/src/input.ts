// Where the actions on court come from.
import { actionOf, BITS, isMove, type Move } from "./actions.ts"

/** Something to play with. The game asks it once for every step. */
export interface Source {
  /** The bits of one step. */
  take(): number
  holds(move: Move): boolean
  clear(): void
}

/** The keyboard. It is told of every key that goes down on court or comes up. */
export class Keys implements Source {
  private down = new Map<string, Move>()   // by key: two of them may do the same
  private tapped = 0
  press(code: string) {
    const a = actionOf("court", code)
    if (a && isMove(a)) { this.down.set(code, a); this.tapped |= BITS[a] }
  }
  release(code: string) { this.down.delete(code) }
  /** Whatever is down comes up; a tap still counts. */
  letGo() { this.down.clear() }
  // A tap shorter than one step still counts once.
  take() { let b = this.tapped; this.tapped = 0; for (const a of this.down.values()) b |= BITS[a]; return b }
  holds(move: Move) { return [...this.down.values()].includes(move) }
  clear() { this.down.clear(); this.tapped = 0 }
}
