// Checks the match camera over whole matches of an ordinary user: how often the shuttle leaves the picture, how small
// the near player gets, how the camera moves and whether it is back when a shot is to be timed.
// Usage: bun dev/viewcheck.ts [matches] [window width / height]
import assert from "node:assert/strict"
import * as THREE from "three"
import { m, p, play, sim } from "../../sim/match.mjs"
import { usual } from "../../sim/usual.mjs"
import { PHASE, STEP, STROKES } from "../src/sim"
import { Stage } from "../src/stage"
import { View } from "../src/view"

const count = Number(process.argv[2] ?? 6), aspect = Number(process.argv[3] ?? 1.6), DT = 2 * STEP
const CALM = ["smash", "kill", "drive", "drop", "chop", "net", "block", "serveShort"]
const v = new THREE.Vector3(), seen: Record<string, number[]> = {}, note = (k: string, x: number) => (seen[k] ??= []).push(x)
const at = (k: string, part: number) => seen[k].sort((a, b) => a - b)[Math.ceil(seen[k].length * part) - 1]
const tall = (c: THREE.Camera) => { const feet = v.set(p.x, 0, p.z).project(c).y; return v.set(p.x, 1.8, p.z).project(c).y - feet }
const HIGH = ["clear", "lift", "serveHigh"], high: Record<string, [number, number]> = {}
let shots = 0, lost = 0, frames = 0, out = 0
for (let g = 0; g < count; g++) {
  const camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 80), rest = new THREE.PerspectiveCamera(36, aspect, 0.1, 80), view = new View()
  const stage: Stage = Object.assign(Object.create(Stage.prototype), { camera, punch: 0, near: 0, shake: 0, clock: 0, fov: 36, eye: new THREE.Vector3(), at: new THREE.Vector3(), jolt: new THREE.Vector3() })
  let hits = 0, gone = false, timed = false, tick = 0, still = 0, serve = false, cut = true, before: number[] = []
  const home = () => 15.3 + p.z * 0.1 + stage.back, far = () => camera.position.z - home()
  play(87 + 47 * g, 1, usual(325 + 123 * g), ["wey", "axelson"], {
    reset() {}, point() {},
    observe() {
      const s = sim.shuttle, rally = m.phase === PHASE.RALLY
      if (rally && m.hits !== hits) {
        if (m.hitter === 0 && !m.served) note("met", far())
        hits = m.hits; shots++; gone = timed = false; still = far()
        if (HIGH.includes(STROKES[m.last_stroke])) (high[STROKES[m.last_stroke]] ??= [0, 0])[0]++
      }
      if (rally && m.hitter === 1 && m.cue < 0.2 && !timed) { timed = true; note("back", far()) }
      if (m.phase === PHASE.SERVE && !serve) cut = true   // as in Play, which sets up the next serve in the dark
      serve = m.phase === PHASE.SERVE
      if (tick++ % 2) return
      view.aim(DT, m, s, p, stage.back, cut); stage.frame(DT, view.eye, view.at, 36, cut ? 1e9 : 5); camera.updateMatrixWorld()
      if (cut) before = []
      cut = false
      if (rally) {
        frames++
        if (v.set(s.x, s.y, s.z).project(camera).y > 1) { out++; if (!gone) { lost++; const kind = high[STROKES[m.last_stroke]]; if (kind) kind[1]++ } gone = true }
        if (CALM.includes(STROKES[m.last_stroke])) { still = Math.min(still, far()); note("drawn", far() - still) }
        rest.position.set(p.x * 0.15, 9.6, home()); rest.lookAt(p.x * 0.12 + s.x * 0.03, 0, 0.5 + p.z * 0.12); rest.updateMatrixWorld()
        note("small", 1 - tall(camera) / tall(rest))
      }
      // How far it stands back, once, twice and three times over time.
      const d = [far()]; for (const b of before) d.push((d[d.length - 1] - b) / DT)
      if (before.length === 3) { note("speed", Math.abs(d[1])); note("push", Math.abs(d[2])); note("jerk", Math.abs(d[3])) }
      before = d.slice(0, 3)
    },
  })
}
const pc = (x: number) => (100 * x).toFixed(1) + "%", n = (k: string) => [0.5, 0.95, 1].map(q => at(k, q).toFixed(1)).join(" / ")
console.log(`${shots} shots: ${pc(lost / shots)} leave the picture, ${pc(out / frames)} of the time; the near player is at most ${pc(at("small", 1))} smaller`)
console.log(`median / 95% / most: speed ${n("speed")} m/s, acceleration ${n("push")} m/s2, jerk ${n("jerk")} m/s3, still away 0.2 s before my hit ${n("back")} m and at it ${n("met")} m, drawn back by a flat or short shot ${n("drawn")} m`)
assert(lost / shots < 0.1 && out / frames < 0.08, "the shuttle stays in the picture")
// Each kind by itself: among all shots a stroke that always leaves the picture does not show.
for (const k in high) { console.log(`${k}: ${high[k][1]} of ${high[k][0]} leave the picture`); assert(high[k][1] / high[k][0] < 0.08, `a ${k} stays in the picture`) }
assert(at("small", 1) < 0.25, "the near player stays large")
assert(at("push", 1) < 100, "no jerk")
assert(at("back", 0.95) < 3.2 && at("met", 0.95) < 1.3, "it is well on its way 0.2 s before a hit of the user, and back, or nearly, at the hit")
assert(at("drawn", 0.95) < 0.3, "smashes, drives, drops and net shots leave it alone")
console.log("all checks passed")
