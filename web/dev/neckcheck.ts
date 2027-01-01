// Fails when a player with a moulded head seems to have two necks. The body's own skin ends just inside the head's, and the head's skin ends
// just inside the body: both edges are searched for in small pictures of the neck from all round, with the head turned and
// tipped as far as it goes.
// Usage: bun dev/neckcheck.ts
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, type Scene } from "../src/athlete"
import { HEADS } from "../src/heads/data"
import { loadBase } from "../src/heads/moulded/base"
import { trunk, type Hang } from "../src/heads/moulded/neck"
import { MEET, PART, level } from "../src/mesh"
import { PLAYER_IDS } from "../src/roster"
;(globalThis as any).self = globalThis
const who = PLAYER_IDS.filter(id => HEADS[id].face.bend), V = THREE.Vector3, RAD = Math.PI / 180
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
const POSES = [[0, 0], [72, 0], [-72, 0], [0, -48], [0, 38], [72, -48], [-72, -48], [72, 38], [-72, 38], [36, -24]]
// Square millimetres of an edge that may stand out from the other skin, by this much, in one picture.
// The lowest view is a little above level: from below, the body shows through a wide armhole.
const MOST = 12, FLUSH = 0.0015, SIZE = 200, VIEWS = [5, 25, 50].flatMap(up => Array.from({ length: 8 }, (_, i) => new V().setFromSphericalCoords(1, (90 - up) * RAD, i * Math.PI / 4)))
const near = new Float32Array(SIZE * SIZE), kind = new Uint8Array(SIZE * SIZE), skins = [1, 2].map(() => new Float32Array(SIZE * SIZE))
// Past these heights a skin dips under the other one.
const TOP = MEET + 0.005, FOOT = MEET - 0.013

// How much is seen past the edges in a square of 20 cm around `mid`, a millimetre to the pixel.
function look(at: THREE.Vector3[], tris: number[], kinds: Uint8Array, high: number[], mid: THREE.Vector3, from: THREE.Vector3) {
  const right = new V(0, 1, 0).cross(from).normalize(), up = from.clone().cross(right), P = at.map(p => { const x = p.x - mid.x, y = p.y - mid.y, z = p.z - mid.z; return [(x * right.x + y * right.y + z * right.z) * 1000 + SIZE / 2, (x * up.x + y * up.y + z * up.z) * 1000 + SIZE / 2, x * from.x + y * from.y + z * from.z] })
  near.fill(-9); kind.fill(0); for (const s of skins) s.fill(-9)
  for (let i = 0; i < tris.length; i += 3) {
    const a = P[tris[i]], b = P[tris[i + 1]], c = P[tris[i + 2]], area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(area) < 1e-9) continue
    const x1 = Math.min(SIZE - 1, Math.max(a[0], b[0], c[0])), y1 = Math.min(SIZE - 1, Math.max(a[1], b[1], c[1])), x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])))
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const s = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, t = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area, u = 1 - s - t
      if (s < 0 || t < 0 || u < 0) continue
      const z = s * a[2] + t * b[2] + u * c[2], k = y * SIZE + x, of = kinds[i / 3]
      if (of && z > skins[of - 1][k]) skins[of - 1][k] = z
      if (z > near[k]) { near[k] = z; const h = of && s * high[tris[i]] + t * high[tris[i + 1]] + u * high[tris[i + 2]]; kind[k] = of === 1 && h > TOP ? 1 : of === 2 && h < FOOT ? 2 : 0 }
    }
  }
  const sum = [0, 0, 0]; kind.forEach((k, i) => { if (k && near[i] - skins[2 - k][i] > FLUSH) sum[k]++ })
  return sum
}

