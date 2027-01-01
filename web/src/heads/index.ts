// Sculpted heads of the players. A head is meshed once and cached; each copy has
// its own blink, gaze, clench and hair swing. A face with a `bend` is made in another
// way, in moulded/, and brings its own neck.
import * as THREE from "three"
import type { PlayerId } from "../roster"
import { HEADS } from "./data"
import { clothGeometry, hairGeometry, hairline } from "./hair"
import { moulded } from "./moulded"
import type { Hang } from "./moulded/neck"
import { eyeMaterial, hairMaterial, clothMaterial, live, skinMaterial, type Live } from "./paint"
import { eyeGeometry, loft, skinGeometry } from "./sculpt"

export interface Head { group: THREE.Group, skin: string, neck?: Hang, update(dt: number, motion: THREE.Vector3, effort: number): void }

interface Paint { skin: THREE.Material, eyes: THREE.Material, hair: THREE.Material, cloth: THREE.Material | null, shadow?: THREE.Material, neck?: Hang }
export interface Sculpture { skin: THREE.BufferGeometry, eyes: THREE.BufferGeometry, hair: THREE.BufferGeometry, cloth: THREE.BufferGeometry | null, paint(live: Live): Paint }
interface Made extends Sculpture { ms: number, tris: number }
const cache = new Map<PlayerId, Made>()

function sculpted(id: PlayerId, seed: number): Sculpture {
  const { face, hair } = HEADS[id], l = loft(face), cloth = clothGeometry(l, hair)
  return {
    skin: skinGeometry(l, hairline(hair)), eyes: eyeGeometry(l), hair: hairGeometry(l, hair, seed), cloth,
    paint: live => ({ skin: skinMaterial(face, hair.color, hair.fade, hair.buzz ?? 0.99, live), eyes: eyeMaterial(face, live), hair: hairMaterial(face, hair.color, hair.tips ?? hair.color, hair.shine, live), cloth: cloth && clothMaterial(face, live) }),
  }
}

// The meshes of a head, with their build time and triangle count.
export function meshHead(id: PlayerId): Made {
  const have = cache.get(id)
  if (have) return have
  const t = performance.now(), made = (HEADS[id].face.bend ? moulded : sculpted)(id, id.charCodeAt(0) * 31 + id.length)
  const tris = [made.skin, made.eyes, made.hair, made.cloth].reduce((n, g) => n + (g ? g.index!.count / 3 : 0), 0)
  const all = { ...made, ms: performance.now() - t, tris }
  cache.set(id, all)
  return all
}

export function buildHead(id: PlayerId): Head {
  const made = meshHead(id), l = live(), paint = made.paint(l), group = new THREE.Group()
  const put = (g: THREE.BufferGeometry, m: THREE.Material, casts = true) => { const o = new THREE.Mesh(g, m); o.castShadow = casts; o.receiveShadow = true; o.frustumCulled = false; group.add(o); return o }
  put(made.skin, paint.skin).customDepthMaterial = paint.shadow
  put(made.eyes, paint.eyes, false)
  put(made.hair, paint.hair)
  if (made.cloth && paint.cloth) put(made.cloth, paint.cloth)

  // Blinks come every few seconds, sometimes twice; the eyes hop between nearby points.
  let clock = Math.random() * 3, blink = clock + 1 + Math.random() * 3, hop = 0, grit = 0
  const look = new THREE.Vector2(), speed = new THREE.Vector3(), push = new THREE.Vector3()
  const update = (dt: number, motion: THREE.Vector3, effort: number) => {
    dt = Math.min(dt, 0.05); clock += dt
    const b = clock - blink
    l.lid.value = b < 0 ? 0 : b < 0.06 ? b / 0.06 : Math.min(1, Math.max(0, 1 - (b - 0.09) / 0.11))
    if (b > 0.25) blink = clock + (Math.random() < 0.15 ? 0.05 : 1.6 + Math.random() * 3.4)
    if (clock > hop) { hop = clock + 0.5 + Math.random() * 1.8; look.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.2) }
    l.gaze.value.lerp(look, 1 - Math.exp(-dt * 45))
    grit += (Math.min(1, Math.max(0, effort)) - grit) * (1 - Math.exp(-dt * (effort > grit ? 22 : 7)))
    l.grit.value = grit
    // Loose hair is a damped spring that the head drags along.
    push.copy(motion).multiplyScalar(-0.9).addScaledVector(l.sway.value, -190).addScaledVector(speed, -13)
    speed.addScaledVector(push, dt)
    l.sway.value.addScaledVector(speed, dt).clampLength(0, 0.07)
  }
  return { group, skin: HEADS[id].face.skin, neck: paint.neck, update }
}
