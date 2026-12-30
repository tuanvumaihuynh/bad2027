// Measures the player's animation on the practice court: racket to shuttle at
// contact, and joint turn rates, for forehands and backhands.
// Usage: bun dev/practicemotion.ts [player]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { Athlete, sceneFor } from "../src/athlete"
import { KITS } from "../src/kit"
import { PLAYERS, type PlayerId } from "../src/roster"
import { Sim, STROKES, STEP } from "../src/sim"
;(globalThis as any).self = globalThis
const buf = async (p: string) => (await Bun.file(new URL(p, import.meta.url)).arrayBuffer())
const gltf = await new GLTFLoader().parseAsync(await buf("../public/models/athlete.glb"), "")
const sim = await Sim.from(await buf("../public/sim.wasm")), m = sim.m, me = sim.players[0]
sim.init({ seed: 5, level: 0, style: 0, target: 11, need: 1 })
const who = process.argv[2] as PlayerId | undefined
if (who) sim.player(0, PLAYERS[who])
const a = new Athlete(gltf.scene, who ?? KITS.red, 0); a.place(me.x, me.z)
const contact: Record<string, number[]> = {}, spin: Record<string, { v: number, at: string }[]> = {}, prev = new Map<string, THREE.Quaternion>(), sweet = new THREE.Vector3(), v = new THREE.Vector3()
const joints = ["hips", "spine003", "head", "upper_armR", "forearmR", "upper_armL", "thighL", "shinL", "thighR", "shinR"]
let hits = 0, wait = 0
for (let i = 0; i < 120 * 300; i++) {
  const kind = [1, 5, 2, 3, 4][Math.floor(i / (120 * 60))]
  let key = 0; wait -= STEP
  if (m.phase === 1 && m.hitter === 1 && m.cue < 8 && wait < 0) {
    if (m.lock < 0.5) { if (m.spot_x < me.x - .12) key |= 1; if (m.spot_x > me.x + .12) key |= 2; if (m.spot_z < me.z - .12) key |= 4; if (m.spot_z > me.z + .12) key |= 8 }
    if (m.cue > 0.01) key |= me.cy > 1.75 ? [64, 16, 32][m.lands % 3] : kind === 2 ? 32 : 16
  } else if (m.hitter === 0) { if (me.x > .15) key |= 1; if (me.x < -.15) key |= 2; if (me.z > 3.5) key |= 4; if (me.z < 3.3) key |= 8 }
  sim.feed(key, kind)
  const struck = m.hits !== hits; if (struck) { hits = m.hits; if (m.hitter === 1) wait = 0.22 }
  const coming = m.phase === 1 && m.hitter === 1 && m.cue < 8, sc = sceneFor(sim, 0)
  sc.back = coming && m.side < 0 && me.cy > 1.75 ? 1 : 0
  if (me.hold > 0 && coming) { if (me.cy > 1.75) sc.highFor = 1; else { sc.highFor = 0; sc.reach = me.cx - me.x; sc.reachIn = Math.min(sc.reachIn, 0.2) } }
  a.update(STEP, me, sc)
  const name = STROKES[me.stroke] + (me.stroke && me.backhand ? "-bh" : "")
  if (struck && m.hitter === 0) { a.root.updateMatrixWorld(true); sweet.copy(a.racketHead).lerp(a.racketNeck, 0.11 / 0.23); (contact[name] ??= []).push(sweet.distanceTo(v.set(me.cx, me.cy, me.cz)) * 100) }
  for (const j of joints) { const q = a.g(j).q, o = prev.get(j); if (o) { (spin[j] ??= []).push({ v: 2 * Math.acos(Math.min(1, Math.abs(o.dot(q)))) / STEP / Math.PI * 180, at: `${name} t=${(me.t - me.lead).toFixed(2)}` }); o.copy(q) } else prev.set(j, q.clone()) }
}
console.log("contact error, cm (median / max, count)")
for (const [k, c] of Object.entries(contact).sort()) { c.sort((x, y) => x - y); console.log("  " + k.padEnd(12), c[c.length >> 1].toFixed(1).padStart(5), c[c.length - 1].toFixed(1).padStart(5), String(c.length).padStart(4)) }
console.log("joint turn rate, deg/s (p99 / max, where)")
for (const [k, c] of Object.entries(spin)) { c.sort((x, y) => x.v - y.v); const w = c[c.length - 1]; console.log("  " + k.padEnd(12), c[Math.floor(c.length * .99)].v.toFixed(0).padStart(5), w.v.toFixed(0).padStart(5), w.at) }
