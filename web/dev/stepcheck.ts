// Fails when the feet cannot keep up with the body, when shoes sound at rest or twice for one
// landing, or when the split step and the lean are missing. Usage: bun dev/stepcheck.ts [seed]
import assert from "node:assert/strict"
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, sceneFor, type Scene } from "../src/athlete"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "../src/roster"
import { PHASE, Sim, STEP, type PlayerState } from "../src/sim"
import { squeak } from "../src/squeak"
;(globalThis as any).self = globalThis
let dice = Number(process.argv[2] ?? 1); Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
const buf = async (p: string) => (await Bun.file(new URL(p, import.meta.url)).arrayBuffer())
const model = (await new GLTFLoader().parseAsync(await buf("../public/models/athlete.glb"), "")).scene, DT = 1 / 60
const body = (id: PlayerId = "yuki", facing: 0 | 1 = 0) => new Athlete(clone(model), id, facing), up = new THREE.Vector3()
const scene = (opponentContact = 1): Scene => ({ phase: PHASE.RALLY, serving: false, incoming: true, highFor: 0, opponentContact, shuttle: new THREE.Vector3(0, 2, -4), won: 0, reach: 0, reachIn: 9, back: 0 })
const still = () => ({ x: 0, y: 0, z: 3, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: 0.3, cx: 0.4, cy: 1, cz: 2.5, backhand: 0, quality: 1, hit: 0 }) as PlayerState
// How far the chest leans along x and z of the hall, in degrees, positive towards +x and +z.
const lean = (a: Athlete) => { up.set(0, 1, 0).applyQuaternion(a.g("spine003").q.clone().multiply(a.g("spine003").rest.clone().invert())); up.x *= Math.sign(a.root.scale.x); up.applyQuaternion(a.root.quaternion); return [up.x, up.z].map(v => Math.asin(v) * 180 / Math.PI) }
const settle = (a: Athlete, p: PlayerState, sc = scene()) => { a.place(p.x, p.z); for (let i = 0; i < 90; i++) a.update(DT, p, sc) }

// ---- Running, tired, fresh and against a smash: near and far, right and left hand, and with the back to the net ----
const squeaked = new Map<PlayerId, number>(), RUNNERS: [PlayerId, 0 | 1, number][] = [["yuki", 0, 0], ["dang", 1, 0], ["yuki", 1, 1]]
for (const [id, facing, back] of RUNNERS) for (const [v, push] of [[3.4, 14], [4.3, 26], [5.2, 40]]) for (const [dx, dz] of [[1, 0], [0, -1], [0, 1], [0.7, -0.7]]) {
  const a = body(id, facing), p = still(), sc = { ...scene(), back, highFor: back }, was = a.feet.map(f => f.pos.clone()), way = `${id}, side ${facing}, turned ${back}, ${v} m/s, ${dx} ${dz}`
  settle(a, p, sc); assert.equal(a.falls.length, 0, "a player who stands is not heard")
  const rest = lean(a), most = [0, 0]
  let steps = 0, starts = 0, behind = 0, aside = 0
  for (let i = 0; i < 90; i++) {
    const to = i < 54 ? v : 0, on = Math.hypot(p.vx, p.vz), next = on + Math.max(-push * DT, Math.min(push * DT, to - on))
    p.vx = dx * next; p.vz = dz * next; p.x += p.vx * DT; p.z += p.vz * DT
    const planted = a.feet.map(f => f.t < 0); a.feet.forEach((f, k) => was[k].copy(f.pos))
    a.update(DT, p, sc)
    a.feet.forEach((f, k) => {
      if (planted[k] && f.t < 0) assert(f.pos.distanceTo(was[k]) < 1e-6, `${way}: a planted foot stays`)
      behind = Math.max(behind, Math.hypot(f.pos.x - p.x, f.pos.z - p.z))
    })
    steps += a.falls.filter(f => f.force > 0).length
    if (i > 24 && i < 54) assert(a.falls.every(f => f.grip === 0), `${way}: an even run does not squeak`); else if (i <= 24) starts += a.falls.filter(f => f.grip > 0).length; else squeaked.set(id, (squeaked.get(id) ?? 0) + a.falls.filter(f => f.force > 0 && f.grip > 0.2).length)
    const l = lean(a), along = (l[0] - rest[0]) * dx + (l[1] - rest[1]) * dz
    aside = Math.max(aside, Math.abs((l[1] - rest[1]) * dx - (l[0] - rest[0]) * dz))
    if (i < 20) most[0] = Math.max(most[0], along); else if (i > 54) most[1] = Math.min(most[1], along)
  }
  assert(behind < 0.95, `${way}: no foot is left behind, ${behind.toFixed(2)} m`)
  assert(steps >= 6 && steps <= 18, `${way}: ${steps} steps heard`)
  assert(starts <= 1 && (starts === 1 || push < 26), `${way}: a hard start may squeak once, not ${starts} times`)
  assert(aside < (dx && dz ? 6 : 4), `${way}: and not to the side, ${aside.toFixed(1)} degrees`)
  assert(most[0] > 5 && most[1] < -4, `${way}: leans into the start and against the stop, ${most.map(x => x.toFixed(1))} degrees`)
}
for (const [id, n] of squeaked) assert(n >= 4, `${id}: stopping squeaks, ${n} times`)

