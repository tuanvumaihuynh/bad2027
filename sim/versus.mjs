// A match between two people: both ends of the court must play by the same rules.
// Usage: node sim/versus.mjs [matches]
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { PLAYER_IDS, PLAYERS, RACKETS } from "../web/src/roster.ts"
import { PHASE, Sim, STROKES } from "../web/src/sim.ts"
import { pct, sim } from "./match.mjs"
import { feinter } from "./feints.mjs"
import { usual } from "./usual.mjs"

const bytes = await readFile(new URL("../web/public/sim.wasm", import.meta.url))
const [a, b, back] = [await Sim.from(bytes), await Sim.from(bytes), await Sim.from(bytes)]
const same = (x, y) => x.every((v, i) => v === y[i])   // 0 and -0 are the same place
const count = Number(process.argv[2] || 40), served = [0, 0], won = [0, 0], rallies = [], mix = {}
let steps = 0, faced = 0, met = 0, feints = 0

// The hands read the match in `sim`, so each of the two gets it from their own end. The far one feints.
const keysOf = seeds => { const hands = [usual(seeds[0]), feinter(.5)(seeds[1])]; return (world, i) => { sim.restore(world.raw()); if (i) sim.turn(); return hands[i]() } }

for (let g = 0; g < count; g++) {
  const pair = [PLAYER_IDS[g % PLAYER_IDS.length], PLAYER_IDS[(g * 3 + 1) % PLAYER_IDS.length]]
  a.init({ seed: 7 + 31 * g, level: 0, style: 0, target: 11, need: 1 }); a.two()
  pair.forEach((id, i) => { a.player(i, PLAYERS[id]); a.racket(i, RACKETS[PLAYERS[id].racket]) })
  b.restore(a.raw()); b.turn()
  back.restore(b.raw()); back.turn()
  assert(same(a.raw(), back.raw()), "turning twice gives the match back")
  served[a.m.server]++
  const keys = keysOf([325 + 123 * g, 991 + 77 * g])
  let hits = 0, attack = false
  while (a.m.phase !== PHASE.OVER) {
    assert(++steps < 4e6, "a match must end")
    const near = keys(a, 0), far = keys(a, 1)
    a.versus(near, far); b.versus(far, near)
    back.restore(b.raw()); back.turn()
    if (!same(a.raw(), back.raw())) assert.fail(`the ends differ at step ${steps}: ${[...a.raw()].flatMap((v, i) => v === back.raw()[i] ? [] : [`${i}: ${v} ${back.raw()[i]}`]).slice(0, 5)}`)
    if (a.m.hits !== hits) {
      hits = a.m.hits
      const st = STROKES[a.m.last_stroke]
      mix[st] = (mix[st] || 0) + 1
      feints += a.players[a.m.hitter].trick > 0
      assert.equal(a.players[0].fooled + a.players[1].fooled, 0, "nobody makes a person stumble")
      if (attack) met++
      if (attack = st === "smash" || st === "kill") faced++
    }
    if (a.m.phase === PHASE.DEAD && a.m.timer === 0) { rallies.push(a.m.rally); attack = false; assert(a.raw().every(Number.isFinite), "finite") }
  }
  won[a.m.winner]++
}
rallies.sort((x, y) => x - y)
console.log(`two people: ${count} matches, near end wins ${won[0]}, serves first ${served[0]} | points ${rallies.length}, rally median ${rallies[rallies.length >> 1]} longest ${rallies.at(-1)} | feints ${feints} | attacks met ${pct(met, faced)} | ${JSON.stringify(mix)}`)
assert(feints > count, `only ${feints} feints`)
assert(served[0] > count * 0.25 && served[1] > count * 0.25, "either end may serve first")
assert(rallies[rallies.length >> 1] >= 3 && rallies.at(-1) < 400, "rallies are neither over at once nor endless")

// Nobody presses anything: the serves come by themselves and the match still ends.
a.init({ seed: 3, level: 0, style: 0, target: 11, need: 1 }); a.two()
let idle = 0
while (a.m.phase !== PHASE.OVER && idle < 120 * 1200) { a.versus(0, 0); idle++ }
assert.equal(a.m.phase, PHASE.OVER, "a match nobody plays ends")
