// Fails when a part of a player goes through the strings or the shaft of their own racket while they stand, wait, cheer
// or walk on. In a stroke and for the second after it the racket is too quick to see it. Usage: bun dev/handcheck.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete } from "../src/athlete"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "../src/roster"
import { makeRacket } from "../src/racket"
import { Showcase } from "../src/showcase"
import { LONG, walker } from "../src/walkon"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
const who = (process.argv.length > 2 ? process.argv.slice(2) : PLAYER_IDS) as PlayerId[], DT = 1 / 60, EVERY = 6
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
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
const say = (id: string, when: string, frames: number, seen: Map<string, number>) => { const part = Math.max(0, ...seen.values()) / frames; if (part <= 0.02) return; failed = true; console.log(`${id.padEnd(8)} ${when.padEnd(8)} in ${Math.round(100 * part)}% of the pictures: ${[...seen.keys()].join(", ")}`) }
for (const id of who) {
  dice = 1   // the same for one player alone as among all
  for (const screen of ["alone", "alone", "alone", "pair", "won"]) {   // alone three times: how they stand depends a little on the dice
    const made = new Map<PlayerId, Athlete>(), cast = { show() {}, get(id: PlayerId) { let a = made.get(id); if (!a) made.set(id, a = new Athlete(clone(gltf.scene), id, 1)); return a } }
    const show = new Showcase(stage as any, cast as any), friend = PLAYER_IDS[(PLAYER_IDS.indexOf(id) + 3) % PLAYER_IDS.length]
    show.players((screen === "pair" ? [id, friend] : [id]).map(p => [p, PLAYERS[p].racket]), 0.3, screen === "won")
    const a = cast.get(id), st = (show as any).on[0].st, seen = new Map<string, number>()
    show.update(DT); const look = skin(a); let frames = 0, calm = -1.1
    for (let i = 0; i < 8 / DT; i++) { show.update(DT); calm = st.stroke ? -1.1 : calm + DT; if (calm > 0 && i % EVERY === 0) { frames++; for (const s of look()) seen.set(s, (seen.get(s) ?? 0) + 1) } }
    say(id, screen, frames, seen)
  }
  const a = new Athlete(clone(gltf.scene), id, 1), go = walker(a, 0, 5), seen = new Map<string, number>()
  go.warm(0)
  const look = skin(a); let frames = 0
  for (let t = 0; t < LONG; t += DT) { go.to(t, DT); if (Math.round(t / DT) % EVERY === 0) { frames++; for (const s of look()) seen.set(s, (seen.get(s) ?? 0) + 1) } }
  say(id, "walk", frames, seen)
}
console.log(failed ? "a player goes through the racket" : "ok, nobody goes through their racket"); if (failed) process.exit(1)
