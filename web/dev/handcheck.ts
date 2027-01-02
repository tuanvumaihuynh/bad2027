// Fails when a part of a player goes through the strings or the shaft of their own racket while they stand, wait, cheer, taunt
// or walk on, and when a taunt slides a planted foot, snaps a joint or goes on after the press,
// or a server who dances lets the shuttle jump or has it elsewhere at the serve,
// or a replay that cuts into a dance shows another one than was danced. In a stroke, for the second after it and for the first second of a screen the racket is too quick to see it.
// Usage: bun dev/handcheck.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { BITS } from "../src/actions"
import { Athlete, sceneFor, type Foot } from "../src/athlete"
import { PHASE, Sim, STEP } from "../src/sim"
import { Tape } from "../src/tape"
import { TAUNT } from "../src/taunt"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "../src/roster"
import { makeRacket } from "../src/racket"
import { Showcase } from "../src/showcase"
import { LONG, walker } from "../src/walkon"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
const who = (process.argv.length > 2 ? process.argv.slice(2) : PLAYER_IDS) as PlayerId[], DT = 1 / 60, EVERY = 6
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
const wasm = await Bun.file(new URL("../public/sim.wasm", import.meta.url)).arrayBuffer()
const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), frame() {}, arena: { tread() {} } }
const V = THREE.Vector3, a3 = new V(), hit = new V(), ray = new THREE.Ray(), M = new THREE.Matrix4()
// The bed of strings in the racket's own frame, a little inside the rim, and the shaft from the cone to the throat.
const at = makeRacket("ninety"), box = new THREE.Box3().setFromObject(at.getObjectByName("strings") ?? at), MID = box.getCenter(new V()), HALF = box.getSize(new V()).multiplyScalar(0.47)

