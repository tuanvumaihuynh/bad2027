// Checks what makes a hit felt: the row of clean hits, the hush before a match point and the
// view that closes in. Usage: bun dev/feelcheck.ts
import assert from "node:assert/strict"
import * as THREE from "three"
import { Sound } from "../src/audio"
import { Run } from "../src/run"
import { PHASE, STROKES } from "../src/sim"
import { Stage } from "../src/stage"

// ---- The row of clean hits ----
const hit = (hits: number, hitter: number, more = {}) => [{ phase: PHASE.RALLY, hits, hitter, served: 0, clean: 0.05, guard: 0, whiffs: 0, last_stroke: 0, last_speed: 0, ...more }, { grade: 0, err: 0 }] as unknown as Parameters<Run["strike"]>
const played = () => { const r = new Run(); r.settle(...hit(1, 0, { served: 1 })); for (const n of [2, 3, 4, 5]) r.settle(...hit(n, (n + 1) % 2)); return r }
assert.equal(played().upTo(5), 2, "a serve and the rival's hits do not count")
{
  const r = played(); r.settle(...hit(6, 1)); r.settle(...hit(6, 1, { whiffs: 1 })); r.settle(...hit(7, 0, { whiffs: 1 }))
  assert.equal(r.upTo(7), 1, "a miss ends the row")
}
{
  const r = played(); r.strike(...hit(6, 1)); r.strike(...hit(7, 0, { clean: -1 }))
  assert.equal(r.upTo(7), 0); r.settle(...hit(6, 1)); r.settle(...hit(7, 0)); r.strike(...hit(7, 0, { clean: -1 }))
  assert.equal(r.upTo(7), 3, "what is certain replaces the guess, and stays")
}
{
  const r = played(), smash = { last_stroke: STROKES.indexOf("smash"), last_speed: 60 }
  r.strike(...hit(6, 1, smash)); r.strike(...hit(7, 0)); assert.equal(r.answers(7), 60)
  r.settle(...hit(6, 1)); assert.equal(r.answers(7), 0, "a smash that never was is not answered")
  r.settle(...hit(7, 0, smash)); r.settle(...hit(8, 1, { served: 1 })); assert.equal(r.answers(8), 0, "a serve answers nothing")
}

// ---- The hall: a gain that keeps its timetable, as Web Audio does ----
let now = 0
class Gain {
  events: { at: number, to: number, fall: number }[] = []   // `fall` 0 is a ramp that ends at `at`
  setValueAtTime(to: number, at: number) { this.events.push({ at, to, fall: 0 }) }
  linearRampToValueAtTime(to: number, at: number) { this.events.push({ at, to, fall: 0 }) }
  setTargetAtTime(to: number, at: number, fall: number) { this.events.push({ at, to, fall }) }
  cancelScheduledValues(at: number) { this.events = this.events.filter(e => e.at < at) }
  get value() { return this.at(now) }
  at(t: number) {
    let v = 0.05
    this.events.forEach((e, i) => {
      const before = this.events[i - 1]?.at ?? 0
      if (!e.fall) { v = t >= e.at ? e.to : t > before ? v + (e.to - v) * (t - before) / (e.at - before) : v; return }
      if (t > e.at) v = e.to + (v - e.to) * Math.exp(-(Math.min(t, this.events[i + 1]?.at ?? t) - e.at) / e.fall)
    })
    return v
  }
}
for (const power of [0.4, 1]) {
  now = 0
  const sound = new Sound() as any, gain = new Gain()
  sound.c = { get currentTime() { return now } }; sound.crowd = { gain }; sound.burst = () => {}
  sound.cheer(power)
  for (; now < 2.1; now += 1 / 60) sound.mood(0.25)
  assert(gain.at(1) > 0.1, "the applause is heard first")
  for (; now < 3.6; now += 1 / 60) sound.mood(0.25)
  assert(gain.value < 0.03, `after applause of ${power} the hall is quiet before the serve, not ${gain.value.toFixed(3)}`)
}

// ---- The near baseline stays in the picture ----
for (const [punch, near] of [[1.6, 0], [0, 2], [1.6, 2]]) {
  const low = (punch: number, near: number) => {
    const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 80), stage = Object.assign(Object.create(Stage.prototype), { camera, punch, near, shake: 0, clock: 0, fov: 38, eye: new THREE.Vector3(), at: new THREE.Vector3(), jolt: new THREE.Vector3() })
    stage.frame(1e-4, new THREE.Vector3(0, 5.1, 13.2), new THREE.Vector3(0, 0.55, 0.4), 38, 1e9, near); camera.updateMatrixWorld()
    return new THREE.Vector3(0, 0, 6.7).project(camera).y
  }
  assert(low(0, 0) > -1 && low(punch, near) >= low(0, 0), `closing in crops nothing at the bottom: ${low(punch, near)}`)
}
console.log("all checks passed")
