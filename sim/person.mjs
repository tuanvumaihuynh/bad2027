// The ordinary user of usual.mjs who also does what people do: jumps into some smashes, places them, and against a
// smash holds the shot it chose and lets go at the moment, as well as it can.
// Usage: node sim/person.mjs [person, smasher or mixed] [matches]
import { judge } from "./attack.mjs"
import { m, p, o } from "./match.mjs"
import { STROKES } from "../web/src/sim.ts"
import { feinter } from "./feints.mjs"
import { done, jobOf, pool, total } from "./pool.mjs"
import { measure, usual } from "./usual.mjs"
const JUMP = 128, UP = 4, DOWN = 8, J = 32, K = 16, L = 64, SHOTS = J | K | L, HARD = [5, 10]
export function person(seed, { jumps = .3, lines = .5 } = {}) {
  const hands = usual(seed)
  let dice = seed + 9, seen = -1, up = 0, side = 0, deep = 0, wait = 0, err = 0, held = false, over = false, pick = 0
  const rnd = () => (dice = dice*16807 % 2147483647)/2147483647
  return () => {
    let key = hands()
    if (seen !== m.hits + m.tell) {
      seen = m.hits + m.tell; up = rnd() < jumps ? .06 + .14*rnd() : 0; pick = rnd()
      side = Math.sign(o.x || 1)*(rnd() < .7 ? -1 : 1)*(rnd() < lines ? 2.2 : .6 + rnd()); deep = rnd() < .3 ? 5.6 : 0
      wait = .24 + .08*rnd(); err = (rnd() + rnd() - 1)*.06; held = over = false
    }
    if (m.phase !== 1 || !m.hitter && !m.tell) return key
    if (m.tell || HARD.includes(m.last_stroke)) {
      if ((wait -= 1/120) > 0) return 0
      if (p.hold) held = true
      if (held && m.hitter === 1 && m.cue <= err) over = true
      return key & ~SHOTS & (m.lock ? 0 : ~0) | (over ? 0 : pick < .6 ? J : pick < .88 ? K : L)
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
const USERS = { person, smasher, mixed: feinter(.3) }, PARTS = 5, job = jobOf(import.meta.url)
if (job) done(measure(job.level, job.n, USERS[job.user], job.from))
else if (import.meta.main) {
  const user = process.argv[2] || "person", n = +(process.argv[3] || 100)
  const jobs = [0, 1, 2].flatMap(level => Array.from({ length: PARTS }, (_, i) => ({ user, level, n: n/PARTS, from: i*n/PARTS }))), got = await pool(import.meta.url, jobs)
  for (const level of [0, 1, 2]) {
    const r = total(got.filter((_, i) => jobs[i].level === level))
    console.log(`${user} at ${["Rookie", "Pro", "Ace"][level]} wins ${r.wins} of ${n}, ${Math.round(100*r.points/r.total)}% of the points`)
    judge(r.attacks, level, false, true)
  }
}