// ---- A turn at an even pace squeaks too ----
{
  const a = body(), p = still(); settle(a, p)
  let grips = 0
  for (let i = 0; i < 90; i++) { p.vx = 4 * Math.cos(i * DT * 5); p.vz = 4 * Math.sin(i * DT * 5); p.x += p.vx * DT; p.z += p.vz * DT; a.update(DT, p, scene()); if (i > 20) grips += a.falls.filter(f => f.force > 0 && f.grip > 0.2).length }
  assert(grips >= 3, `turning squeaks, ${grips} times`)
}

// ---- The split step: off the floor just before the hit, back just after it ----
{
  const a = body(), p = still(), hips = () => a.g("hips").p.y
  settle(a, p)
  const from = hips()
  let top = 0, high = 0, low = 0, landed: number[] = [], slips = 0
  for (let t = -0.3; t < 0.4; t += DT) {
    a.update(DT, p, scene(t)); top = Math.max(top, hips() - from); high = Math.max(high, Math.min(...a.feet.map(f => f.pos.y))); low = Math.min(low, hips() - from)
    landed.push(...a.falls.map(() => t)); slips += a.falls.filter(f => f.grip > 0).length
  }
  assert(top > 0.02 && top < 0.07 && high > 0.03, `a light hop: hips ${top.toFixed(3)} m, feet ${high.toFixed(3)} m`)
  console.log(`split step: hips up ${(top * 100).toFixed(1)} cm, feet ${(high * 100).toFixed(1)} cm, then down ${(-low * 100).toFixed(1)} cm`)
  assert(low < -0.04, `then the body drops, ${low.toFixed(3)} m`)
  assert(landed.length >= 2 && landed[0] > 0.02 && landed[0] < 0.13, `both feet land just after the hit: ${landed.map(t => t.toFixed(2))}`)
  assert.equal(slips, 1, "one shoe may slip a little as it lands")
}

// ---- Slow motion leans like the match itself ----
for (const [slow, fps] of [[0.12, 60], [0.12, 120], [0.12, 240]]) {
  const run = (dt: number) => {
    const a = body(), p = still(); settle(a, p); const rest = lean(a)[0]
    let done = 0
    for (let t = 0; t < 0.2; t += dt) { while (done * STEP <= t) { p.vx += 20 * STEP; p.x += p.vx * STEP; done++ } a.update(dt, p, scene()) }
    return lean(a)[0] - rest
  }
  const real = run(STEP), shown = run(slow / fps)
  assert(Math.abs(real - shown) < 1.5, `at ${fps} frames a second a replay leans ${shown.toFixed(1)} degrees, the match ${real.toFixed(1)}`)
}

// ---- A landing that a late key takes back for a moment ----
{
  const a = body(), p = still()
  settle(a, p)
  let heard = 0, grip = 0
  for (const y of [0.3, 0.2, 0.05, 0, 0, 0.06, 0.03, 0, 0, 0, 0]) { p.y = y; a.update(DT, p, scene()); heard += a.falls.filter(f => f.force === 1).length; grip = Math.max(grip, ...a.falls.map(f => f.grip)) }
  assert.equal(heard, 1, "one landing is heard once"); assert(grip > 0.5, "and mostly squeaks")
  p.y = 0.3; a.update(DT, p, scene()); p.y = 0; a.place(p.x, p.z); a.update(DT, p, scene())
  assert.equal(a.falls.length, 0, "a replay that cuts away from a jump lands nobody")
}

