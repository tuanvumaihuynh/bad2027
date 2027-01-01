// Checks the bodies without a browser, and fails if one is wrong: whole meshes,
// bone weights, skin under its cloth through the main strokes, arms that are not
// wrung thin in real rallies, and build time.
// Usage: bun dev/body.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, sceneFor, type Scene } from "../src/athlete"
import { shapeOf } from "../src/kit"
import { PART, shape, type Made } from "../src/mesh"
import { OUTFITS } from "../src/outfits"
import { PLAYER_IDS, PLAYERS, STYLES, type PlayerId } from "../src/roster"
import { Sim, STEP, STROKES, type PlayerState, type Stroke } from "../src/sim"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
const args = process.argv.slice(2) as PlayerId[], who = args.length ? args : PLAYER_IDS
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
let failed = 0
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.log("  FAIL", what) } }

// Open edges, walked into loops. A hole in a part, or two parts of it grown
// together, changes the number of loops; a crack leaves edges that do not close.
function edges(m: Made, part: number) {
  const next = new Map<number, number[]>(), seen = new Map<string, number>(), p = m.pos
  let thin = 0, back = 0, twice = 0
  for (let t = 0; t < m.index.length; t += 3) {
    const tri = [m.index[t], m.index[t + 1], m.index[t + 2]]
    if (m.part[tri[0]] !== part) continue
    const [a, b, c] = tri.map(i => new THREE.Vector3().fromArray(p, i * 3)), n = b.clone().sub(a).cross(c.clone().sub(a))
    if (n.length() < 1e-10) thin++
    const lit = tri.reduce((s, i) => s.add(new THREE.Vector3().fromArray(m.nor, i * 3)), new THREE.Vector3())
    if (n.length() > 1e-8 && n.dot(lit) < 0) back++
    for (let i = 0; i < 3; i++) { const k = `${tri[i]},${tri[(i + 1) % 3]}`, c = (seen.get(k) ?? 0) + 1; seen.set(k, c); if (c > 1) twice++ }
  }
  let open = 0, loops = 0
  for (const k of seen.keys()) { const [a, b] = k.split(",").map(Number); if (!seen.has(`${b},${a}`)) { open++; (next.get(a) ?? next.set(a, []).get(a)!).push(b) } }
  let walked = 0, torn = 0
  for (const start of next.keys()) {
    while (next.get(start)!.length) {
      let at = start
      do { const to = next.get(at)?.pop(); if (to === undefined) { torn++; break } at = to; walked++ } while (at !== start)
      loops++
    }
  }
  return { thin, back, twice, loops, torn, open, walked }
}
// How many open rims each part is meant to have. Shoes have no bottom: it lies in the
// sole. Skin has 11: two at each arm and leg, one at each hand, and the neck, or 12 when
// the neck is cut off above, where a moulded head brings its own; bare
// shoulders, or a sleeve that ends where the arm begins, add theirs.
const RIMS = (id: PlayerId): [number, string, number][] => {
  const { skirt, dress, polo, chain, sleeve } = OUTFITS[id].cut
  return [[PART.SKIN, "skin", (sleeve < 0.2 ? 13 : sleeve < 0.35 ? 15 : 11) + +!!OUTFITS[id].build.cut], [PART.SHIRT, "shirt", 4], [PART.SHORTS, "shorts", 3], [PART.SHOE, "shoes", 4], [PART.SOLE, "soles", 0], ...(skirt && !dress ? [[PART.SKIRT, "skirt", 2]] : []), ...(polo ? [[PART.COLLAR, "collar", 1]] : []), ...(chain ? [[PART.CHAIN, "chain", 2]] : []), ...OUTFITS[id].bands.map((_, i) => [PART.BAND + i, "band", 2])] as [number, string, number][]
}

