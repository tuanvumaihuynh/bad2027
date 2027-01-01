// Counts what comes back in a drill of the machine: every place it can send to has a tally of its own. The longer the run,
// the faster the next one. A smash is saved by any return that lands in. A drive has to go back as a drive, flat and in.
import { DRILLS, FLATS, pace, PLACES, STROKES, type DrillFeed, type MatchState, type PlayerState } from "./sim.ts"

// Seconds a flat drive is in the air at most. It peaks at some 2.4 m then; one hit late or with hardly any load floats up to 5 m, for 1.8 s.
const FLOATS = 1.2
/** Why one does not count: not touched, out or in the net, in but with another stroke, or a drive that floats. */
export type Flaw = "missed" | "out" | "stroke" | "high"
/** What became of a shuttle, how long the run is now, or was when it ended, and whether that makes the next one faster. */
export interface Result { flaw: Flaw | null, run: number, faster: boolean }

export class Drill {
  readonly feed: DrillFeed
  place: number   // in PLACES
  private tallies = PLACES.map(() => ({ shots: 0, on: 0, streak: 0, best: 0 }))
  private steady: boolean   // for the lesson: never faster
  constructor(feed: DrillFeed, place = 0, steady = false) { this.feed = feed; this.place = place; this.steady = steady }
  get score() { return this.tallies[this.place] }
  private after(run: number) { return pace(this.steady ? 0 : run, this.feed) }
  private rises(run: number) { return run > 0 && this.after(run) > this.after(run - 1) }
  /** Of the next shuttle, m/s. */
  get speed() { return this.after(this.score.streak) }
  /** Whether the last one here made it faster. */
  get risen() { return this.rises(this.score.streak) }
  /** On to the next place. */
  turn(by = 1) { const { places } = DRILLS[this.feed]; this.place = places[(places.indexOf(this.place) + by + places.length) % places.length] }
  private flaw(m: MatchState): Flaw | null {
    if (m.hitter !== 0) return "missed"
    if (m.land_in < 0.5) return "out"
    if (this.feed !== FLATS) return null
    return STROKES[m.last_stroke] !== "drive" ? "stroke" : m.land_t > FLOATS ? "high" : null
  }
  /** A shuttle has come down. It counts where it was asked for, even if another place or feed has been chosen since. Null for one that is not of this drill. */
  landed(m: MatchState, machine: PlayerState): Result | null {
    if (machine.button !== this.feed || machine.aim_z < 0) return null
    const s = this.tallies[machine.aim_z], flaw = this.flaw(m), run = flaw ? s.streak : s.streak + 1
    s.shots++; s.streak = flaw ? 0 : run
    if (!flaw) { s.on++; s.best = Math.max(s.best, run) }
    return { flaw, run, faster: !flaw && this.rises(run) }
  }
}
