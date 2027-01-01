// Checks the hold on the racket and fails when it breaks: skin against the
// handle, finger, wrist and forearm angles, jumps of the arm, and contact.
// Usage: bun dev/gripcheck.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, ownScene, sceneFor } from "../src/athlete"
import { BUTT, handleRadius, makeRacket } from "../src/racket"
import { PLAYER_IDS, PLAYERS, RACKET_IDS, type PlayerId } from "../src/roster"
import { HELD, SCALE } from "../src/shuttle"
import { Sim, STEP, STROKES } from "../src/sim"
import { sim as played } from "../../sim/match.mjs"
import { feinter } from "../../sim/feints.mjs"
import { usual } from "../../sim/usual.mjs"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
const V = THREE.Vector3, Q = THREE.Quaternion, deg = 180 / Math.PI
const buf = async (p: string) => (await Bun.file(new URL(p, import.meta.url)).arrayBuffer())
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await buf("../public/models/athlete.glb"), ""), wasm = await buf("../public/sim.wasm")
const ids = (process.argv.length > 2 ? process.argv.slice(2) : [...PLAYER_IDS]) as PlayerId[]
let bad = 0
const range = (what: string, all: number[], lo: number, hi: number, unit: string) => {
  let a = Infinity, b = -Infinity
  for (const x of all) { a = Math.min(a, x); b = Math.max(b, x) }
  const ok = all.length > 0 && a >= lo && b <= hi
  if (!ok) bad++
  console.log(`${ok ? "ok  " : "FAIL"} ${what.padEnd(46)} ${a.toFixed(1)} to ${b.toFixed(1)} ${unit}, allowed ${lo} to ${hi}`)
}
const angle = (a: THREE.Quaternion, b: THREE.Quaternion) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * deg

// ---- All rackets have the handle that the fingers were fitted to ----
for (const id of RACKET_IDS) {
  const g = (makeRacket(id).getObjectByName("grip") as THREE.Mesh).geometry.attributes.position, off: number[] = []
  // The grip is slightly oval, with sunken seams. Leave out the flare at the end, the ring under the cone and the grommets.
  for (let i = 0; i < g.count; i++) { const y = g.getY(i); if (y > BUTT + 0.03 && y < 0.06) off.push((Math.hypot(g.getX(i), g.getZ(i)) - handleRadius(y)) * 1000) }
  range(`${id}: handle against its model`, off, -2.2, 1.5, "mm")
}

// ---- Skin on the handle, and the bend of each finger joint ----
const near: Record<string, number[]> = {}, between: Record<string, number[]> = {}, bends: number[][] = [[], [], []], spread: number[] = [], thumbs: number[] = [], back: number[] = []
const athlete = (id: PlayerId, facing: 0 | 1 = 1) => new Athlete(clone(gltf.scene), id, facing)
for (const id of ids) {
  const a = athlete(id), h = a.g("handR")
  a.update(1 / 60, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: 0, cx: 0, cy: 0, cz: 0, hit: 0 } as any, { phase: 1, serving: false, incoming: false, highFor: 0, opponentContact: 1, shuttle: new V(0, 2, 4), won: 0, reach: 0, reachIn: 9 })
  let body!: THREE.SkinnedMesh
  a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh })
  const A = body.geometry.attributes, v = new V()
  for (const w of [0, 0.25, 0.5, 0.75, 1]) {
    a.take(w); a.seat(); a.root.updateMatrixWorld(true); body.skeleton.update()
    const inv = a.racket.matrixWorld.clone().invert(), min: Record<string, number> = {}
    for (let i = 0; i < A.position.count; i++) {
      let k = 0
      for (let j = 1; j < 4; j++) if (A.skinWeight.getComponent(i, j) > A.skinWeight.getComponent(i, k)) k = j
      const n = body.skeleton.bones[A.skinIndex.getComponent(i, k)].name.replace("DEF-", "")
      if (!/^(hand|thumb|f_).*R$/.test(n)) continue
      body.applyBoneTransform(i, v.fromBufferAttribute(A.position, i)); v.applyMatrix4(body.matrixWorld).applyMatrix4(inv)
      if (v.y > BUTT && v.y < 0.11) min[n] = Math.min(min[n] ?? 99, (Math.hypot(v.x, v.z) - handleRadius(v.y)) * 1000)
    }
    const into = w === 0 || w === 1 ? near : between, grip = w < 0.5 ? "forehand" : "backhand"
    // The palm, the pad of the thumb and the outer two parts of every finger lie on the handle.
    for (const n of ["handR", "thumb03R", ...["index", "middle", "ring", "pinky"].flatMap(f => [`f_${f}02R`, `f_${f}03R`])]) (into[into === near ? `${grip}: ${n}` : n] ??= []).push(min[n])
    for (const n in min) (into === near ? back : (between["deepest skin"] ??= [])).push(min[n])
    if (into === near) for (const i of [2, 3]) { const j = a.g(`thumb0${i}R`); thumbs.push(new THREE.Euler().setFromQuaternion(j.local.clone().invert().multiply(j.bone.quaternion), "ZYX").x * deg) }
    if (into === near) for (const f of ["index", "middle", "ring", "pinky"]) for (const i of [1, 2, 3]) {
      const j = a.g(`f_${f}0${i}R`), q = j.local.clone().invert().multiply(j.bone.quaternion), e = new THREE.Euler().setFromQuaternion(q, "ZYX")
      bends[i - 1].push(e.x * deg); if (i === 1) spread.push(e.z * deg)
    }
  }
}
// The two slimmest fingers bend round the handle like an arch: the tip bears, the middle part may stand off a little.
for (const n in near) range(`${n} to the handle`, near[n], -3, /(ring|pinky)02R/.test(n) ? 5.5 : 3, "mm")
range("no skin deeper than", back, -3, 99, "mm")
for (const n in between) range(`changing grip: ${n}`, between[n], -5, n === "deepest skin" ? 99 : 9, "mm")   // the thumb lifts as it crosses over
;[97, 110, 80].forEach((most, i) => range(`bend of finger joint ${i + 1}`, bends[i], -5, most, "deg")); range("bend of thumb joints", thumbs, -25, 80, "deg"); range("fingers spread sideways", spread, -20, 20, "deg")

