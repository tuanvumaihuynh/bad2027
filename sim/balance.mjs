import assert from "node:assert/strict"
import { LEAVE } from "../web/src/sim.ts"
import { PLAYERS, RACKETS } from "../web/src/roster.ts"
import { sim, play, report, m, p } from "./match.mjs"

// Cancel a load even while the shot key stays down, with no release on key-up.
sim.init({ seed: 19, level: .5, style: 0, target: 11, need: 1 })
for (let i=0; i<400 && m.phase !== 1; i++) sim.feed(0, 1)
sim.feed(64, 1)
assert.equal(p.hold, 3)
sim.feed(LEAVE | 64, 1)
assert.equal(p.prev, LEAVE | 64)
assert.equal(p.hold + p.charge + p.buffer + p.button, 0)
for (let i=0; i<500 && m.phase === 1; i++) sim.feed(0, 1)
assert.equal(m.hits, 1)
assert.equal(m.lands, 1)

const pair = ["dang", "wey"]
play(2341, .5, null, pair)
assert.equal(p.left, 1)
assert.equal(p.bh, PLAYERS.dang.stats.backhand)
assert.equal(p.power, RACKETS[PLAYERS.dang.racket].power)
const snapshot = sim.raw().slice()
play(2341, .5, null, pair)
assert.deepEqual(sim.raw(), snapshot)
console.log("leave, persistence and deterministic replay passed")
for (const level of [0, .5, 1.1]) {
  const obs = report()
  const t = performance.now()
  let steps = 0
  for (let i=0; i<5; i++) {
    play(4001 + i*77, level, null, [], obs)
    steps += m.time * 120
  }
  console.log("auto", level, ((performance.now()-t)*1000/steps).toFixed(2), "us/step incl checks")
  obs.print()
}