// Triangles of the posed cloth in a grid of 3 cm boxes, for short rays. Rays are
// sampled every PACE; boxes reach half of that further, so none is stepped over.
const CELL = 0.03, PACE = 0.01, box = (v: number) => Math.floor(v / CELL)
class Cloth {
  private grid = new Map<number, number[]>()
  constructor(private pos: Float64Array, private tris: number[]) {
    for (let t = 0; t < tris.length; t += 3) {
      const lo = [9, 9, 9], hi = [-9, -9, -9]
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { const v = pos[tris[t + i] * 3 + k]; lo[k] = Math.min(lo[k], v - PACE / 2); hi[k] = Math.max(hi[k], v + PACE / 2) }
      for (let x = box(lo[0]); x <= box(hi[0]); x++) for (let y = box(lo[1]); y <= box(hi[1]); y++) for (let z = box(lo[2]); z <= box(hi[2]); z++) { const k = this.key(x, y, z), l = this.grid.get(k); if (l) l.push(t); else this.grid.set(k, [t]) }
    }
  }
  private key(x: number, y: number, z: number) { return (x + 500) * 1e6 + (y + 500) * 1e3 + z + 500 }
  // Distance to the first cloth along a ray no longer than `far`, or Infinity.
  hit(o: number[], d: number[], far: number): number {
    const { pos, tris } = this, seen = new Set<number>()
    let best = Infinity
    for (let s = 0; s <= far + PACE; s += PACE) for (const t of this.grid.get(this.key(box(o[0] + d[0] * s), box(o[1] + d[1] * s), box(o[2] + d[2] * s))) ?? []) {
      if (seen.has(t)) continue
      seen.add(t)
      const A = tris[t] * 3, B = tris[t + 1] * 3, C = tris[t + 2] * 3, e = [0, 1, 2].map(k => pos[B + k] - pos[A + k]), f = [0, 1, 2].map(k => pos[C + k] - pos[A + k])
      const px = d[1] * f[2] - d[2] * f[1], py = d[2] * f[0] - d[0] * f[2], pz = d[0] * f[1] - d[1] * f[0], det = e[0] * px + e[1] * py + e[2] * pz
      if (Math.abs(det) < 1e-12) continue
      const tx = o[0] - pos[A], ty = o[1] - pos[A + 1], tz = o[2] - pos[A + 2], u = (tx * px + ty * py + tz * pz) / det
      const qx = ty * e[2] - tz * e[1], qy = tz * e[0] - tx * e[2], qz = tx * e[1] - ty * e[0], v = (d[0] * qx + d[1] * qy + d[2] * qz) / det, w = (f[0] * qx + f[1] * qy + f[2] * qz) / det
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && w > 0 && w <= far) best = Math.min(best, w)
    }
    return best
  }
}

