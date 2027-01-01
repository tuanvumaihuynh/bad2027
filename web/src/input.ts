// Where the actions on court come from.
import { actionOf, BITS, isMove, type Move, type Place } from "./actions.ts"
import { PHASE, type MatchState, type PlayerState, type Sim } from "./sim.ts"
import { Thumbs } from "./thumbs.ts"

/** What a player's own hands can see of a match: their player, what is on, and the shuttle that comes.
 * `rush` is an attack, `back` a backhand, and the rest stands in `Match` of main.blood. */
export interface Own { me: PlayerState, serving: boolean, coming: boolean, rush: boolean, back: boolean, cue: number, lock: number, near: number }
const HARD = [5, 10]   // smash and kill
export function own({ m, players }: Sim, seat: 0 | 1 = 0): Own {
  const of = (near: keyof MatchState, far: keyof MatchState) => m[seat ? far : near], told = of("tell", "far_tell") > 0.5
  const coming = m.phase === PHASE.RALLY && (m.hitter !== seat || told)
  return { me: players[seat], serving: m.phase === PHASE.SERVE && m.server === seat, coming, rush: coming && (told || HARD.includes(m.last_stroke) || m.counter > 0.5), back: of("side", "far_side") < 0, cue: of("cue", "far_cue"), lock: of("lock", "far_lock"), near: of("near", "far_near") }
}

/** Something to play with. The game asks the one in use once for every step. */
export interface Source {
  /** The bits of one step. It may look at the match first; `late` is how many steps they take to count. */
  take(own: () => Own, late?: number): number
  holds(move: Move): boolean
  /** The shot with which a serve is being aimed, if it is held back until then. */
  readonly serving: Move | null
  clear(): void
}

/** The keyboard. It is told of every key that goes down on court or comes up. */
export class Keys implements Source {
  private down = new Map<string, Move>()   // by key: two of them may do the same
  private tapped = 0
  readonly serving = null   // a key serves as it goes down
  press(code: string, place: Place = "court") {
    const a = actionOf(place, code)
    if (a && isMove(a)) { if (a !== "taunt") this.down.set(code, a); this.tapped |= BITS[a] }   // a taunt is pressed, never held
  }
  release(code: string) { this.down.delete(code) }
  /** Whatever is down comes up; a tap still counts. */
  letGo() { this.down.clear() }
  // A tap shorter than one step still counts once.
  take() { let b = this.tapped; this.tapped = 0; for (const a of this.down.values()) b |= BITS[a]; return b }
  holds(move: Move) { return [...this.down.values()].includes(move) }
  clear() { this.down.clear(); this.tapped = 0 }
}

/** Every source there is, and the one in use. */
export class Input implements Source {
  readonly keys = new Keys()
  readonly thumbs = new Thumbs()
  private now: Source = this.keys
  use(source: "keys" | "thumbs") { this.clear(); this.now = this[source] }
  take(own: () => Own, late = 0) { return this.now.take(own, late) }
  holds(move: Move) { return this.now.holds(move) }
  get serving() { return this.now.serving }
  clear() { this.keys.clear(); this.thumbs.clear() }
}
