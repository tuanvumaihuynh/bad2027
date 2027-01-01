import assert from "node:assert/strict"
import { PLAYER_IDS as ids } from "../web/src/roster.ts"
import { sim, play, m, p, o, pct } from "./match.mjs"
// The two bars over whole matches between computers: breath by the length of the rally, and the tank at the end.
const groups = [[1, 9], [10, 19], [20, 29], [30, 999]].map(([lo, hi]) => ({ lo, hi, n: 0, stam: 0, next: 0 }))
const run = (target, games) => {
  const r = { tank: 0, slow: 0, steps: 0, time: 0 }; let last = null, phase = 0
  const watch = {
    reset() { last = null; phase = 0 },
    observe() {
      if (m.phase === 1) { r.steps++; if (Math.min(p.stam, o.stam) < .5) r.slow++; if (phase !== 1 && last) last.next += (p.stam + o.stam)/2 }
      phase = m.phase
    },
    point() { last = groups.find(g => m.rally <= g.hi); last.n++; last.stam += (p.stam + o.stam)/2 },
  }
  for (let g = 0; g < games; g++) { play(501 + g*31, 1, null, [ids[g % ids.length], ids[(g*3 + 1) % ids.length]], watch, target); r.tank += (p.tank + o.tank)/2/games; r.time += m.time/games }
  console.log(`to ${target}: the tank ends at ${pct(r.tank, 1)}, someone short of breath in ${pct(r.slow, r.steps)} of play, ${Math.round(r.time)} s`)
  return r
}
const short = run(11, 60), long = run(21, 30)
for (const g of groups) console.log(`rally ${g.lo}+`.padEnd(10), String(g.n).padStart(4), `points, breath left ${(g.stam/g.n).toFixed(2)}, at the next serve ${(g.next/g.n).toFixed(2)}`)
const mean = groups.map(g => g.stam/g.n)
assert(mean[0] > .66, "an ordinary rally must not wear anyone out")
// Breath comes back within a rally, so only the very long ones leave it low.
assert(mean[2] < .76 && mean[3] < .68, "a long rally must show")
assert(mean.every((v, i) => !i || v < mean[i-1]), "longer rallies must tire more")
assert(groups.every(g => g.next/g.n > .85), "a point's rest brings the breath back")
assert(short.tank > .66 && short.tank < .8 && long.tank > .42 && long.tank < .6, "a match must cost what it should")
// Practice lasts as long as you like.
sim.init({ seed: 7, level: 1, style: 0, target: 11, need: 1 })
for (let i=0; i<120*120; i++) sim.feed(m.hitter === 1 && m.cue < .3 && m.cue > 0 ? 16 : 0, 1)
assert(m.hits > 20)
assert(p.tank > .99)
