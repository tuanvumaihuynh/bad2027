import { STROKES } from "../web/src/sim.ts"
import { sim, m, p, o, setP, setM, setS } from "./match.mjs"
// The computer smashes; a scripted user answers with keys only.
const SMASH = 5, J = 32, K = 16, L = 64
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
const steer = () => (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
// Each returns the keys for a moment `t` seconds after the swing gives it away.
export const WAYS = {
  timed: (t, w) => { let k = t > w.react && !m.lock ? steer() : 0; if (t > w.react && !w.done) { if (p.hold && m.hitter === 1 && m.cue <= w.err) w.done = true; else k |= w.key } return k },
  mash: (t, w) => (t > w.react ? steer() | (Math.floor((t + w.phase)*16) % 2 ? w.key : 0) : 0),
  still: (t, w) => (t > w.react && Math.floor((t + w.phase)*16) % 2 ? w.key : 0),
  none: () => 0,
}
export function rally(way, key, level, n) {
  const r = { n, hit: 0, back: 0, strokes: {}, height: 0, far: 0, speed: 0, won: 0 }
  for (let k = 0; k < n; k++) {
    seed = 1000 + 7919*k + 1; rnd(); rnd()
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, style: 0, target: 11, need: 1 })
    const x = (rnd()*2 - 1)*1.8, z = -3.6 - 1.8*rnd()
    setM({ phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, timer: 0 })
    setS({ x, y: 2.55, z, vx: 0, vy: 0, vz: 0 })
    setP(1, { x: x + .15, z: z - .38, y: 0, cx: x, cy: 2.55, cz: z, stroke: SMASH, lead: .24, t: 0, hit: 0, quality: .75 + .25*rnd(), charge: Math.min(1, .62 + .24*m.level), aim_x: (rnd()*2 - 1)*(.84 + .32*Math.min(.5, m.level)), aim_z: rnd()*1.4 - .7 })
    setP(0, { x: (rnd() - .5)*.8, z: 3.35 + (rnd() - .5)*.5 })
    const w = { react: .2 + .06*rnd(), phase: rnd(), err: (rnd() + rnd() - 1)*.05, key, done: false }
    let t = -1/120
    const base = m.hits
    while (m.phase === 1 && (m.hits === base || m.hitter === 1) && t < 3) { if (m.tell || m.hitter === 1) t += 1/120; sim.step(t < 0 ? 0 : WAYS[way](t, w)) }
    if (m.phase === 1 && m.hitter === 0) {
      r.hit++; const st = STROKES[m.last_stroke]; r.strokes[st] = (r.strokes[st] || 0) + 1; r.speed += m.last_speed*3.6
      if (m.land_in) {
        let top = 0, was = p, h = 0
        while (m.phase === 1 && m.hitter === 0) { const a = sim.shuttle.z, y = sim.shuttle.y; sim.step(0); if (a > 0 && sim.shuttle.z <= 0) h = y }
        if (h) { r.back++; r.height += h; }
      }
    }
  }
  return r
}
if (process.argv[2] === "look") for (const level of [0, 1, 2]) for (const [name, key] of [["J", J], ["K", K], ["L", L]]) for (const way of Object.keys(WAYS)) {
  if (way === "none" && key !== J) continue
  const r = rally(way, key, level, 300)
  console.log(level, name, way.padEnd(6), "met", (r.hit/r.n*100).toFixed(0).padStart(3) + "%", "returned", (r.back/r.n*100).toFixed(0).padStart(3) + "%", "over net at", (r.height/r.back).toFixed(2), "km/h", (r.speed/r.hit).toFixed(0), JSON.stringify(r.strokes))
}