// ---- A match: how much is heard ----
{
  const sim = await Sim.from(await buf("../public/sim.wasm")), a = [new Athlete(clone(model), "wey", 0), new Athlete(clone(model), "yin", 1)]
  sim.init({ seed: 9, level: 1, style: 0, target: 21, need: 9 }); sim.player(0, PLAYERS.wey); sim.player(1, PLAYERS.yin); a.forEach((b, i) => b.place(sim.players[i].x, sim.players[i].z))
  let steps = 0, grips = 0, pushes = 0, lunges = 0, rally = 0, deep = 0
  for (let i = 0; i < 60 * 60; i++) {
    sim.auto(); sim.auto(); if (sim.m.phase === PHASE.RALLY) rally += STEP * 2
    a.forEach((b, n) => { b.update(DT, sim.players[n], sceneFor(sim, n as 0 | 1)); steps += b.falls.filter(f => f.force > 0).length; grips += b.falls.filter(f => f.force > 0 && f.grip > 0.2).length; pushes += b.falls.filter(f => !f.force).length
      // Only the last step of a lunge, or a landing, comes down this hard.
      for (const f of b.falls) if (f.force > 0.45) { lunges++; assert(f.grip >= 0.3, `a lunge ends on a foot that holds, not ${f.grip.toFixed(2)}`) }
      for (const toe of ["toeL", "toeR"]) deep = Math.min(deep, b.root.position.y + b.g(toe).p.y * b.root.scale.y) })
  }
  console.log(`a minute of play, ${rally.toFixed(0)} s of it rallies: ${steps} steps, ${grips} of them braking or turning, ${lunges} lunges and landings, and ${pushes} hard push-offs`)
  assert(deep > -0.006, `shoes stay on the floor in the deepest lunges, not ${(-deep * 100).toFixed(1)} cm in it`)
  assert(grips > 5 && grips < steps * 0.6, "shoes grip now and then, not in most steps"); assert(lunges > 5 && pushes > 5)
}

