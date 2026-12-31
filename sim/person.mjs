// The ordinary user of usual.mjs who also does what people do: jumps into some smashes, places them, and against a
// smash holds the shot it chose and lets go at the moment, as well as it can.
import { m, p, o } from "./match.mjs"
import { STROKES } from "../web/src/sim.ts"
import { usual } from "./usual.mjs"
const JUMP = 128, UP = 4, DOWN = 8, J = 32, K = 16, L = 64, SHOTS = J | K | L, HARD = [5, 10]
export function person(seed, { jumps = .3, lines = .5 } = {}) {
  const hands = usual(seed)
  let dice = seed + 9, seen = -1, up = 0, side = 0, deep = 0, wait = 0, err = 0, held = false, done = false, pick = 0
  const rnd = () => (dice = dice*16807 % 2147483647)/2147483647
  return () => {
    let key = hands()
    if (seen !== m.hits + m.tell) {
      seen = m.hits + m.tell; up = rnd() < jumps ? .06 + .14*rnd() : 0; pick = rnd()
      side = Math.sign(o.x || 1)*(rnd() < .7 ? -1 : 1)*(rnd() < lines ? 2.2 : .6 + rnd()); deep = rnd() < .3 ? 5.6 : 0
      wait = .24 + .08*rnd(); err = (rnd() + rnd() - 1)*.06; held = done = false
    }
    if (m.phase !== 1 || !m.hitter && !m.tell) return key
    if (m.tell || HARD.includes(m.last_stroke)) {
      if ((wait -= 1/120) > 0) return 0
      if (p.hold) held = true
      if (held && m.hitter === 1 && m.cue <= err) done = true
      return key & ~SHOTS & (m.lock ? 0 : ~0) | (done ? 0 : pick < .6 ? J : pick < .88 ? K : L)
    }
    if (p.hold === 3 && STROKES[m.shot] === "smash" && m.cue < 8) {
      if (m.lock && !m.stale) key = key & SHOTS | (m.mark_x < side - .15 ? 2 : m.mark_x > side + .15 ? 1 : 0) | (deep && m.mark_z > -deep + .2 ? UP : 0)
      if (up && m.cue < up) key |= JUMP
    }
    return key
  }
}
/** Smashes whatever is high enough, nearly always with a jump. */
export const smasher = seed => { const hands = person(seed, { jumps: .8 }); return () => { const k = hands(); return k & SHOTS && p.cy > 1.95 && !m.tell && !HARD.includes(m.last_stroke) ? k & ~SHOTS | L : k } }
