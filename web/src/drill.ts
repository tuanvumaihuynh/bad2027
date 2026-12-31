// Counts the saves against the machine's smashes: every place it can smash to has a tally of its
// own. A save is a return that lands in. The longer the run, the faster the next smash.
import { pace, PLACES, SMASHES, type MatchState, type PlayerState } from "./sim.ts"

/** Whether a smash was saved, how long the run is now, or was when it ended, and whether that makes the next one faster. */
export interface Saved { ok: boolean, run: number, faster: boolean }

export class Drill {
  place: number   // in PLACES
  private tallies = PLACES.map(() => ({ shots: 0, on: 0, streak: 0, best: 0 }))
  private steady: boolean   // for the lesson: never faster
  constructor(place: number, steady = false) { this.place = place; this.steady = steady }
  get score() { return this.tallies[this.place] }
  private after(run: number) { return pace(this.steady ? 0 : run) }
  private rises(run: number) { return run > 0 && this.after(run) > this.after(run - 1) }
  /** Of the next smash, m/s. Only the feed of smashes gets faster, not those among mixed shuttles. */
  speed(feed: number) { return this.after(feed === SMASHES ? this.score.streak : 0) }
  /** Whether the last save here made it faster. */
  get risen() { return this.rises(this.score.streak) }
  /** On to the next place. */
  turn(by = 1) { this.place = (this.place + by + PLACES.length) % PLACES.length }
  /** A shuttle has come down. A smash counts where it was asked for, even if another place or feed has been chosen since. Null for any other shuttle. */
  landed(m: MatchState, machine: PlayerState): Saved | null {
    if (machine.button !== SMASHES || machine.aim_z < 0) return null
    const s = this.tallies[machine.aim_z], ok = m.hitter === 0 && m.land_in > 0.5, run = ok ? s.streak + 1 : s.streak
    s.shots++; s.streak = ok ? run : 0
    if (ok) { s.on++; s.best = Math.max(s.best, run) }
    return { ok, run, faster: ok && this.rises(run) }
  }
}
