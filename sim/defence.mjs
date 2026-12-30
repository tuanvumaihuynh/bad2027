import assert from "node:assert/strict"
import { STROKES } from "../web/src/sim.ts"
import { sim, m, p, o, setP, setM, setS } from "./match.mjs"
// The computer smashes; a scripted user answers with keys only.
const SMASH = 5, J = 32, K = 16, L = 64
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
const steer = () => (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
// Each returns the keys for a moment `t` seconds after the swing gives it away.
const WAYS = {
  timed: (t, w) => {
    if (t <= w.react) return 0
    // Lets go `err` seconds before the moment, or after it, when the block has already begun.
    if (p.hold) w.held = true
    if (w.held && (p.hold ? m.hitter === 1 && m.cue <= w.err : (w.late += 1/120) >= -w.err)) w.done = true
    return (m.lock ? 0 : steer()) | (w.done ? 0 : w.key)
  },
  mash: (t, w) => (t > w.react ? steer() | (Math.floor((t + w.phase)*16) % 2 ? w.key : 0) : 0),
  still: (t, w) => (t > w.react && Math.floor((t + w.phase)*16) % 2 ? w.key : 0),
  // One press, let go long before the shuttle comes.
  once: (t, w) => (t > w.react ? steer() | (t < w.react + .05 ? w.key : 0) : 0),
  none: () => 0,
}
function rally(way, key, level, n, anywhere = false) {
  const r = { n, hit: 0, back: 0, strokes: {}, height: 0, depth: 0, timed: 0, speed: 0, told: 0, shown: 0 }
  for (let k = 0; k < n; k++) {
    seed = 1000 + 7919*k + 1; rnd(); rnd()
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, style: 0, target: 11, need: 1 })
    const x = (rnd()*2 - 1)*1.8, z = -3.6 - 1.8*rnd()
    setM({ phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, timer: 0 })
    setS({ x, y: 2.55, z, vx: 0, vy: 0, vz: 0 })
    setP(1, { x: x + .15, z: z - .38, y: 0, cx: x, cy: 2.55, cz: z, stroke: SMASH, lead: .24, t: 0, hit: 0, quality: .75 + .25*rnd(), charge: Math.min(1, .62 + .24*m.level), aim_x: (rnd()*2 - 1)*(.84 + .32*Math.min(.5, m.level)), aim_z: rnd()*1.4 - .7 })
    setP(0, { x: (rnd() - .5)*.8, z: 3.35 + (rnd() - .5)*.5 })
    if (anywhere) setP(0, { x: (rnd() - .5)*5, z: .8 + 5.5*rnd() })
    const w = { react: .2 + .06*rnd(), phase: rnd(), err: (rnd() + rnd() - 1)*.05, key, held: false, late: 0, done: false }
    let t = -1/120
    const base = m.hits
    while (m.phase === 1 && (m.hits === base || m.hitter === 1) && t < 3) { if (m.tell || m.hitter === 1) t += 1/120; sim.step(t < 0 ? 0 : WAYS[way](t, w)); if (m.tell) { r.told++; r.shown += m.cue < 8 ? 1 : 0 } }
    if (m.phase === 1 && m.hitter === 0) {
      r.hit++; const st = STROKES[m.last_stroke]; r.strokes[st] = (r.strokes[st] || 0) + 1; r.speed += m.last_speed*3.6
      r.timed += m.guard === -1 ? 1 : 0
      if (m.land_in) {
        const land = m.land_z
        let h = 0
        while (m.phase === 1 && m.hitter === 0) { const a = sim.shuttle.z, y = sim.shuttle.y; sim.step(0); if (a > 0 && sim.shuttle.z <= 0) h = y }
        if (h) { r.back++; r.height += h; r.depth -= land }
      }
    }
  }
  return r
}
const pc = (a, n) => Math.round(a/n*100)
for (const level of [0, 1, 2]) {
  const got = {}
  for (const [name, key] of [["J", J], ["K", K], ["L", L]]) for (const way of Object.keys(WAYS)) {
    if ((way === "none" || way === "once") && key !== J) continue
    const r = got[name + " " + way] = rally(way, key, level, 300)
    console.log(level, name, way.padEnd(6), "met", `${pc(r.hit, r.n)}%`.padStart(4), "returned", `${pc(r.back, r.n)}%`.padStart(4), "| over the net at", (r.height/r.back).toFixed(2), "m, lands", (r.depth/r.back).toFixed(2), "m, timed", `${pc(r.timed, r.n)}%,`, (r.speed/r.hit).toFixed(0), "km/h", JSON.stringify(r.strokes))
  }
  const back = k => got[k].back/got[k].n, high = k => got[k].height/got[k].back, pace = k => got[k].speed/got[k].hit
  // Running to the spot is what saves the point; tapping on the spot saves only what comes at the body.
  assert(back("J mash") > .8, "running in and tapping drop must defend")
  assert(back("J mash") > back("J still") + .3, "the feet must matter")
  assert(back("J still") > .1 && back("J still") < .5)
  assert.equal(got["J none"].hit, 0, "nothing defends itself")
  assert(back("J timed") >= back("J mash") - .03)
  assert(got["J timed"].timed > .7*got["J timed"].hit && got["J mash"].timed < .1*got["J mash"].hit, "timing is a skill, not luck")
  assert(back("J once") > .8 && got["J once"].timed < .1*got["J once"].hit, "a press let go early blocks, but is not timed")
  assert(got["J timed"].depth/got["J timed"].back < got["J mash"].depth/got["J mash"].back - .12, "a timed block must land tighter")
  for (const k of ["K", "L"]) assert(back(k + " mash") > back(k + " still") + .3)
  // The counter-drive is fast and flat, and riskier than the block.
  assert(got["J mash"].strokes.block === got["J mash"].hit && got["L timed"].strokes.drive > .9*got["L timed"].hit)
  assert(pace("L timed") > 2.5*pace("J timed") && high("L timed") < 2.1)
  assert(1 - got["L mash"].back/got["L mash"].hit > 1 - got["J mash"].back/got["J mash"].hit, "a counter-drive must miss more than a block")
}
// The place to run to shows from the first moment of the swing, wherever the player is.
const lost = rally("none", J, 1, 300, true)
assert(lost.told > 3000 && lost.shown === lost.told, `no spot in ${lost.told - lost.shown} of ${lost.told} moments`)