// ---- Rallies: joints within reach, no jumps, racket on the shuttle ----
const wrist: number[] = [], roll: number[] = [], miss: number[] = [], still: number[] = [], swing: number[] = [], fingers: number[] = [], body: number[] = [], shins: number[] = [], racket: number[] = [], held: number[][] = [[], []], elbow: number[] = [], swung: number[] = [], where: { v: number, at: string }[] = []
let changes = 0
function watch(id: PlayerId) {
  const prev = new Map<string, THREE.Quaternion>(), fore = new V(), q = new Q()
  let hold = -1, side = 0, hips: THREE.Vector3 | null = null
  return (a: Athlete, p: Sim["players"][number], dt: number, struck: boolean, now: string) => {
    const h = a.g("handR"), f = a.g("forearmR"), moving = p.stroke > 0
    fore.subVectors(h.p, f.p).normalize().applyQuaternion(q.copy(h.q).multiply(h.rest.clone().invert()).invert())
    wrist.push(Math.acos(Math.max(-1, Math.min(1, -fore.x))) * deg); roll.push(Math.abs(a.twist) * deg)
    let v = 0
    for (const n of ["upper_armR", "forearmR", "handR"]) { const o = prev.get(n), g = a.g(n).q; if (o) { v = Math.max(v, angle(o, g) / dt); o.copy(g) } else prev.set(n, g.clone()) }
    ;(moving ? swing : still).push(v); where.push({ v, at: `${id} ${now} ${STROKES[p.stroke]}${p.backhand ? "-bh" : ""} t=${moving ? (p.t - p.lead).toFixed(2) : "-"} lead=${p.lead.toFixed(2)} wrist ${wrist[wrist.length - 1].toFixed(0)}` })
    // The hips' own travel, on top of running.
    const at = a.g("hips").p; if (hips) { (moving && p.lead < 0.1 && p.cy < 0.3 ? shins : body).push(hips.distanceTo(at) / dt); hips.copy(at) } else hips = at.clone()
    const turn = a.racket.quaternion, old = prev.get("racket"); if (old) { if (!moving) racket.push(angle(old, turn) / dt); old.copy(turn) } else prev.set("racket", turn.clone())
    let w = 0
    for (const n of ["f_index02R", "f_ring03R", "thumb01R"]) { const o = prev.get(n), g = a.g(n).bone.quaternion; if (o) { w = Math.max(w, angle(o, g) / dt); o.copy(g) } else prev.set(n, g.clone()) }
    fingers.push(w)
    const s = a.holding > 0.9 ? 1 : a.holding < 0.1 ? 0 : side; if (hold >= 0 && s !== side) changes++; side = s; hold = a.holding
    if (struck) held[p.backhand || STROKES[p.stroke].startsWith("serve") ? 1 : 0].push(a.holding)   // both serves are backhands
    if (struck) { a.root.updateMatrixWorld(true); const gap = a.racketHead.clone().lerp(a.racketNeck, 0.11 / 0.23).distanceTo(new V(p.cx, p.cy, p.cz)) * 100; miss.push(gap); if (gap > 0.5) console.log(`     missed by ${gap.toFixed(1)} cm:`, where[where.length - 1].at, [p.cx - p.x, p.cy, p.cz - p.z].map(x => x.toFixed(2)).join(" ")) }
  }
}
// The skin of the free hand against the feathers, in millimetres: how near thumb and first finger come, and how deep anything goes in.
const pads: number[] = [], sunk: number[] = [], bent: number[] = [], free: number[] = [], turned: number[] = [], early: number[] = [], depth: number[] = []
function pinch(a: Athlete, at: { x: number, y: number, z: number }) {
  a.root.updateMatrixWorld(true)
  let body!: THREE.SkinnedMesh; a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh }); body.skeleton.update()
  const A = body.geometry.attributes, v = new V(), near = { thumb: 99, f_index: 99 }
  let deep = 0
  for (let i = 0; i < A.position.count; i++) {
    let k = 0
    for (let j = 1; j < 4; j++) if (A.skinWeight.getComponent(i, j) > A.skinWeight.getComponent(i, k)) k = j
    const n = body.skeleton.bones[A.skinIndex.getComponent(i, k)].name.replace("DEF-", "")
    if (!/^(hand|thumb|f_).*L$/.test(n)) continue
    body.applyBoneTransform(i, v.fromBufferAttribute(A.position, i)); v.applyMatrix4(body.matrixWorld).sub(at as THREE.Vector3)
    // The feathers are a cone that opens away from the cork.
    const up = -v.dot(HELD) / SCALE, off = v.addScaledVector(HELD, up * SCALE).length() / SCALE
    if (up < 0.010 || up > 0.0545) continue
    const gap = (off - 0.0205 - (up - 0.010) * 0.0145 / 0.0445) * SCALE * 1000 * (n.startsWith("thumb") ? -1 : 1)   // the thumb is inside
    deep = Math.min(deep, gap); for (const f of ["thumb", "f_index"] as const) if (n.startsWith(f)) near[f] = Math.min(near[f], gap)
  }
  pads.push(near.thumb, near.f_index); sunk.push(-deep)
  const h = a.g("handL"), f = a.g("forearmL"), way = new V().subVectors(h.p, f.p).normalize()
  bent.push(way.angleTo(new V(1, 0, 0).applyQuaternion(h.q.clone().multiply(h.rest.clone().invert()))) * deg)
}
// Where the chest looks: degrees away from the net.
const facing = (a: Athlete) => { const j = a.g("spine003"), front = new V(0, 0, 1).applyQuaternion(j.q.clone().multiply(j.rest.clone().invert())); return Math.abs(Math.atan2(front.x, front.z)) * deg }
// Nobody turns their back to the net on the way to a shuttle and then hits something else, or lets it go.
let turns = 0
const undone: string[] = []
function turner(who: string) {
  let peak = 0
  return (a: Athlete, p: Sim["players"][number], incoming: boolean, struck: boolean) => {
    if ((struck || !incoming) && peak > 90) { if (struck && p.backhand && p.cy > 1.75) turns++; else undone.push(`${who} ${peak.toFixed(0)} deg, then ${struck ? STROKES[p.stroke] : "no stroke"}`) }
    peak = incoming ? Math.max(peak, facing(a)) : 0
  }
}
// Computer matches, at 60 and at 120 frames a second, and at the level at which it feints.
for (const [every, level] of [[2, 1], [1, 1], [2, 2]]) for (let n = 0; n < ids.length; n++) {
  const pair = [ids[n], ids[(n + 1) % ids.length]], sim = await Sim.from(wasm)
  sim.init({ seed: 5 + n, level, style: 0, target: 21, need: 9 }); pair.forEach((id, i) => sim.player(i, PLAYERS[id]))
  const as = pair.map((id, i) => athlete(id, i as 0 | 1)), eyes = pair.map(watch), minds = pair.map(turner); sim.players.forEach((p, i) => as[i].place(p.x, p.z))
  let hits = sim.m.hits, waited = 0; const tips: (THREE.Vector3 | undefined)[] = []
  for (let i = 0; i < 130 * 120; i += every) {
    let by = -1
    for (let k = 0; k < every; k++) { sim.auto(); if (sim.m.hits !== hits) { hits = sim.m.hits; by = sim.m.hitter } }
    const cut = sim.m.phase === 0 && sim.m.timer < STEP * (every - 0.5)
    as.forEach((a, k) => { const sc = sceneFor(sim, k as 0 | 1); if (cut) { a.arrive(sim.players[k], sc); eyes[k] = watch(pair[k]); tips[k] = undefined } a.update(STEP * every, sim.players[k], sc); if (i > 60) eyes[k](a, sim.players[k], STEP * every, by === k, "match"); if (level < 2) minds[k](a, sim.players[k], sim.m.phase === 1 && sim.m.hitter !== k, by === k) })
    // The free hand outside the rallies, on top of the body's own travel: a cheer, and still round the shuttle.
    as.forEach((a, k) => { const tip = a.g("f_index03L").bone.getWorldPosition(new V()).sub(a.g("hips").bone.getWorldPosition(new V())); if (i > 60 && tips[k] && sim.m.phase !== 1) free.push(tips[k].distanceTo(tip) / STEP / every); tips[k] = tip })
    // An overhead backhand: the back to the net at contact, well turned a tenth of a second before, and only deep in the court.
    // Now and then the computer waits for a low backhand and at the last moment takes it overhead, with a swing hardly longer
    // than that tenth: then there is nothing to see yet, and only the contact counts.
    as.forEach((a, k) => {
      const p = sim.players[k], yaw = facing(a)
      if (!(p.stroke > 0 && p.backhand && p.cy > 1.75)) return
      if (by === k && !sim.m.served) { turned.push(yaw); depth.push(Math.abs(p.cz)) } else if (!p.hit && p.lead > 0.14 && Math.abs(p.t - p.lead + 0.1) < STEP * every / 2 + 1e-6) early.push(yaw)
    })
    // The server, from a second into the wait up to and with the contact. The view cuts to them on the mark.
    const m = sim.m, a = as[m.server], swings = sim.players[m.server].stroke > 0, up = (a.g("forearmR").p.y - a.g("upper_armR").p.y) * 100 * a.root.scale.y
    if (m.phase === 0) { if (!swings && waited > 1) elbow.push(up); if (swings && waited) { pinch(a, sim.shuttle); waited = 0 } if (swings) swung.push(up); else waited += STEP * every }
    else if (by === m.server && m.served) swung.push(up)
  }
}
// The same for an ordinary user, whose feet may get round to the forehand late. Every other one feints whenever there is time.
for (const [n, id] of ids.entries()) {
  const sim = played, a = athlete(id, 0), mind = turner(`user ${id}`)
  sim.init({ seed: 5 + n, level: 1, style: 0, target: 21, need: 9 }); sim.player(0, PLAYERS[id]); sim.player(1, PLAYERS[ids[(n + 1) % ids.length]]); a.place(sim.players[0].x, sim.players[0].z)
  const keys = (n % 2 ? feinter(1) : usual)(325 + 123 * n); let hits = 0, eye = watch(id)
  for (let i = 0; i < 130 * 60; i++) {
    let by = -1
    for (let k = 0; k < 2; k++) { sim.step(keys()); if (sim.m.hits !== hits) { hits = sim.m.hits; by = sim.m.hitter } }
    if (sim.m.phase === 0 && sim.m.timer < STEP * 1.5) { a.arrive(sim.players[0], ownScene(sim)); eye = watch(id) }
    a.update(STEP * 2, sim.players[0], ownScene(sim)); if (i > 60) eye(a, sim.players[0], STEP * 2, by === 0, "user"); mind(a, sim.players[0], sim.m.phase === 1 && sim.m.hitter === 1, by === 0)
  }
}
// Between two people, each sees the other shape up just as they do themselves, also when they let a shuttle go.
{
  const sim = await Sim.from(wasm), over = await Sim.from(wasm), hands = [usual(155), usual(385)]; let differ = 0, backs = 0
  sim.init({ seed: 5, level: 0, style: 0, target: 21, need: 9 }); sim.two()
  const keys = (i: number) => { played.restore(sim.raw()); if (i) played.turn(); return hands[i]() }
  for (let i = 0; i < 120 * 600; i++) {
    sim.versus(keys(0), keys(1)); over.restore(sim.raw()); over.turn()
    const a = ownScene(sim, 1), b = ownScene(over, 0); backs += Number(a.back === 1)
    differ += Number(a.back !== b.back || a.highFor !== b.highFor || Math.abs(a.reach - b.reach) > 1e-9)
  }
  range(`pictures that differ between two ends, with ${backs} of a turned back`, [differ, backs ? 0 : 1], 0, 0, "steps")
}
// Back from a replay into a serve: the first picture already shows the shuttle in the hand.
for (const id of ids) for (const won of [0, 1]) {
  const sim = await Sim.from(wasm), a = athlete(id, 0), me = sim.players[0]; sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS[id]); sim.step(0); a.place(me.x, me.z)
  const sc = sceneFor(sim, 0); for (let i = 0; i < 90; i++) a.update(1 / 60, me, { ...sc, phase: 2, serving: false, won })
  a.place(me.x, me.z); for (let i = 0; i < 8; i++) { a.update(1 / 60, me, sc); pinch(a, sim.shuttle) }
}
// Practice feeds, which bring out the backhands and the waiting poses.
for (const id of ids) {
  const sim = await Sim.from(wasm), m = sim.m, me = sim.players[0], a = athlete(id, 0), eye = watch(id)
  sim.init({ seed: 5, level: 0, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS[id]); a.place(me.x, me.z)
  let hits = 0, wait = 0
  for (let i = 0; i < 120 * 100; i++) {
    const kind = [1, 5, 2, 3, 4][Math.floor(i / (120 * 20))]
    let key = 0; wait -= STEP
    if (m.phase === 1 && m.hitter === 1 && m.cue < 8 && wait < 0) {
      if (m.lock < 0.5) { if (m.spot_x < me.x - .12) key |= 1; if (m.spot_x > me.x + .12) key |= 2; if (m.spot_z < me.z - .12) key |= 4; if (m.spot_z > me.z + .12) key |= 8 }
      if (m.cue > 0.01) key |= me.cy > 1.75 ? [64, 16, 32][m.lands % 3] : kind === 2 ? 32 : 16
    } else if (m.hitter === 0) { if (me.x > .15) key |= 1; if (me.x < -.15) key |= 2; if (me.z > 3.5) key |= 4; if (me.z < 3.3) key |= 8 }
    sim.feed(key, kind)
    const struck = m.hits !== hits; if (struck) { hits = m.hits; if (m.hitter === 1) wait = 0.22 }
    const sc = ownScene(sim)
    a.update(STEP, me, sc); if (i > 60) eye(a, me, STEP, struck && m.hitter === 0, "practice")
  }
}
range(`racket to shuttle in ${miss.length} contacts`, miss, 0, 0.5, "cm")
range("wrist bend", wrist, 0, 65, "deg"); range("forearm turn", roll, 0, 110, "deg")
range(`elbow over the shoulder in ${elbow.length} moments before serves`, elbow, -28, -12, "cm"); range("elbow over the shoulder in a serve", swung, -28, 0, "cm")
range(`finger and thumb to the feathers at ${sunk.length} moments of serves`, pads, -4, 4, "mm"); range("free hand into the feathers", sunk, 0, 4, "mm"); range("free wrist bend", bent, 0, 60, "deg"); range(`chest turned from the net in ${turned.length} overhead backhands`, turned, 130, 175, "deg"); range("the same a tenth of a second before", early, 130, 180, "deg"); range("their distance from the net", depth, 4.4, 8, "m"); range("free hand between rallies", free, 0, 9, "m/s")
if (undone.length) console.log("     undone:", undone.slice(0, 8).join("; "))
// Once in some 100 a user's back is turned already when the shuttle is let drop and played low after all. Two in one set of rallies is bad luck.
range(`backs turned for nothing, next to ${turns} for a backhand`, [undone.length], 0, 2, "times")
range("arm turn rate between strokes", still, 0, 3000, "deg/s"); range("arm turn rate in strokes", swing, 0, 6000, "deg/s")
// Before the hips were sent ahead they jumped at contact. The most is for a shuttle a metre from the pose, met in a tenth of a second.
range("hips, on top of running", body, 0, 18, "m/s")
// Down to a shuttle at the shins in the shortest swing there is. Over 14 sets of rallies the most was 11 to 23.
range("hips, down to the shins at once", shins, 0, 23.5, "m/s")
range(`finger turn rate over ${changes} grip changes`, fingers, 0, 1500, "deg/s")
range("racket turn rate between strokes", racket, 0, 3000, "deg/s")
range(`forehand grip in ${held[0].length} forehands`, held[0], 0, 0.3, "of the backhand grip"); range(`backhand grip in ${held[1].length} backhands and serves`, held[1], 0.7, 1, "of the backhand grip")
const seen = new Set<string>()
for (const w of where.sort((a, b) => b.v - a.v)) { const key = w.at.split(" ").slice(0, 3).join(); if (seen.has(key)) continue; seen.add(key); console.log("     fastest:", w.v.toFixed(0), w.at); if (seen.size > 9) break }
console.log(bad ? `${bad} checks failed` : "all checks passed")
process.exit(bad ? 1 : 0)