function player(id: PlayerId, stroke: Stroke, backhand: boolean, hop: number) {
  const a = new Athlete(clone(gltf.scene), id, 1), right = PLAYERS[id].hand === "left" ? 1 : -1, low = stroke === "lift" || stroke === "net", lead = 0.34
  const st = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead, cx: right * (low ? backhand ? -0.7 : 0.8 : backhand ? -0.52 : 0.3), cy: (low ? 0.8 : backhand ? 2.4 : 2.5) + hop, cz: low ? 0.9 : 0.42, backhand: +backhand, quality: 1, hit: 0 } as PlayerState
  const sc: Scene = { phase: 1, serving: false, incoming: true, highFor: low || stroke === "none" ? 0 : 1, opponentContact: 1, shuttle: new THREE.Vector3(0, 1.5, 4), won: 0, reach: 0, reachIn: 9 }
  // Lunges arrive at a run and stop just before the stroke, which drags the cloth along.
  const run = low ? right * (backhand ? -3 : 3) : 0, go = (at: number) => { st.x = run * Math.min(0, at + 0.1); st.vx = at < -0.1 ? run : 0 }
  go(-lead); a.place(st.x, 0)
  for (let i = 0; i < 90; i++) a.update(1 / 120, st, sc)
  let t = -lead
  const v0 = Math.sqrt(2 * 9.81 * hop)
  // The shuttle flies through the point of contact: the head follows it and bends the neck.
  return { a, to(at: number) {
    for (; t < at - 1e-6; t += 1 / 120) {
      if (stroke !== "none") { st.stroke = STROKES.indexOf(stroke); st.t = t + 1 / 120 + lead; st.hit = t > 0 ? 1 : 0; sc.shuttle.set(st.cx, st.cy, st.cz + Math.abs(t) * 3) }
      if (hop) { const T = t + v0 / 9.81; st.y = T > 0 ? Math.max(0, v0 * T - 4.905 * T * T) : 0; st.vy = st.y > 0 ? v0 - 9.81 * T : 0 }
      go(t)
      a.update(1 / 120, st, sc)
    }
  } }
}
// Where the skinning puts each vertex and normal, in the rest pose's frame.
function posed(mesh: THREE.SkinnedMesh, sway: THREE.Vector3) {
  const g = mesh.geometry.attributes, n = g.position.count, pos = new Float64Array(n * 3), nor = new Float64Array(n * 3), M = mesh.skeleton.boneMatrices!, m = new Float64Array(12)
  for (let i = 0; i < n; i++) {
    m.fill(0)
    for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k), b = g.skinIndex.getComponent(i, k) * 16; if (w) for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r] += M[b + c * 4 + r] * w }
    const x = g.position.getX(i), y = g.position.getY(i), z = g.position.getZ(i), a = g.normal.getX(i), b = g.normal.getY(i), c = g.normal.getZ(i)
    for (let r = 0; r < 3; r++) { pos[i * 3 + r] = m[r] * x + m[3 + r] * y + m[6 + r] * z + m[9 + r]; nor[i * 3 + r] = m[r] * a + m[3 + r] * b + m[6 + r] * c }
    const loose = g.loose.getX(i)
    if (loose) {
      // The same drag as the vertex shader in kit.ts, without the ripple, which only ever pushes out.
      const px = g.paint.getX(i), py = g.paint.getY(i), pz = g.paint.getZ(i), out = py > 1.2 && Math.abs(px) > 0.24 ? [0, py - 1.436, pz + 0.064] : [px - (g.part.getX(i) === PART.SHORTS ? Math.sign(px) * 0.09 : 0), 0, pz]
      const away = new THREE.Vector3(...[0, 1, 2].map(r => m[r] * out[0] + m[3 + r] * out[1] + m[6 + r] * out[2] + 1e-5) as [number, number, number]).normalize(), press = Math.min(0, sway.dot(away)) * 0.95
      pos[i * 3] += loose * (sway.x - away.x * press); pos[i * 3 + 1] += loose * (sway.y - away.y * press); pos[i * 3 + 2] += loose * (sway.z - away.z * press)
    }
  }
  return { pos, nor }
}

// Plays `secs` of a match and returns the most that one part of an arm is wrung
// against the next, in degrees, and how often an arm jumps in a second. Skin
// thins as it is wrung and closes to a point at 180.
const wasm = await Bun.file(new URL("../public/sim.wasm", import.meta.url)).arrayBuffer()
async function wring(pair: PlayerId[], secs: number, seed: number) {
  const sim = await Sim.from(wasm), was = new Map<string, THREE.Quaternion[]>(), wrung = [0, 0], jumps = [0, 0], sleeve = [0, 0]
  sim.init({ seed, level: 1, target: 21, need: 9 })
  pair.forEach((id, i) => { sim.player(i, PLAYERS[id]); sim.style(i, STYLES[id] ?? {}) })
  const on = pair.map((id, i) => new Athlete(clone(gltf.scene), id, i as 0 | 1)), rigs = on.map(a => { let s!: THREE.Skeleton; a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) s = (o as THREE.SkinnedMesh).skeleton }); return s })
  sim.players.forEach((p, i) => on[i].place(p.x, p.z))
  for (let n = 0; n < secs / STEP; n++) {
    sim.auto()
    on.forEach((a, i) => {
      a.update(STEP, sim.players[i], sceneFor(sim, i as 0 | 1)); a.root.updateMatrixWorld(true); rigs[i].update()
      // Seen from the player's own frame: a left-hander is mirrored, and a mirror has no angle.
      const own = a.root.matrixWorld.clone().invert(), { bones, boneInverses } = rigs[i], off = (x: THREE.Quaternion, y: THREE.Quaternion) => x.angleTo(y) * 180 / Math.PI
      const at = (name: string) => { const k = bones.findIndex(b => b.name === `DEF-${name}`); return new THREE.Quaternion().setFromRotationMatrix(own.clone().multiply(bones[k].matrixWorld).multiply(boneInverses[k])) }
      // Each limb with the bone it hangs on, whose own turns are no jump.
      for (const S of ["L", "R"]) for (const [holder, ...limb] of [["shoulder", "upper_arm=", "upper_arm1", "upper_arm2", "upper_arm3", "upper_arm"], ["forearm", "forearm=", "hand1", "hand2", "hand3", "hand@"]]) {
        const chain = limb.map(h => at(h + S)), key = i + S + holder, now = [chain[1], at(holder + S), chain[4]], old = was.get(key)
        for (let k = 1; k < chain.length; k++) wrung[i] = Math.max(wrung[i], off(chain[k - 1], chain[k]))
        if (old && off(old[0], now[0]) > Math.max(off(old[1], now[1]), off(old[2], now[2])) + 60) jumps[i]++
        was.set(key, now)
      }
      // A shoulder and its sleeve must not jump: folds and print would show it. They
      // may turn a little faster than the arm, as they catch up with it.
      for (const S of ["L", "R"]) {
        const now = [at("upper_arm~" + S), at("upper_arm=" + S), at("upper_arm^" + S), at("upper_arm" + S)], old = was.get(i + S + "sleeve")
        if (old) for (const k of [0, 1, 2]) sleeve[i] = Math.max(sleeve[i], off(old[k], now[k]) - off(old[3], now[3]))
        was.set(i + S + "sleeve", now)
      }
    })
  }
  return { wrung, sleeve, jumps: jumps.map(n => n / secs) }
}

