// Fails when a save breaks the body: a miss, anything through the floor, the net or the trunk, a joint past its reach or
// jumping, or feet that slide while a diver gets up. Usage: bun dev/savecheck.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, ownScene } from "../src/athlete"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "../src/roster"
import { PHASE, Sim, STEP } from "../src/sim"
import { ALL, begin, saving } from "./saves"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647
const buf = async (p: string) => (await Bun.file(new URL(p, import.meta.url)).arrayBuffer())
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const V = THREE.Vector3, deg = 180 / Math.PI, model = (await new GLTFLoader().parseAsync(await buf("../public/models/athlete.glb"), "")).scene, sim = await Sim.from(await buf("../public/sim.wasm")), me = sim.players[0]
const ids = (process.argv.length > 2 ? process.argv.slice(2) : [...PLAYER_IDS]) as PlayerId[], EVERY = 2
let bad = 0
const all = new Map<string, { lo: number, hi: number, at: string[] }>()
const note = (what: string, x: number, at: string) => { const a = all.get(what) ?? { lo: Infinity, hi: -Infinity, at: ["", ""] }; if (x < a.lo) { a.lo = x; a.at[0] = at } if (x > a.hi) { a.hi = x; a.at[1] = at } all.set(what, a) }
const range = (what: string, lo: number, hi: number, unit: string) => {
  const a = all.get(what), ok = !!a && a.lo >= lo && a.hi <= hi; if (!ok) bad++
  console.log(`${ok ? "ok  " : "FAIL"} ${what.padEnd(48)} ${a ? `${a.lo.toFixed(2)} to ${a.hi.toFixed(2)}` : "never seen"} ${unit}, allowed ${lo} to ${hi}${ok || !a ? "" : `  | ${a.lo < lo ? a.at[0] : a.at[1]}`}`)
}
const JOINTS = ["hips", "spine003", "head", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "thighL", "shinL", "thighR", "shinR"]
// How near the racket's shaft and head come to the middle of the trunk.
const gap = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { let least = 9; const p = new V(), q = new V(); for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) least = Math.min(least, p.lerpVectors(a, b, i / 12).distanceTo(q.lerpVectors(c, d, j / 8))); return least }
const played: Record<string, number> = {}
for (const id of ids) for (const what of ALL) for (const seed of [1, 2, 3]) for (const late of what === "legs" ? [-0.03, -0.01, 0.01, 0.03] : [-0.02, 0, 0.02]) {
  const play = begin(sim, what, id, seed, late), a = new Athlete(clone(model), id, 0), kind = what.split(" ")[0]
  a.place(me.x, me.z)
  let body!: THREE.SkinnedMesh; a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh })
  const was = new Map<string, THREE.Quaternion>(), spots = [new V(), new V()], still = [false, false], hips = new V(), head = new V(), v = new V()
  let hits = sim.m.hits, since = 0, name = "", after = 0, cut: Athlete | null = null   // the same dive in a replay that begins on the floor
  for (let i = 0; i < 600 && sim.m.phase === PHASE.RALLY || after && after < 220; i++) {
    let struck = false
    for (let k = 0; k < EVERY; k++) { play(); if (sim.m.hits !== hits) { hits = sim.m.hits; struck = sim.m.hitter === 0 } }
    const now = saving(sim), first = !!now && !name
    if (now) { name = now; since = me.hit > 0.5 ? since + STEP * EVERY : 0 }
    if (name) after += EVERY
    a.update(STEP * EVERY, me, ownScene(sim)); a.root.updateMatrixWorld(true)
    const at = `${id} ${what} seed ${seed} late ${late}, ${now ? "save" : "after"} ${since ? since.toFixed(2) : (me.t - me.lead).toFixed(2)}`, size = a.root.scale.y
    const joint = (n: string) => a.root.localToWorld(a.g(n).p.clone()), turn = (n: string) => { const q = new THREE.Quaternion(); a.g(n).bone.getWorldQuaternion(q); return q }
    if (first) played[name] = (played[name] ?? 0) + 1
    if (name && after < 220) {
      if (struck) { const sweet = a.racketHead.clone().lerp(a.racketNeck, 0.11 / 0.23); note("racket to shuttle", sweet.distanceTo(new V(me.cx, me.cy, me.cz)) * 100, at) }
      const palm = a.racket.getWorldPosition(new V()), tip = a.racketHead, rim = 0.12 * Math.sqrt(Math.max(0, 1 - new V(0, 0, 1).applyQuaternion(a.racket.getWorldQuaternion(new THREE.Quaternion())).y ** 2))
      if (kind === "dive") {
        note("rim of the racket above the floor", (tip.y - rim) * 100, at)
        note("hands above the floor", Math.min(joint("handR").y, joint("handL").y) * 100, at)
        for (const n of ["shinL", "shinR"]) note("knees above the floor", joint(n).y * 100, at)
        note("trunk above the floor", Math.min(joint("hips").y, joint("spine003").y) * 100, at)
        note("head above the floor", joint("head").y * 100, at)
        note("body and racket on their side of the net", Math.min(tip.z, joint("head").z, joint("handR").z, joint("handL").z), at)
      }
      if (kind === "dive" && seed === 1 && !late && since > 0.35 && since < 0.6) {
        if (!cut) { cut = new Athlete(clone(model), id, 0); cut.place(me.x, me.z) }
        // By then the next stroke may already be planned.
        cut.update(STEP * EVERY, { ...me, cx: 0, cz: 5, backhand: 1 - me.backhand }, ownScene(sim)); cut.root.updateMatrixWorld(true)
        for (const n of ["hips", "head", "handR", "footL", "footR"]) note("a replay that begins on the floor, off by", cut.root.localToWorld(cut.g(n).p.clone()).distanceTo(joint(n)) * 100, `${n} ${at}`)
      }
      const [low, high] = [joint("hips"), joint("spine003")]
      if (kind === "legs") low.lerp(high, 0.4)   // the racket has to pass right under the hips
      note("shaft and strings from the middle of the trunk", gap(palm, tip, low, high) / size * 100, at)
      for (const n of ["handR", "handL", "forearmR", "forearmL"]) note("hands and elbows from the middle of the trunk", gap(joint(n), joint(n), low, high) / size * 100, at)
      const h = a.g("handR"), f = a.g("forearmR"), fore = new V().subVectors(h.p, f.p).normalize().applyQuaternion(h.q.clone().multiply(h.rest.clone().invert()).invert())
      note("wrist bend", Math.acos(Math.max(-1, Math.min(1, -fore.x))) * deg, at); note("forearm turn", Math.abs(a.twist) * deg, at)
      for (const [t, s, foot] of [["thighL", "shinL", "footL"], ["thighR", "shinR", "footR"]]) note("knees bend", 180 - joint(t).sub(joint(s)).angleTo(joint(foot).sub(joint(s))) * deg, at)
      for (const n of JOINTS) { const q = turn(n), o = was.get(n); if (o) note(/arm|hand/.test(n) ? "turn rate of the arms" : "turn rate of trunk, head and legs", 2 * Math.acos(Math.min(1, Math.abs(o.dot(q)))) * deg / (STEP * EVERY), `${n} ${at}`) }
      if (was.size) { note("speed of the hips", joint("hips").distanceTo(hips) / (STEP * EVERY), at); note("speed of the head", joint("head").distanceTo(head) / (STEP * EVERY), at) }
      // Once a diver has stopped sliding, a foot on the floor stays there until it is lifted.
      a.feet.forEach((foot, i) => {
        const toe = joint(foot.side > 0 ? "toeL" : "toeR"), on = foot.t < 0 && toe.y < 0.035 * size
        note("shoes above the floor", toe.y * 100, at)
        if (kind === "dive" && on && still[i] && since > 0.5) note("feet slide while getting up", Math.hypot(toe.x - spots[i].x, toe.z - spots[i].z) / (STEP * EVERY) * 100, at)
        still[i] = on; spots[i].copy(toe)
      })
      // The skin itself, now and then.
      if (kind === "dive" && since > 0 && after % 24 < EVERY && seed === 1 && !late) { body.skeleton.update(); const P = body.geometry.attributes.position; let deep = 9, by = 0; for (let i = 0; i < P.count; i += 3) { body.applyBoneTransform(i, v.fromBufferAttribute(P, i)); if (v.applyMatrix4(body.matrixWorld).y < deep) { deep = v.y; by = body.geometry.attributes.skinIndex.getX(i) } } const bone = body.skeleton.bones[by].name; note(/thigh/.test(bone) ? "shorts and skirts above the floor" : "skin above the floor", deep * 100, `${bone} ${at}`) }
    }
    for (const n of JOINTS) was.set(n, turn(n)); hips.copy(joint("hips")); head.copy(joint("head"))
    if (after >= 220) break
  }
}
console.log("saves played:", JSON.stringify(played), "left-handers:", ids.filter(id => PLAYERS[id].hand === "left").join(" "))
for (const kind of ["dive", "legs", "behind"]) if (!(played[kind] >= ids.length)) { bad++; console.log(`FAIL hardly any ${kind}`) }
range("racket to shuttle", 0, 0.5, "cm")
range("rim of the racket above the floor", -0.5, 400, "cm"); range("hands above the floor", 2, 300, "cm"); range("knees above the floor", 3, 200, "cm"); range("trunk above the floor", 8, 200, "cm"); range("head above the floor", 8, 250, "cm"); range("shoes above the floor", -1.5, 200, "cm")
range("skin above the floor", -3.5, 300, "cm"); range("shorts and skirts above the floor", -12, 300, "cm")   // the floor hides a hem that hangs
 range("body and racket on their side of the net", 0, 9, "m")
range("shaft and strings from the middle of the trunk", 8, 400, "cm"); range("hands and elbows from the middle of the trunk", 9, 400, "cm")
range("a replay that begins on the floor, off by", 0, 16, "cm"); range("wrist bend", 0, 65, "deg"); range("forearm turn", 0, 110, "deg"); range("knees bend", 0, 165, "deg")
range("turn rate of the arms", 0, 6000, "deg/s"); range("turn rate of trunk, head and legs", 0, 3000, "deg/s"); range("speed of the hips", 0, 12, "m/s"); range("speed of the head", 0, 16, "m/s"); range("feet slide while getting up", 0, 60, "cm/s")
console.log(bad ? `${bad} checks failed` : "all checks passed")
process.exit(bad ? 1 : 0)