/** The triangles of the skin with the part each belongs to, without the hand on the handle. */
function skin(a: Athlete) {
  let body!: THREE.SkinnedMesh; a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh })
  const A = body.geometry.attributes, at = Array.from({ length: A.position.count }, () => new V())
  const part = at.map((_, i) => { let k = 0; for (let j = 1; j < 4; j++) if (A.skinWeight.getComponent(i, j) > A.skinWeight.getComponent(i, k)) k = j; return body.skeleton.bones[A.skinIndex.getComponent(i, k)].name.replace("DEF-", "") })
  const index = body.geometry.index!, tris: [number, number, number][] = []
  for (let i = 0; i < index.count; i += 3) { const t = [0, 1, 2].map(n => index.getX(i + n)) as [number, number, number]; if (!t.some(n => /^(hand|thumb|f_|forearm).*R$/.test(part[n]))) tris.push(t) }
  return () => {
    a.root.updateMatrixWorld(true); body.skeleton.update(); M.copy(a.racket.matrixWorld).invert().multiply(body.matrixWorld)
    at.forEach((v, i) => { body.applyBoneTransform(i, v.fromBufferAttribute(A.position, i)); v.applyMatrix4(M) })
    const through = new Set<string>()
    for (const t of tris) {
      const p = t.map(n => at[n])
      if (Math.max(p[0].y, p[1].y, p[2].y) < 0.11) continue
      for (let n = 0; n < 3; n++) {
        const u = p[n], w = p[(n + 1) % 3]
        if (u.z * w.z < 0) { hit.lerpVectors(u, w, u.z / (u.z - w.z)); if (((hit.x - MID.x) / HALF.x) ** 2 + ((hit.y - MID.y) / HALF.y) ** 2 < 1) through.add(part[t[n]]) }
      }
      ray.origin.copy(a3.set(0, 0.11, 0)); ray.direction.set(0, 1, 0)
      if (ray.intersectTriangle(p[0], p[1], p[2], false, hit) && hit.y < MID.y - HALF.y) through.add(part[t[0]] + " on the shaft")
    }
    return through
  }
}
let failed = false
const JOINTS = ["hips", "spine003", "head", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "thighL", "shinL", "thighR", "shinR"], worst = { slide: 0, turn: 0, joint: "" }   // m in a step, degrees a second
const held = { leap: 0, off: 0, far: 9, replay: 0 }   // the shuttle of a dancing server: m/s (one picture out of line would be 50), m from its true place at the serve, m it goes along in a whole dance, and m between the hands of a replay and those of the dance, both hands together, once it has run for 0.15 s
/** Counts the pictures in which any part goes through; a few among many may. */
function tally(id: string, when: string) {
  const seen = new Set<string>(); let frames = 0, bad = 0
  return {
    add(through: Set<string>) { frames++; if (through.size) bad++; for (const s of through) seen.add(s) },
    say() { if (bad <= 0.02 * frames) return; failed = true; console.log(`${id.padEnd(8)} ${when.padEnd(8)} in ${Math.round(100 * bad / frames)}% of the pictures: ${[...seen].join(", ")}`) },
  }
}
// A player's clock starts anywhere in ten seconds and decides how they sway, so the first wait alone is seen from starts spread evenly over it.
const STARTS = 30
for (const id of who) {
  dice = 1   // the same for one player alone as among all
  const alone = tally(id, "alone")
  for (let n = 0; n < STARTS + 2; n++) {
    const screen = ["pair", "won"][n - STARTS] ?? "alone", count = screen === "alone" ? alone : tally(id, screen)
    const made = new Map<PlayerId, Athlete>(), cast = { show() {}, get(id: PlayerId) { let a = made.get(id); if (!a) made.set(id, a = new Athlete(clone(gltf.scene), id, 1)); return a } }
    const show = new Showcase(stage as any, cast as any), friend = PLAYER_IDS[(PLAYER_IDS.indexOf(id) + 3) % PLAYER_IDS.length]
    show.players((screen === "pair" ? [id, friend] : [id]).map(p => [p, PLAYERS[p].racket]), 0.3, screen === "won")
    const a = cast.get(id), st = (show as any).on[0].st; if (screen === "alone") (a as any).time = 10 * n / STARTS
    show.update(DT); const look = skin(a); let calm = -1.1
    for (let i = 0; i < (screen === "alone" ? 3.1 : 8) / DT; i++) { show.update(DT); calm = st.stroke ? -1.1 : calm + DT; if (calm > 0 && i % EVERY === 0) count.add(look()) }
    if (count !== alone) count.say()
  }
  alone.say()
  // ---- The taunt, from any moment of the wait, whole or broken off ----
  const jig = tally(id, "taunt")
  for (let n = 0; n < 6; n++) {
    const a = new Athlete(clone(gltf.scene), id, n % 2 as 0 | 1), show = new Showcase(stage as any, { show() {}, get: () => a } as any)
    // A foot may turn on its ball, so that is what has to stay.
    const ball = (f: Foot, out: THREE.Vector3) => { (a as any).toLocal(out, f.pos); return (a as any).toWorld(out, out.x + 0.135 * Math.sin(f.yaw), 0, out.z + 0.135 * Math.cos(f.yaw)) as THREE.Vector3 }
    show.players([[id, PLAYERS[id].racket]], 0.3)
    const { st, sc } = (show as any).on[0], look = skin(a), was = a.feet.map(() => new V()), turn = new Map(JOINTS.map(j => [j, a.g(j).q.clone()])), stop = n < 4 ? 9 : 0.4 * (n - 3)
    for (let t = -1 - n * 0.37; t < TAUNT + 1; t += DT) {
      const on = t >= 0 && t < stop, planted = a.feet.map(f => f.t < 0)
      a.feet.forEach((f, i) => ball(f, was[i])); for (const [j, q] of turn) q.copy(a.g(j).q)
      a.update(DT, st, { ...sc, taunt: on })
      if (t < 0) continue
      a.feet.forEach((f, i) => { if (planted[i] && f.t < 0) worst.slide = Math.max(worst.slide, ball(f, hit).distanceTo(was[i])) })
      for (const [j, q] of turn) { const v = 2 * Math.acos(Math.min(1, Math.abs(q.dot(a.g(j).q)))) / DT / Math.PI * 180; if (v > worst.turn) { worst.turn = v; worst.joint = `${id} ${j} at ${t.toFixed(2)} s` } }
      if (Math.round(t / DT) % 3 === 0) jig.add(look())
    }
  }
  jig.say()
  // ---- A dance before the serve, whole or cut short by it: the shuttle goes along, and is back in time ----
  const hand = tally(id, "serving")
  for (const wait of [0.05, 0.3, 0.8, 1.5, 3]) for (const key of [BITS.drop, BITS.clear]) {
    const sim = await Sim.from(wasm); sim.init({ seed: 5, level: 1, target: 21, need: 9 }); sim.player(0, PLAYERS[id]); sim.player(1, PLAYERS.yin)
    const a = new Athlete(clone(gltf.scene), id, 0), p = sim.players[0], look = skin(a), truth = new V(), seen = new V(), last = new V(); a.place(p.x, p.z)
    let far = 0, off = 0, served = false
    for (let i = 0, t = -1; t < wait + 2; i++, t += STEP) {
      sim.step(t > wait && t < wait + 0.1 ? key : 0)
      if (sim.m.phase !== PHASE.SERVE) { served = true; held.off = Math.max(held.off, off); break }
      a.update(STEP, p, { ...sceneFor(sim, 0), taunt: t >= 0 && t < wait && t < TAUNT })
      truth.set(sim.shuttle.x, sim.shuttle.y, sim.shuttle.z); seen.copy(a.carried?.at ?? truth); off = seen.distanceTo(truth); far = Math.max(far, off)
      if (i) held.leap = Math.max(held.leap, seen.distanceTo(last) / STEP)
      last.copy(seen)
      if (t > 0 && i % 12 === 0 && !p.stroke) hand.add(look())
    }
    if (!served) { failed = true; console.log(`${id} does not serve after ${wait} s`) }
    if (wait > 1) held.far = Math.min(held.far, far)
  }
  hand.say()
  // ---- A replay keeps only the last moments before a serve, so it mostly cuts into a dance ----
  for (const wait of [20, 50, 80, 150, 240]) {
    const sim = await Sim.from(wasm); sim.init({ seed: 5, level: 1, target: 21, need: 9 }); sim.player(0, PLAYERS[id]); sim.player(1, PLAYERS.yin)
    const a = new Athlete(clone(gltf.scene), id, 0), b = new Athlete(clone(gltf.scene), id, 0), p = sim.players[0], tape = new Tape(sim), live: THREE.Vector3[] = []; a.arrive(p, sceneFor(sim, 0))
    const wrists = (a: Athlete) => a.g("handL").p.clone().add(a.g("handR").p)
    for (let i = 0; i < 400 && sim.m.phase === PHASE.SERVE; i++) { sim.step(i < 60 ? 0 : i < 60 + wait ? BITS.taunt : BITS.drop); a.update(STEP, p, sceneFor(sim, 0)); tape.record(); live.push(wrists(a)) }
    tape.cut(false, ""); tape.play(tape.latest!); b.arrive(p, sceneFor(sim, 0), tape.dancing)
    const from = live.length - 1 - tape.last
    for (let i = 0; i <= tape.last; i++) { tape.show(i); b.update(STEP, p, sceneFor(sim, 0)); if (i > 18) held.replay = Math.max(held.replay, wrists(b).distanceTo(live[from + i])) }
  }
  const a = new Athlete(clone(gltf.scene), id, 1), go = walker(a, 0, 5), walk = tally(id, "walk")
  go.warm(0)
  const look = skin(a)
  for (let t = 0; t < LONG; t += DT) { go.to(t, DT); if (Math.round(t / DT) % EVERY === 0) walk.add(look()) }
  walk.say()
}
console.log(`taunts: a planted foot slides ${(worst.slide * 100).toFixed(2)} cm at most, a joint turns at ${Math.round(worst.turn)} degrees a second at most, ${worst.joint}`)
console.log(`before a serve the shuttle goes ${held.far.toFixed(2)} m along at least, moves at ${held.leap.toFixed(1)} m/s at most and is ${(held.off * 1000).toFixed(1)} mm from its place at the hit; a replay has the hands ${(held.replay * 100).toFixed(1)} cm from there at most`)
if (held.replay > 0.15 || held.leap > 15 || held.off > 0.002 || held.far < 0.2 || worst.slide > 0.002 || worst.turn > 1500) failed = true
console.log(failed ? "a player goes through the racket" : "ok, nobody goes through their racket"); if (failed) process.exit(1)
