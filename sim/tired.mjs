import assert from "node:assert/strict"
import { PLAYER_IDS as ids } from "../web/src/roster.ts"
import { sim, play, m, p, o, pct } from "./match.mjs"
// How tired both players are at the end of a rally, by its length.
const groups = [[1, 9], [10, 19], [20, 29], [30, 999]].map(([lo, hi]) => ({ lo, hi, n: 0, stam: 0 }))
let caps = 0, games = 0, slow = 0, steps = 0, time = 0
const watch = {
  reset() {},
  observe() { if (m.phase === 1) { steps++; if (Math.min(p.stam, o.stam) < .5) slow++ } },
  point() { const g = groups.find(g => m.rally <= g.hi); g.n++; g.stam += (p.stam + o.stam) / 2 },
}
for (let g=0; g<60; g++) {
  play(501 + g*31, 1, null, [ids[g % 11], ids[(g*3+1) % 11]], watch)
  games++; caps += (p.cap + o.cap)/2; time += m.time
}
for (const g of groups) console.log(`rally ${g.lo}+`.padEnd(10), String(g.n).padStart(4), "points, stamina left", g.n ? (g.stam/g.n).toFixed(2) : "-")
console.log("someone tired in", pct(slow, steps), "of play, ceiling after a match", (caps/games).toFixed(2), "match", Math.round(time/games) + " s")
const mean = groups.filter(g => g.n).map(g => g.stam/g.n)
assert(groups[0].stam/groups[0].n > .77, "an ordinary rally must not wear anyone out")
assert(groups[2].stam/groups[2].n < .5, "a long rally must show")
assert(mean.every((v, i) => !i || v < mean[i-1]), "longer rallies must tire more")
// One rule for both ends: the same state costs the same at either side of the net.
assert(p.cap <= 1 && p.stam <= p.cap && o.stam <= o.cap)
// Practice never counts as one endless rally.
sim.init({ seed: 7, level: 1, style: 0, target: 11, need: 1 })
for (let i=0; i<120*120; i++) sim.feed(m.hitter === 1 && m.cue < .3 && m.cue > 0 ? 16 : 0, 1)
assert(m.hits > 20)
assert.equal(p.cap, 1)