// ---- The squeak: a pitch with overtones and a rough edge, in and out without a click ----
for (const hz of [1800, 2500, 3500]) {
  const rate = 48000, d = squeak(rate, hz, 0.1, 0), from = rate * 0.03 | 0, n = rate * 0.04 | 0
  // The share of the sound within 100 Hz of `f`.
  const near = (f: number) => { let sum = 0; for (let g = f - 100; g <= f + 100; g += 25) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * g * i / rate; re += d[from + i] * Math.cos(a); im += d[from + i] * Math.sin(a) } sum += (re * re + im * im) * 2 / n } return sum / d.subarray(from, from + n).reduce((s, v) => s + v * v, 0) }
  const [tone, over] = [near(hz), near(hz * 2)]
  assert(Math.max(...d.map(Math.abs)) <= 1 && Math.abs(d[0]) < 0.05 && Math.abs(d.at(-1)!) < 0.05, `${hz} Hz: no click`)
  assert(tone > 0.3 && tone < 0.9 && over > 0.08, `${hz} Hz: a pitch, not hiss, and no bare whistle: ${tone.toFixed(2)} on it, ${over.toFixed(2)} an octave up`)
}
// ---- The cut to a serve: from any end of a rally both stand there at once, as they go on standing ----
{
  const sim = await Sim.from(await buf("../public/sim.wasm")), JOINTS = ["hips", "spine003", "head", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "handL", "thighL", "shinL", "footL", "thighR", "shinR", "footR"]
  let cuts = 0, most = 0, where = "", cost = 0
  for (const [n, id] of PLAYER_IDS.entries()) {
    const pair = [id, PLAYER_IDS[(n + 1) % PLAYER_IDS.length]], a = pair.map((id, i) => body(id, i as 0 | 1)), first: THREE.Quaternion[][] = [], feet: THREE.Vector3[][] = []
    sim.init({ seed: 9 + n, level: 1, style: 0, target: 21, need: 9 }); pair.forEach((id, i) => sim.player(i, PLAYERS[id])); a.forEach((b, i) => b.place(sim.players[i].x, sim.players[i].z))
    for (let i = 0, was = -1; i < 60 * 180; i++) {
      sim.auto(); sim.auto()
      const { phase, timer } = sim.m, cut = phase === PHASE.SERVE && was === PHASE.DEAD; was = phase
      if (cut) cuts++
      if (phase === PHASE.RALLY) continue   // the poses of the end of a point are odd enough
      a.forEach((b, k) => {
        const p = sim.players[k], sc = sceneFor(sim, k as 0 | 1), from = performance.now()
        if (cut) { b.arrive(p, sc); cost = Math.max(cost, performance.now() - from) }
        b.update(DT, p, sc)
        if (cut) { first[k] = JOINTS.map(j => b.g(j).q.clone()); feet[k] = b.feet.map(f => f.pos.clone()) }
        if (phase !== PHASE.SERVE || !first[k] || timer > 0.8) return
        assert(!b.falls.length && b.feet.every((f, i) => f.t < 0 && f.pos.distanceTo(feet[k][i]) < 1e-6), `${pair[k]}: nobody steps after the cut`)
        JOINTS.forEach((j, i) => { const by = first[k][i].angleTo(b.g(j).q) * 180 / Math.PI; if (by > most) { most = by; where = `${pair[k]} ${j} ${timer.toFixed(2)} s after it` } })
      })
    }
  }
  console.log(`${cuts} cuts: a joint moves ${most.toFixed(0)} degrees at most, ${where}; settling one player takes ${cost.toFixed(1)} ms at most`)
  assert(cuts > 60 && most < 20, "nothing swings across after the cut")
}
// ---- The cut to a serve: from any end of a rally both stand there at once, as they go on standing ----
{
  const sim = await Sim.from(await buf("../public/sim.wasm")), JOINTS = ["hips", "spine003", "head", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "handL", "thighL", "shinL", "footL", "thighR", "shinR", "footR"]
  let cuts = 0, most = 0, where = "", cost = 0
  for (const [n, id] of PLAYER_IDS.entries()) {
    const pair = [id, PLAYER_IDS[(n + 1) % PLAYER_IDS.length]], a = pair.map((id, i) => body(id, i as 0 | 1)), first: THREE.Quaternion[][] = [], feet: THREE.Vector3[][] = []
    sim.init({ seed: 9 + n, level: 1, style: 0, target: 21, need: 9 }); pair.forEach((id, i) => sim.player(i, PLAYERS[id])); a.forEach((b, i) => b.place(sim.players[i].x, sim.players[i].z))
    for (let i = 0, was = -1; i < 60 * 180; i++) {
      sim.auto(); sim.auto()
      const { phase, timer } = sim.m, cut = phase === PHASE.SERVE && was === PHASE.DEAD; was = phase
      if (cut) cuts++
      if (phase === PHASE.RALLY) continue   // the poses of the end of a point are odd enough
      a.forEach((b, k) => {
        const p = sim.players[k], sc = sceneFor(sim, k as 0 | 1), from = performance.now()
        if (cut) { b.arrive(p, sc); cost = Math.max(cost, performance.now() - from) }
        b.update(DT, p, sc)
        if (cut) { first[k] = JOINTS.map(j => b.g(j).q.clone()); feet[k] = b.feet.map(f => f.pos.clone()) }
        if (phase !== PHASE.SERVE || !first[k] || timer > 0.8) return
        assert(!b.falls.length && b.feet.every((f, i) => f.t < 0 && f.pos.distanceTo(feet[k][i]) < 1e-6), `${pair[k]}: nobody steps after the cut`)
        JOINTS.forEach((j, i) => { const by = first[k][i].angleTo(b.g(j).q) * 180 / Math.PI; if (by > most) { most = by; where = `${pair[k]} ${j} ${timer.toFixed(2)} s after it` } })
      })
    }
  }
  console.log(`${cuts} cuts: a joint moves ${most.toFixed(0)} degrees at most, ${where}; settling one player takes ${cost.toFixed(1)} ms at most`)
  assert(cuts > 60 && most < 20, "nothing swings across after the cut")
}
console.log("all checks passed")
