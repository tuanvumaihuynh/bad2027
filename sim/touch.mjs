import { sim, m, p, setP, setM, setS } from "./match.mjs"
import { KEYS } from "../web/src/input.ts"
import { STROKES } from "../web/src/sim.ts"
// Drops and net shots with a given timing error, from the ring or beside it.
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
export const FEEDS = {
  net: () => ({ last: 7, x: 0, z: 2.6, s: { x: (rnd() - .5)*2.4, y: 1.5, z: -.9, vx: 0, vy: 2.2 + .5*rnd(), vz: 2.6 + .6*rnd() } }),
  drop: () => ({ last: 4, x: 0, z: 3.2, s: { x: (rnd() - .5)*3, y: 2.4, z: -5, vx: 0, vy: 1.2, vz: 15 + rnd() } }),
  deep: () => ({ last: 3, x: 0, z: 3.6, s: { x: (rnd() - .5)*3, y: 2.4, z: -5, vx: 0, vy: 14, vz: 21 + 2*rnd() } }),
}
export function touch(feed, err, n = 300, react = .25, code = "KeyJ") {
  const r = { n, miss: 0, net: 0, out: 0, good: 0, over: 0, depth: 0, cues: 0, strokes: {} }
  for (let k = 0; k < n; k++) {
    seed = 77 + 7919*k; rnd(); const f = FEEDS[feed]()
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level: 1, style: 0, target: 11, need: 1 })
    setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: f.last, timer: 0 }); setS(f.s)
    setP(0, { x: f.x, z: f.z, think: 0 }); setP(1, { x: 0, z: -4 })
    let done = false, t = 0
    while (m.phase === 1 && m.hitter === 1) {
      t += 1/120; let key = 0
      if (t > react && m.cue < 8 && !m.lock) key |= (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
      if (t > react && !done) { if (p.hold && m.cue <= err) done = true; else if (m.cue < .5 + err) key |= KEYS[code] }
      sim.step(key)
    }
    if (m.hitter === 1) { r.miss++; continue }
    const st = STROKES[m.last_stroke]; r.strokes[st] = (r.strokes[st] || 0) + 1
    let h = 0
    while (m.phase === 1 && !h) { const z = sim.shuttle.z; sim.step(0); if (z > 0 && sim.shuttle.z <= 0) h = sim.shuttle.y }
    if (m.land_in) { r.good++; r.over += h; r.depth -= m.land_z } else if (m.land_z > -.3) r.net++; else r.out++
  }
  return r
}
if (process.argv[2] === "look") for (const feed of Object.keys(FEEDS)) for (const err of [.16, .12, .08, .04, 0, -.04, -.08, -.12]) {
  const r = touch(feed, err), pc = v => (v/r.n*100).toFixed(0).padStart(3) + "%"
  console.log(feed.padEnd(5), "early by", err.toFixed(2).padStart(5), "in", pc(r.good), "net", pc(r.net), "out", pc(r.out), "missed", pc(r.miss), "| over net", (r.over/r.good).toFixed(2), "lands", (r.depth/r.good).toFixed(2), JSON.stringify(r.strokes))
}