const POSES: [string, Stroke, boolean, number][] = [["ready", "none", false, 0], ["smash", "smash", false, 0], ["jump smash", "smash", false, 0.4], ["lunge", "lift", false, 0], ["backhand lunge", "net", true, 0], ["backhand clear", "clear", true, 0]]
const LIMIT = 2.5
const FRAMES = [-0.2, -0.1, 0, 0.09, 0.27, 0.4]
const spent: number[] = [], units: number[] = []
// The time of a fixed sum, to judge build times by on a slow or busy machine.
function unit() { const t = performance.now(); let s = 0; for (let i = 0; i < 4e6; i++) s += Math.hypot(i, s % 7, 3); return performance.now() - t + (s < 0 ? 1 : 0) }
unit()
for (const id of who) {
  console.log(id)
  const before = unit(), t0 = performance.now(), made = shape(shapeOf(OUTFITS[id], PLAYERS[id].hand === "left")), took = performance.now() - t0
  spent.push(took); units.push(took / ((before + unit()) / 2))
  check([...made.pos, ...made.nor].every(Number.isFinite), "a position or normal is not a number")
  for (const [part, name, rims] of RIMS(id)) {
    const e = edges(made, part)
    check(e.loops === rims, `${name}: ${e.loops} open rims instead of ${rims}`)
    check(!e.torn && e.walked === e.open, `${name}: a crack in the mesh`)
    check(!e.twice, `${name}: ${e.twice} edges shared by too many triangles`)
    check(!e.thin, `${name}: ${e.thin} triangles without area`)
    // The normals of a collar and a chain come from their own faces.
    if (part !== PART.COLLAR && part !== PART.CHAIN) check(!e.back, `${name}: ${e.back} triangles face inwards`)
  }
  let first = true
  for (const [name, stroke, bh, hop] of POSES) {
    const one = player(id, stroke, bh, hop)
    let mesh!: THREE.SkinnedMesh
    one.a.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
    const g = mesh.geometry.attributes, idx = mesh.geometry.index!, tris: number[] = [], cloth = (i: number) => { const p = g.part.getX(i); return p === PART.SHIRT || p === PART.SHORTS || p === PART.SKIRT }
    for (let t = 0; t < idx.count; t += 3) if (cloth(idx.getX(t))) tris.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2))
    if (first) {
      first = false
      let off = 0, bad = 0
      for (let i = 0; i < g.position.count; i++) { let sum = 0; for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k); sum += w; if (!(w >= 0) || !(g.skinIndex.getComponent(i, k) < mesh.skeleton.bones.length)) bad++ } off = Math.max(off, Math.abs(sum - 1)) }
      check(off < 1e-5 && !bad, `bone weights: off by ${off}, ${bad} invalid`)
      let held = 0
      for (let i = 0; i < g.position.count; i++) if (cloth(i)) for (let k = 0; k < 4; k++) if (g.skinWeight.getComponent(i, k) > 0 && /[123][LR]$/.test(mesh.skeleton.bones[g.skinIndex.getComponent(i, k)].name) && /arm|hand/.test(mesh.skeleton.bones[g.skinIndex.getComponent(i, k)].name)) held++
      check(!held, `${held} weights hold cloth to a bone that lets go of whole turns`)
    }
    // Skin with cloth over it at rest, or just behind it, which is wrong already. Near
    // an edge the cloth may slide off it.
    const rest = { pos: Float64Array.from(g.position.array), nor: g.normal.array }, still = new Cloth(rest.pos, tris), under: number[] = []
    const { hem, shorts, sleeve } = OUTFITS[id].cut, throat = 1.487 - OUTFITS[id].neck.v - 0.015
    for (let i = 0; i < g.position.count; i++) if (g.part.getX(i) === PART.SKIN) {
      const y = g.paint.getY(i), x = Math.abs(g.paint.getX(i)), leg = y < 1.1
      if (leg ? y > shorts + 0.02 : y > hem && (y < throat && x < 0.13 || x > 0.17 && x < sleeve - 0.04)) { const o = [0, 1, 2].map(k => rest.pos[i * 3 + k]), d = [0, 1, 2].map(k => rest.nor[i * 3 + k]); if (still.hit(o, d, 0.06) < 0.06 || still.hit(o, d.map(v => -v), 0.02) < 0.02) under.push(i) }
    }
    check(under.length > 100, "no skin found under the cloth")
    let most = 0, when = 0, where = ""
    for (const t of FRAMES) {
      one.to(t); one.a.root.updateMatrixWorld(true); mesh.skeleton.update()
      const { pos, nor } = posed(mesh, (one.a as any).sway), now = new Cloth(pos, tris)
      let out = 0
      for (const i of under) {
        const o = [0, 1, 2].map(k => pos[i * 3 + k]), l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]), d = [0, 1, 2].map(k => nor[i * 3 + k] / l), back = d.map(v => -v)
        // Cloth just behind the skin and none in front of it: the skin has come through.
        if (now.hit(o, back, 0.05) < 0.05 && now.hit(o, d, 0.08) === Infinity) { out++; where = [0, 1, 2].map(k => g.paint.getComponent(i, k).toFixed(3)).join(" ") }
      }
      if (out > most) { most = out; when = t }
    }
    check(most === 0, `${name}: ${most} points of skin through the cloth at ${when} s, one at ${where}`)
  }
}
// Two matches each, the same ones whoever else is checked. Seed 1 has the swings that
// once made sleeves jump.
await Promise.all(who.flatMap(id => [1, PLAYER_IDS.indexOf(id) + 2].map(async seed => {
  const { wrung, sleeve, jumps } = await wring([id, PLAYER_IDS[(PLAYER_IDS.indexOf(id) + 1) % PLAYER_IDS.length]], 30, seed)
  check(wrung[0] < 65, `${id}: an arm is wrung by ${wrung[0].toFixed(0)} degrees`)
  check(sleeve[0] < 35, `${id}: a sleeve jumps ${sleeve[0].toFixed(0)} degrees beyond its arm`)
  check(jumps[0] < 1, `${id}: an arm jumps ${jumps[0].toFixed(1)} times a second`)
  if (args.length) console.log(`${id}: arms wrung by ${wrung[0].toFixed(0)} degrees at most, ${jumps[0].toFixed(2)} jumps a second, sleeves ${sleeve[0].toFixed(0)} degrees beyond the arm`)
})))
units.sort((a, b) => a - b)
const middle = units[units.length >> 1]
console.log(`build: ${(spent.reduce((a, b) => a + b, 0) / spent.length).toFixed(0)} ms each, ${middle.toFixed(1)} units`)
check(middle < LIMIT, `bodies take ${middle.toFixed(1)} units to build, more than ${LIMIT}`)
console.log(failed ? `${failed} checks failed` : "all checks passed")
process.exit(failed ? 1 : 0)
