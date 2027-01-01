// Checks what makes a hit felt: the row of clean hits, the applause that is over before the serve and the
// view that closes in, the shuttle that turns over, the pace of a replay and how far a block reaches. Usage: bun dev/feelcheck.ts
import assert from "node:assert/strict"
import * as THREE from "three"
import { Sound } from "../src/audio"
import { Marks } from "../src/marks"
import { Run } from "../src/run"
import { Shuttle } from "../src/shuttle"
import { PHASE, Sim, STEP, STROKES } from "../src/sim"
import { Stage } from "../src/stage"
import { Tape } from "../src/tape"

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
    let v = 0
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
  now = 1; assert(gain.at(1) > 0.05, "the applause is heard")
  now = 3.6
  assert(gain.at(now) < 0.03, `after applause of ${power} the hall is quiet before the serve, not ${gain.at(now).toFixed(3)}`)
}

// ---- The near baseline stays in the picture ----
for (const [punch, near] of [[1.6, 0], [0, 2], [1.6, 2]]) {
  const low = (punch: number, near: number) => {
    const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 80), stage = Object.assign(Object.create(Stage.prototype), { camera, punch, near, shake: 0, clock: 0, fov: 36, eye: new THREE.Vector3(), at: new THREE.Vector3(), jolt: new THREE.Vector3() })
    stage.frame(1e-4, new THREE.Vector3(0, 9.6, 15.6), new THREE.Vector3(0, 0, 0.9), 36, 1e9, near); camera.updateMatrixWorld()
    return new THREE.Vector3(0, 0, 6.7).project(camera).y
  }
  assert(low(0, 0) > -1 && low(punch, near) >= low(0, 0), `closing in crops nothing at the bottom: ${low(punch, near)}`)
}

// ---- In a replay the shuttle turns over once for every hit ----
const sim = await Sim.from(await Bun.file(new URL("../public/sim.wasm", import.meta.url)).arrayBuffer()), cam = new THREE.PerspectiveCamera(), v = new THREE.Vector3(), m = sim.m
const draw = (s: Shuttle) => {
  const by = sim.players[m.hitter], b = sim.shuttle
  s.update(STEP, b, 0, m.phase === PHASE.RALLY, m.phase === PHASE.SERVE, cam, false, { n: m.hits, since: by.stroke > 0 && by.hit > 0.5 ? by.t - by.lead : Infinity, speed: m.last_speed })
  return s.cork.angleTo(v.set(b.vx, b.vy, b.vz))
}
sim.init({ seed: 7, level: 1, style: 0, target: 11, need: 1 })
const shuttle = new Shuttle(new THREE.Group())
let since = 1, hits = 0, turned = 0, serves = 0
for (let i = 0; i < 120 * 150; i++) {
  const nets = m.nets
  sim.auto()
  if (nets !== m.nets) since = -9   // the tape turns a shuttle in its own way
  if (m.hits !== hits) { hits = m.hits; since = 0 } else since += STEP
  if (m.phase === PHASE.SERVE && m.timer < STEP * 1.5) shuttle.reset(sim.shuttle, true)   // as at the end of a replay
  const off = draw(shuttle)
  if (m.phase !== PHASE.RALLY || since < 0) continue
  if (since === 0 && off > 1.2) turned++
  if (since === 0 && m.served > 0.5) { serves++; assert(off > 1.2, `serve ${serves} turns over too, after a replay as well`) }
  // Over eight other matches the most is 0.86.
  if (since > 0.12) assert(off < 0.9, `the cork leads after the turn, not ${off.toFixed(2)} rad off, ${since.toFixed(2)} s after the hit`)
  if (since > 0.4) assert(off < 0.25, `and is steady by then, not ${off.toFixed(2)} rad off`)
}
assert(serves > 3 && turned > 30, `the racket sends it off feathers first: ${turned} of ${hits} hits`)

