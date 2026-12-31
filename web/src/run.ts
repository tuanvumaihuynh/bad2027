import { isClean, PHASE, STROKES, type MatchState, type PlayerState } from "./sim"

interface Shot { mine: boolean, serve: boolean, clean: boolean, smash: number, missed: boolean, sure: boolean }

/**
 * The clean hits I have in a row, and the smash a hit answers. Online a hit is first drawn
 * on a guess, so every shot is kept by its number and written again once it is certain.
 */
export class Run {
  private shots: Shot[] = []
  private whiffs = 0

  /** A hit as it is drawn. */
  strike(m: MatchState, me: PlayerState, sure = false) {
    if (m.phase !== PHASE.RALLY || this.shots[m.hits]?.sure) return
    this.shots[m.hits] = { mine: m.hitter === 0, serve: m.served > 0.5, clean: isClean(m, me), smash: STROKES[m.last_stroke] === "smash" ? m.last_speed : 0, missed: false, sure }
  }
  /** What both sides are certain of. Asked every frame. */
  settle(m: MatchState, me: PlayerState) {
    this.strike(m, me, true)
    if (m.whiffs > this.whiffs) { this.whiffs = m.whiffs; const to = this.shots[m.hits]; if (to && !to.mine) to.missed = true }
  }
  /** Clean hits in a row up to hit `n`. A serve has nothing to time, so it neither counts nor breaks the row. */
  upTo(n: number) {
    let row = 0
    for (; n > 0; n--) {
      const s = this.shots[n]
      if (!s || s.mine && s.serve) continue
      if (s.mine ? !s.clean : s.missed) break
      if (s.mine) row++
    }
    return row
  }
  /** Speed of the smash that hit `n` sends back, m/s; 0 when it answers no smash. */
  answers(n: number) { return this.shots[n]?.serve ? 0 : this.shots[n - 1]?.smash ?? 0 }
}
