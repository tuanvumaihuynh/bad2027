// Nobody turns their back to the net and then plays nothing: fast clears into the backhand corner, where the
// computer's legs are only just in time or too late.
// Usage: node sim/turned.mjs [matches]
import assert from "node:assert/strict"
import { PLAYER_IDS } from "../web/src/roster.ts"
import { m, o, p, play } from "./match.mjs"
import { usual } from "./usual.mjs"
const UP = 4, CLEAR = 16, SOFT_OR_SMASH = 96, AIM = 15
function corner(seed) {
  const base = usual(seed)
  return () => {
    let k = base()
    if (k & SOFT_OR_SMASH && m.phase === 1 && !m.tell && ![5, 10].includes(m.last_stroke)) k = k & ~SOFT_OR_SMASH | CLEAR
    if (m.shot !== 3 || !m.lock || m.stale) return k
    const x = o.left ? -2.1 : 2.1
    return k & ~AIM | (m.mark_x < x - .1 ? 2 : m.mark_x > x + .1 ? 1 : 0) | (m.mark_z > -6.4 ? UP : 0)
  }
}
const count = Number(process.argv[2] || 30)
for (const [level, name] of ["Rookie", "Pro", "Ace"].entries()) {
  let hits = 0, turned = 0, swung = false, points = 0, played = 0, wasted = 0
  const watch = {
    reset() { hits = turned = 0; swung = false },
    observe() {
      if (m.hits !== hits) { played += m.hitter === 1 && o.backhand > 0 && o.cy > 1.75; hits = m.hits; turned = 0; swung = false }
      if (m.phase !== 1 || m.hitter) return
      swung ||= o.stroke > 0 && o.hit === 0
      turned += o.think <= 0 && o.leave < .5 && o.backhand > .5 && o.cy > 1.75 && !o.stroke
    },
    // A moment of doubt right after the shot does not show yet.
    point() { points++; wasted += m.hitter === 0 && !swung && turned > 18 },
  }
  for (let g = 0; g < count; g++) play(87 + 47*g, level, corner(325 + 123*g), [PLAYER_IDS[g % PLAYER_IDS.length], PLAYER_IDS[(g*3 + 1) % PLAYER_IDS.length]], watch)
  console.log(name.padEnd(6), `fast clears to the backhand corner: ${played} overhead backhands in ${points} points, ${wasted} times it turned its back and played nothing`)
  assert(played > points/2, "these matches must be full of overhead backhands")
  assert.equal(wasted, 0, "it turned its back for a stroke it never played")
}