// ---- A replay shows the whole point from just before the serve, as it was played until its last two hits, which are slow ----
{
  const tape = new Tape(sim), steps = () => tape.latest!.steps
  let phase = -1, points = 0, longest = 0
  sim.init({ seed: 3, level: 1, style: 0, target: 21, need: 1 }); tape.clear()
  for (let i = 0; i < 120 * 400 && points < 12; i++) {
    sim.auto(); tape.record()
    if (m.phase === phase) continue
    if (m.phase === PHASE.SERVE) tape.begin()
    if (m.phase === PHASE.RALLY) tape.served()
    phase = m.phase
    if (phase !== PHASE.DEAD) continue
    for (let k = 0; k < 100; k++) { sim.auto(); tape.record() }
    const shots = m.rally; points++; tape.cut(true, "")
    tape.play(tape.latest!)
    assert(m.phase === PHASE.SERVE, "a replay begins before the serve"); const wait = steps().findIndex(s => { sim.restore(s); return m.phase === PHASE.RALLY }); assert(wait > 20 && wait <= 100, `and not long before it: ${wait} steps`); tape.show(0)
    const hits = steps().flatMap((s, k) => { const n = m.hits; sim.restore(s); return k && m.hits > n ? [k] : [] }); tape.show(0)
    assert.equal(hits.length, shots, "every hit is on it")
    let real = 0, seenHits = m.hits, hit = 0, before = sim.raw().slice(0, 3)
    while (tape.step(1 / 60) >= 0) {
      real += 1 / 60
      if (m.hits !== seenHits) {
        seenHits = m.hits; hit++
        // Two smashes may follow so closely that the one before the last two is caught in their slowness.
        if (hit > shots - 2) { assert(tape.rate < 0.15, "the last two hits are shown at the slowest"); assert(v.fromArray(sim.raw()).distanceTo(new THREE.Vector3(...before)) < 0.25, "the shuttle does not jump at a hit") }
        else if (hit < hits.length - 2 && hits[shots - 2] - hits[hit - 1] > 70) assert.equal(tape.rate, 1, "the others as they were")
      }
      before = sim.raw().slice(0, 3)
    }
    const played = steps().length * STEP; longest = Math.max(longest, played)
    assert(real > played && real < played * 1.5 + 4.5, `a point of ${played.toFixed(1)} s is shown in ${real.toFixed(1)}`)
    tape.stop()
  }
  assert(points === 12 && longest > 8, `long points are among them: ${longest.toFixed(1)} s`)
}
// ---- The marks of a serve: both until a key is pressed, then the one it hits, and none for the rival's serve ----
;(globalThis as any).document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) }   // the letters are drawn on a canvas
{
  const marks = new Marks(new THREE.Group()), { serves } = marks as unknown as { serves: { stroke: string, dot: Marks["spot"], key: THREE.Object3D }[] }
  const seen = () => { marks.update(STEP, m, sim.players[0], m.phase === PHASE.RALLY); marks.serve(sim, true); return serves.filter(s => s.dot.visible).map(s => s.stroke) }
  for (const [key, stroke] of [[32, "serveShort"], [16, "serveHigh"]] as const) {
    sim.init({ seed: 3, level: 1, style: 0, target: 21, need: 1 })
    assert.deepEqual(seen(), [], "none before one may serve")
    while (m.timer < 0.6) sim.step(0)
    assert.deepEqual(seen(), ["serveShort", "serveHigh"])
    marks.serve(sim, false); assert(serves.every(s => !s.dot.visible && !s.key.visible), "a menu covers them")
    let at = new THREE.Vector3(), swung = 0
    while (m.phase === PHASE.SERVE) { sim.step(swung++ ? 2 : key); if (m.phase === PHASE.SERVE) { assert.deepEqual(seen(), [stroke]); at = serves.find(s => s.stroke === stroke)!.dot.position.clone() } }
    assert(Math.abs(m.land_x - at.x) < 0.35 && Math.abs(m.land_z - at.z) < 0.35, `it lands on its mark: ${m.land_x}, ${m.land_z} for ${at.x}, ${at.z}`)
    assert.deepEqual(seen(), [], "none once it is hit")
  }
  sim.init({ seed: 3, level: 1, style: 0, target: 21, need: 1 }); sim.two()
  for (let i = 0; i < 160; i++) sim.versus(0, 0)
  const mine = m.server === 0; assert.equal(seen().length, mine ? 2 : 0); sim.turn(); assert.equal(seen().length, mine ? 0 : 2, "online only the one who serves sees them")
}

// ---- Under attack the ring turns green exactly where a block works ----
{
  const me = sim.players[0], marks = new Marks(new THREE.Group()), tried = [0, 0], green = (o: Marks["spot"]) => o.material.color.getHex() === 0x5dff9b
  let stop = 0, right = 0
  for (let seed = 1; seed <= 24; seed++) {
    sim.init({ seed, level: 2, style: 0, target: 21, need: 1 })
    for (let i = 0, hits = 0; i < 120 * 180 && m.phase !== PHASE.OVER; i++) {
      const hard = m.tell > 0.5 || m.hitter === 1 && (["smash", "kill"].includes(STROKES[m.last_stroke]) || m.counter > 0.5), dx = m.spot_x - me.x, dz = m.spot_z - me.z, gap = Math.hypot(dx, dz)
      if (m.hits !== hits) { hits = m.hits; stop = hits * 0.37 % 1.2 }   // it stops short, now more and now less
      const run = gap > (hard ? stop : 0.1) ? Number(dx < -0.1) + 2 * Number(dx > 0.1) + 4 * Number(dz < -0.1) + 8 * Number(dz > 0.1) : 0
      const keys = m.phase === PHASE.SERVE ? m.server === 0 && m.timer > 0.6 && i % 20 < 10 ? 16 : 0 : m.cue > 8 ? 0 : run + (hard ? 32 : m.cue > 0.01 && m.cue < 0.4 ? 16 : 0)
      marks.update(STEP, m, me, true)
      const there = green(marks.spot), raised = hard && m.guard > 0 && (me.stroke === 0 || me.hit === 1), missed = m.whiffs
      if (hard && marks.spot.visible) assert(there || !green(marks.closing), "the closing ring is not green where no block works")
      sim.step(keys)
      const blocks = me.stroke > 0 && me.hit === 0 && m.clean === 0
      if (raised && (blocks || m.whiffs > missed)) { tried[Number(blocks)]++; right += Number(blocks === there) }
    }
  }
  const all = tried[0] + tried[1]
  assert(Math.min(...tried) > 15 && right / all > 0.97, `green says whether a block works: right ${right} times of ${all}, ${tried[0]} of them misses`)
}
console.log("all checks passed")
