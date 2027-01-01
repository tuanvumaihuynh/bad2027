import assert from "node:assert/strict"
import { PLAYER_IDS as ids } from "../web/src/roster.ts"
import { sim, play, m, p, o, pct } from "./match.mjs"
// What whole matches between computers leave on the bar at the last serve, and what one point does to it.
const run = (target, games) => {
  const left = [], took = [], back = []; let phase = 0, at = [1, 1], end = [1, 1]
  const watch = {
    reset() { phase = 0; at = end = [1, 1] },
    observe() { if (m.phase === 1 && phase !== 1) { const now = [p.stam, o.stam]; now.forEach((v, i) => back.push(v - end[i])); at = now } phase = m.phase },
    point() { end = [p.stam, o.stam]; end.forEach((v, i) => took.push(at[i] - v)) },
  }
  for (let g = 0; g < games; g++) { const pair = [ids[g % ids.length], ids[(g*3 + 1) % ids.length]]; play(501 + g*31, 1, null, pair, watch, target); left.push(...at) }
  const mean = a => a.reduce((s, v) => s + v, 0)/a.length
  console.log(`to ${target}: ${pct(mean(left), 1)} at the last serve, at least ${pct(Math.min(...left), 1)}; a rally takes ${pct(mean(took), 1)}, at most ${pct(Math.max(...took), 1)}, its end gives back ${pct(mean(back), 1)}`)
  return { all: mean(left), took: mean(took), back: mean(back) }
}
const short = run(11, 6*ids.length), long = run(21, 4*ids.length)
assert(short.all > .57 && short.all < .68, "a match to 11 leaves about 60 to 65%")
assert(long.all > .31 && long.all < .43, "a match to 21 leaves about 35 to 40%")
// Who lasts longer in the same match: the wall of the game against three who like to hit.
let wall = 0, hitter = 0
for (let g = 0; g < 30; g++) { play(901 + g*31, 1, null, ["yong", ["gaade", "axelson", "wey"][g % 3]], undefined, 21); wall += p.stam/30; hitter += o.stam/30 }
console.log(`after matches to 21 yong has ${pct(wall, 1)} left and the hitters ${pct(hitter, 1)}`)
assert(wall > hitter + .05, "a wall lasts longer than a hitter")
for (const r of [short, long]) assert(r.back > 0 && r.back < .75*r.took, "the bar must be seen to go down")
// Practice lasts as long as you like.
sim.init({ seed: 7, level: 1, style: 0, target: 11, need: 1 })
for (let i=0; i<120*120; i++) sim.feed(m.hitter === 1 && m.cue < .3 && m.cue > 0 ? 16 : 0, 1)
assert(m.hits > 20)
assert(p.stam > .99)
