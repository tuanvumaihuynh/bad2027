// Measures the animation over real rallies: how far the racket is from the
// shuttle at contact, how much planted feet slide, and how violently joints turn.
// Usage: bun dev/motion.ts [seconds] [seed] [near player] [far player]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, sceneFor } from "../src/athlete"
import { KITS } from "../src/kit"
import { PLAYERS, STYLES, type PlayerId } from "../src/roster"
import { PHASE, Sim, STROKES, STEP } from "../src/sim"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
const secs = Number(process.argv[2] ?? 240), seed = Number(process.argv[3] ?? 5)
const buf = async (p: string) => (await Bun.file(new URL(p, import.meta.url)).arrayBuffer())
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await buf("../public/models/athlete.glb"), "")
const who = process.argv.slice(4) as PlayerId[], sim = await Sim.from(await buf("../public/sim.wasm"))
sim.init({ seed, level: 1, target: 21, need: 9 })
who.forEach((id, i) => { sim.player(i, PLAYERS[id]); sim.style(i, STYLES[id] ?? {}) })
const A = [new Athlete(clone(gltf.scene), who[0] ?? KITS.red, 0), new Athlete(clone(gltf.scene), who[1] ?? KITS.blue, 1)]
sim.players.forEach((p, i) => A[i].place(p.x, p.z))
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN }
const contact: Record<string, number[]> = {}, slide: number[] = [], stretch: number[] = [], floor: number[] = [], reach: number[] = []
const spin: Record<string, number[]> = {}, worst: { v: number, j: string, at: string }[] = []
const names = ["hips", "spine003", "head", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "thighL", "shinL", "footL", "thighR", "shinR", "footR"]
const prev = A.map(() => new Map<string, THREE.Quaternion>()), prevAnkle = A.map(() => [new THREE.Vector3(), new THREE.Vector3()]), planted = A.map(() => [false, false])
const cost: number[] = []
const sweet = new THREE.Vector3(), v = new THREE.Vector3()
let last = 0
for (let i = 0; i < secs * 120; i += 2) {
  let struck = -1
  const before = [sim.shuttle.x, sim.shuttle.y, sim.shuttle.z]
  for (let k = 0; k < 2; k++) { sim.auto(); if (sim.m.hits !== last) { last = sim.m.hits; struck = sim.m.hitter } }
  A.forEach((a, n) => {
    const p = sim.players[n], sc = sceneFor(sim, n as 0 | 1)
    // The cut to the next serve is a jump nobody sees.
    if (sim.m.phase === PHASE.SERVE && sim.m.timer < STEP * 1.5) { a.arrive(p, sc); prev[n].clear(); planted[n] = [false, false] }
    const from = performance.now()
    a.update(STEP * 2, p, sc); cost.push(performance.now() - from)
    a.root.updateMatrixWorld(true)
    const name = STROKES[p.stroke] + (p.backhand ? "-bh" : "") + (p.y > 0.05 ? "^" : "")
    if (struck === n) {
      sweet.copy(a.racketHead).lerp(a.racketNeck, 0.11 / 0.23)
      ;(contact[name] ??= []).push(sweet.distanceTo(v.set(p.cx, p.cy, p.cz)) * 100)
    }
    names.forEach(j => {
      const q = a.g(j).q, o = prev[n].get(j)
      if (o) { const s = 2 * Math.acos(Math.min(1, Math.abs(o.dot(q)))) / (STEP * 2) / Math.PI * 180; (spin[j] ??= []).push(s); if (j !== "handR") worst.push({ v: s, j, at: `${name} t=${p.stroke ? (p.t - p.lead).toFixed(2) : "-"} phase ${sim.m.phase} lead=${p.lead.toFixed(2)}` }); o.copy(q) } else prev[n].set(j, q.clone())
    })
    a.feet.forEach((f, k) => {
      const S = f.side > 0 ? "L" : "R", ankle = a.g("toe" + S).p.clone(); a.root.localToWorld(ankle)
      const on = f.t < 0 && p.y <= 0
      if (on && planted[n][k]) { const d = Math.hypot(ankle.x - prevAnkle[n][k].x, ankle.z - prevAnkle[n][k].z); slide.push(d / (STEP * 2) * 100) }
      planted[n][k] = on; prevAnkle[n][k].copy(ankle)
      floor.push(ankle.y * 100)
    })
  })
}
console.log("contact error, cm (median / p90 / max, count)")
for (const [k, a] of Object.entries(contact).sort()) console.log("  " + k.padEnd(16), pct(a, .5).toFixed(1).padStart(6), pct(a, .9).toFixed(1).padStart(6), pct(a, 1).toFixed(1).padStart(6), String(a.length).padStart(5))
const all = Object.values(contact).flat(); console.log("  all".padEnd(18), pct(all, .5).toFixed(1).padStart(6), pct(all, .9).toFixed(1).padStart(6), pct(all, 1).toFixed(1).padStart(6), String(all.length).padStart(5))
console.log("planted toe slide, cm/s: median", pct(slide, .5).toFixed(1), "p90", pct(slide, .9).toFixed(1), "p99", pct(slide, .99).toFixed(1), "| toe height cm min", Math.min(...floor.slice(0, 1e5)).toFixed(1))
console.log("update of one athlete, ms: median", pct(cost, .5).toFixed(3), "p99", pct(cost, .99).toFixed(3))
console.log("joint turn rate, deg/s (median / p99 / max)")
for (const [k, a] of Object.entries(spin)) console.log("  " + k.padEnd(12), pct(a, .5).toFixed(0).padStart(6), pct(a, .99).toFixed(0).padStart(6), pct(a, 1).toFixed(0).padStart(6))
console.log("worst body snaps"); const shown = new Set<string>()
for (const w of worst.sort((a, b) => b.v - a.v)) { const key = w.j + w.at.split(" ")[0]; if (shown.has(key)) continue; shown.add(key); console.log("  ", w.v.toFixed(0), w.j, w.at); if (shown.size > 17) break }
