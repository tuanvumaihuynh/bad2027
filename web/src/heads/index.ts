// Sculpted heads of the players. A head is meshed once and cached; each copy has
// its own blink, gaze, clench and hair swing.
import * as THREE from "three"
import type { PlayerId } from "../roster"
import { PAINTED, eyeGeometry, loadBase, mould, skinGeometry, skull, type Mould } from "./base"
import { HEADS } from "./data"
import { clothGeometry, hairGeometry, scalp } from "./hair"
import { Hang, seat, trunk } from "./neck"
import { eyeMaterial, hairMaterial, clothMaterial, live, skinMaterial, skinShadow, type Live } from "./paint"

export interface Head { group: THREE.Group, skin: string, update(dt: number, motion: THREE.Vector3, effort: number): void
  // How far the head, the neck and the chest have moved since rest.
  hung: Live
  bend(head: THREE.Matrix4, neck: THREE.Matrix4, chest: THREE.Matrix4): void }

interface Made { mould: Mould, skin: THREE.BufferGeometry, eyes: THREE.BufferGeometry, hair: THREE.BufferGeometry, cloth: THREE.BufferGeometry | null, ms: number, tris: number }
const cache = new Map<PlayerId, Made>()

export { loadBase, seat }

// The meshes of a head, with their build time and triangle count.
export function meshHead(id: PlayerId, bald = false): Made {
  const have = !bald && cache.get(id)
  if (have) return have
  const t = performance.now(), { face, hair } = HEADS[id], m = mould(face), l = skull(m), cap = scalp(l, hair)
  const skin = skinGeometry(m, cap.over, cap.thick, bald, trunk(id)), eyes = eyeGeometry(m), locks = hairGeometry(l, hair, id.charCodeAt(0) * 31 + id.length), cloth = clothGeometry(l, hair)
  const tris = [skin, eyes, locks, cloth].reduce((n, g) => n + (g ? g.index!.count / 3 : 0), 0)
  const made = { mould: m, skin, eyes, hair: locks, cloth, ms: performance.now() - t, tris }
  if (!bald) cache.set(id, made)
  return made
}

// `hand` is -1 for a left-hander, whose body is a mirrored one.
export function buildHead(id: PlayerId, bald = false, hand = 1): Head {
  const { face, hair } = HEADS[id], made = meshHead(id, bald), m = made.mould, l = live(), group = new THREE.Group()
  const put = (g: THREE.BufferGeometry, m: THREE.Material, casts = true) => { const o = new THREE.Mesh(g, m); o.castShadow = casts; o.receiveShadow = true; o.frustumCulled = false; group.add(o); return o }
  put(made.skin, skinMaterial({ ...face, ...PAINTED }, hair.color, hair.fade, hair.buzz ?? 0.99, l)).customDepthMaterial = skinShadow(l)
  put(made.eyes, eyeMaterial({ ...face, ...m.open }, l, [m.eye[0], m.eye[1] - m.open.eyeY + 22]), false)
  if (!bald) put(made.hair, hairMaterial(face, hair.color, hair.tips ?? hair.color, hair.shine, l))
  if (made.cloth && !bald) put(made.cloth, clothMaterial(face, l))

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
  const hang = new Hang(id, hand)
  l.collar.value.copy(hang.collar)
  return { group, skin: face.skin, update, hung: l, bend(head, neck, chest) { hang.set(l.neck.value, head, neck); hang.set(l.chest.value, head, chest); l.free.value.copy(l.chest.value).invert() } }
}
