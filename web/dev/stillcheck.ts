// Fails when a joint shakes on the menu screens: a turn one way and straight back in the
// next frame, away from any swing. Usage: bun dev/stillcheck.ts [seconds] [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete } from "../src/athlete"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "../src/roster"
import { Showcase } from "../src/showcase"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
const secs = Number(process.argv[2] ?? 15), who = (process.argv.length > 3 ? process.argv.slice(3) : PLAYER_IDS) as PlayerId[]
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
const JOINTS = ["shoulderR", "upper_armR", "forearmR", "handR", "shoulderL", "upper_armL", "forearmL", "handL"], SHAKE = 40, MOST = 5, ROW = 3   // deg/s both ways, how many a second, and how many frames on end in one joint
const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), frame() {}, arena: { tread() {} } }
let failed = false
for (const fps of [30, 60, 120]) for (const screen of ["alone", "pair", "won"]) for (const id of who) {
  const made = new Map<PlayerId, Athlete>(), cast = { show() {}, get(id: PlayerId) { let a = made.get(id); if (!a) made.set(id, a = new Athlete(clone(gltf.scene), id, 1)); return a } }
  const show = new Showcase(stage as any, cast as any), friend = PLAYER_IDS[(PLAYER_IDS.indexOf(id) + 3) % PLAYER_IDS.length]
  show.players((screen === "pair" ? [id, friend] : [id]).map(p => [p, PLAYERS[p].racket]), 0.3, screen === "won")
  const a = cast.get(id), st = (show as any).on[0].st, last = JOINTS.map(() => ({ q: new THREE.Quaternion(), w: new THREE.Vector3(), row: 0 }))
  let shakes = 0, worst = 0, longest = 0, where = "", calm = -0.5
  for (let i = 0; i < secs * fps; i++) {
    const dt = (Math.random() < 0.02 ? 3 : 1) / fps   // now and then a slow frame
    show.update(dt); calm = st.stroke ? -0.5 : calm + dt
    JOINTS.forEach((name, n) => {
      const { q, w } = last[n], now = a.g(name).q, d = now.clone().multiply(q.clone().invert()), turn = new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(2 * Math.sign(d.w) / dt / Math.PI * 180)
      const by = turn.dot(w) < 0 ? Math.min(turn.length(), w.length()) : 0
      if (calm > 0 && by > SHAKE) { shakes++; if (by > worst) { worst = by; where = `${name} at ${(i / fps).toFixed(1)} s` } }
      last[n].row = calm > 0 && by > SHAKE ? last[n].row + 1 : 0; longest = Math.max(longest, last[n].row)
      q.copy(now); w.copy(turn)
    })
  }
  const bad = shakes > secs * MOST || longest > ROW; failed ||= bad
  if (shakes) console.log(`${String(fps).padStart(3)} fps ${screen.padEnd(5)} ${id.padEnd(8)} ${String(shakes).padStart(5)} shakes, worst ${worst.toFixed(0)} deg/s, ${where}, ${longest} on end${bad ? "  FAILED" : ""}`)
}
console.log(failed ? "the arms shake" : "ok, the arms hold still"); if (failed) process.exit(1)
