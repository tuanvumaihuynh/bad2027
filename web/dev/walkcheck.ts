// Checks the walk-on of every player: a planted shoe holds its place, nothing goes through the floor,
// knees and arms neither snap nor shake, and the free arm stays out of the strings. Usage: bun dev/walkcheck.ts [player ...]
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete } from "../src/athlete"
import { PLAYER_IDS, type PlayerId } from "../src/roster"
import { SWEET } from "../src/racket"
import { GAITS, LONG, STANCE, walk, walker } from "../src/walkon"
import { loadBase } from "../src/heads/moulded/base"
;(globalThis as any).self = globalThis
let dice = 1; Math.random = () => (dice = dice * 16807 % 2147483647) / 2147483647   // every run is the same
await loadBase(new Response(Bun.file(new URL("../public/models/head.bin", import.meta.url))))
const gltf = await new GLTFLoader().parseAsync(await Bun.file(new URL("../public/models/athlete.glb", import.meta.url)).arrayBuffer(), "")
const ids = (process.argv.length > 2 ? process.argv.slice(2) : PLAYER_IDS) as PlayerId[], deg = 180 / Math.PI, V = THREE.Vector3
const BONES = ["thighL", "shinL", "footL", "thighR", "shinR", "footR", "shoulderR", "upper_armR", "forearmR", "handR", "upper_armL", "forearmL", "handL", "head"], ARMS = BONES.slice(6)
const LIMITS = { slide: 0.6, deep: 0.6, turn: 1000, shake: 45, knee: 178, strings: 0 }   // cm, cm, degrees a second, the same both ways, degrees, frames
let failed = false
for (const id of ids) {
  const a = new Athlete(clone(gltf.scene), id, 1), tall = a.root.scale.y, worst = { slide: 0, deep: 0, turn: 0, shake: 0, knee: 0, strings: 0 }, where: Record<string, string> = {}
  const see = (k: keyof typeof worst, v: number, at: string) => { if (v > worst[k]) { worst[k] = v; where[k] = at } }
  for (const fps of [30, 60, 120]) {
    const w = walker(a, 0, 8), last = new Map<string, { q: THREE.Quaternion, turn: THREE.Vector3 }>(), held: (THREE.Vector3 | null)[] = [null, null]
    w.warm(0)
    for (let i = 1; i / fps < LONG; i++) {
      const t = i / fps, at = `${t.toFixed(2)} s at ${fps} fps`, plan = walk(id, t, a.legs)
      w.to(t, 1 / fps); a.root.updateMatrixWorld()
      for (const n of BONES) {
        const q = a.g(n).q.clone(), was = last.get(n)
        if (was) {
          const d = q.clone().multiply(was.q.clone().invert()), turn = new V(d.x, d.y, d.z).multiplyScalar(2 * Math.sign(d.w) * fps * deg)
          see("turn", turn.length(), `${n} ${at}`)
          if (ARMS.includes(n) && turn.dot(was.turn) < 0) see("shake", Math.min(turn.length(), was.turn.length()) * fps / 120, `${n} ${at}`)
          last.set(n, { q, turn })
        } else last.set(n, { q, turn: new V() })
      }
      // The racket as an oval, a little wider than its frame, and the free arm from the elbow to the knuckles.
      const arm = ["forearmL", "handL", "f_middle01L"].map(n => a.racket.worldToLocal(new V().setFromMatrixPosition(a.g(n).bone.matrixWorld)))
      if ([0, 1].some(n => { const [p, q] = [arm[n], arm[n + 1]], c = p.clone().lerp(q, p.z / (p.z - q.z)); return p.z * q.z < 0 && Math.hypot(c.x / 0.13, (c.y - SWEET) / 0.16) < 1 })) see("strings", worst.strings + 1, at)
      ;["L", "R"].forEach((S, n) => {
        const f = plan.feet[n], toe = a.g("toe" + S).p, hip = a.g("thigh" + S).p, knee = a.g("shin" + S).p, ankle = a.g("foot" + S).p
        see("deep", (0.0152 - toe.y) * tall * 100, `toe${S} ${at}`)
        see("knee", hip.clone().sub(knee).angleTo(ankle.clone().sub(knee)) * deg, `${S} ${at}`)
        const down = f.pitch >= 0 && (t * GAITS[id].pace / 2 + 2 + n / 2) % 1 < STANCE ? a.root.localToWorld(new V(toe.x, 0, toe.z)) : null, from = held[n]
        if (down && from) see("slide", Math.hypot(down.x - from.x, down.z - from.z) * 100, `${S} ${at}`)
        held[n] = down && (from ?? down)
      })
    }
  }
  const bad = (Object.keys(LIMITS) as (keyof typeof worst)[]).filter(k => worst[k] > LIMITS[k]); failed ||= bad.length > 0
  console.log(`${id.padEnd(8)} hips ${(a.legs.hips - walk(id, 0, a.legs).act.key.sink).toFixed(2)}`, Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", "), bad.length ? "FAILED " + bad.map(k => `${k}: ${where[k]}`).join("; ") : "")
}
console.log(failed ? "a walk is wrong" : "ok, everyone walks"); if (failed) process.exit(1)