// As BENT in moulded/paint.ts has it.
const n = new V(), c = new V(), above = ({ uCollar: { value: u } }: Hang["uniforms"], p: THREE.Vector3) => u.x * p.x + u.y * p.y + u.z * p.z + u.w
function bent(p: THREE.Vector3, neck: number, chest: number, l: Hang["uniforms"]) {
  const high = above(l, p)
  n.copy(p).applyMatrix4(l.uNeck.value); c.copy(p).applyMatrix4(l.uChest.value); p.multiplyScalar(1 - neck - chest).addScaledVector(n, neck).addScaledVector(c, chest)
  if (high > 0) { c.copy(p).applyMatrix4(l.uFree.value); const lift = Math.max(0, high * 0.25 - above(l, c)) * THREE.MathUtils.smoothstep(0.06 - high, 0, 0.03); p.add(c.set(0, lift, 0).transformDirection(l.uChest.value).multiplyScalar(lift)) }
  return p
}
let failed = false
for (const id of who) {
  const a = new Athlete(clone(gltf.scene), id, 1)
  let body!: THREE.SkinnedMesh, skin!: THREE.Mesh
  a.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) body = m; else if (m.isMesh && m.geometry.attributes.hang) skin = m })
  const A = body.geometry.attributes, H = skin.geometry.attributes, N = A.position.count, tris: number[] = [], list: number[] = [], hung = ((a as any).bust.neck as Hang).uniforms
  const high = Array.from({ length: N }, (_, i) => level(A.paint.getY(i), A.paint.getZ(i))), on = trunk(id), use = new Uint8Array(N)
  for (let i = 0, t = body.geometry.index!; i < t.count; i += 3) {
    const v = [0, 1, 2].map(k => t.getX(i + k))
    if (!v.every(n => A.paint.getY(n) > 1)) continue
    for (const n of v) use[n] = 1
    tris.push(...v); list.push(A.part.getX(v[0]) === PART.SKIN && Math.abs(A.paint.getX(v[0])) < 0.10 ? 1 : 0)
  }
  for (let i = 0; i < H.position.count; i++) high.push(on.left([H.position.getX(i) * 1000, (H.position.getY(i) - 1.7) * 1000, H.position.getZ(i) * 1000]) + MEET - 0.020)
  for (let i = 0, t = skin.geometry.index!; i < t.count; i += 3) { tris.push(t.getX(i) + N, t.getX(i + 1) + N, t.getX(i + 2) + N); list.push(H.hang.getZ(t.getX(i)) > 0.99 ? 2 : 0) }
  // The hair hides the inside of the head.
  const rest = (a as any).bust.group.children.filter((m: THREE.Mesh) => m !== skin) as THREE.Mesh[]
  for (const m of rest) { const first = high.length, t = m.geometry.index!; for (let i = 0; i < m.geometry.attributes.position.count; i++) high.push(0); for (let i = 0; i < t.count; i++) { tris.push(t.getX(i) + first); if (i % 3 === 0) list.push(0) } }
  const kinds = Uint8Array.from(list), worst = [0, 0, 0], at = ["", "", ""]
  for (const [yaw, pitch] of POSES) {
    const st = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: 0.3, cx: 0, cy: 2, cz: 0, aim_x: 0, aim_z: 0, backhand: 0, quality: 1, hit: 0, button: 0, buffer: 0, slow: 0, prev: 0, think: 0, want_x: 0, want_z: 0 } as any
    const sc = { phase: 1, serving: false, incoming: true, highFor: 0, opponentContact: 1, shuttle: new V(Math.sin(yaw * RAD) * Math.cos(pitch * RAD), -Math.sin(pitch * RAD), Math.cos(yaw * RAD) * Math.cos(pitch * RAD)).multiplyScalar(50).setComponent(1, 1.5 - Math.sin(pitch * RAD) * 50), won: 0, reach: 0 } as unknown as Scene
    a.place(0, 0); for (let i = 0; i < 40; i++) a.update(1 / 60, st, sc)
    a.root.updateMatrixWorld(true); body.skeleton.update()
    const all = Array.from({ length: N }, (_, i) => use[i] ? body.localToWorld(body.applyBoneTransform(i, new V().fromBufferAttribute(A.position, i))) : new V())
    for (let i = 0; i < H.position.count; i++) { const p = new V().fromBufferAttribute(H.position, i), x = H.hang.getX(i), y = H.hang.getY(i); all.push(skin.localToWorld(bent(p, x, y, hung))) }
    for (const m of rest) for (let i = 0; i < m.geometry.attributes.position.count; i++) all.push(m.localToWorld(new V().fromBufferAttribute(m.geometry.attributes.position, i)))
    const mid = a.root.localToWorld((a as any).g("neck").p.clone()) as THREE.Vector3
    for (const d of VIEWS) look(all, tris, kinds, high, mid, d).forEach((mm, k) => { if (k && mm > (worst[k] ?? 0)) { worst[k] = mm; at[k] = ` at ${yaw},${pitch} from ${d.toArray().map(x => x.toFixed(1))}` } })
  }
  const bad = Math.max(worst[1], worst[2]) > MOST || !list.includes(1) || !list.includes(2); failed ||= bad
  console.log(`${id.padEnd(8)} the body's edge ${worst[1]} mm²${at[1]}, the head's ${worst[2]} mm²${at[2]}${bad ? "  FAILS" : ""}`)
}
console.log(failed ? "two necks show" : "ok, one neck"); if (failed) process.exit(1)
