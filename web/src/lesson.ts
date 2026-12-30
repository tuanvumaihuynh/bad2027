// The first visit to the practice court: four small steps, each done by doing it.
import type { Play } from "./play"

const DONE = "bad2027.learned"
const key = (...k: string[]) => k.map(x => `<kbd>${x}</kbd>`).join("")

export class Lesson {
  private step = -1
  private held = 0
  private hits = 0
  private rest = 0
  constructor(private play: Play, private tell: (html: string) => void) {}
  get on() { return this.step >= 0 }
  start() {
    let known = false
    try { known = localStorage.getItem(DONE) === "1" } catch { /* private window */ }
    this.step = known ? -1 : 0; this.held = this.hits = this.rest = 0
    if (known) this.tell(""); else { this.play.feed = 1; this.play.pace = 1; this.say() }
  }
  stop() { this.step = -1; this.tell("") }
  private say() {
    this.tell([
      `Run into the ring with ${key("W", "A", "S", "D")}`,
      `Stand in the ring and hold ${key("K")}`,
      `Keep ${key("K")} down, let go when the white ring meets the circle`,
      `While you hold ${key("K")}, steer the shot onto the orange circle with ${key("W", "A", "S", "D")}`,
      `That is the game. ${key("J")} drops, ${key("L")} smashes, ${key("Space")} jumps`,
    ][this.step])
  }
  private next() { this.step++; this.rest = 0; this.hits = 0; this.say(); if (this.step === 3) this.play.newTarget([5.9]) }   // where a clear can land
  update(dt: number) {
    if (this.step < 0) return
    const { m, me, score } = this.play
    this.rest += dt
    if (this.step === 0 && m.hitter === 1 && m.cue < 0.5 && m.fit > 0.9) this.next()
    else if (this.step === 1) { this.held = me.hold > 0 ? this.held + dt : 0; if (this.held > 0.2) this.next() }
    else if (this.step === 3 && score.on > this.hits) this.next()
    else if (this.step === 4 && this.rest > 9) { try { localStorage.setItem(DONE, "1") } catch { /* private window */ } this.play.pace = 0; this.stop() }
  }
  // Called for each shot of the player.
  struck(good: boolean) { if (this.step === 2 && good) { this.next(); this.hits = this.play.score.on } }
}
