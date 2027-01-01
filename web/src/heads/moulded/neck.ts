// Where a head meets its body. The neck that shows is the head's own, from the jaw
// down; under the collar it runs onto the body's skin, and it bends with the body's bones.
import * as THREE from "three"
import { MEET, level, skinOf, sunk } from "../../mesh"
import { nod } from "../../body"
import { OUTFITS, seat } from "../../outfits"
import type { PlayerId } from "../../roster"
import { smooth, type V3 } from "../sculpt"

// The head bone at rest. Warping a body for its player never moves it.
const JOINT: V3 = [0, 1.5687, 0.0051]

export interface Trunk {
  // Moves a point of the neck, in the head's millimetres, onto the skin below as far as it
  // has to. Returns how far that is, 0 to 1, and leaves the slope of the skin in `nor`.
  settle(p: V3, nor: V3): number
  // The next point down along the skin, and how far is left to go.
  down(p: V3, by: number): void
  left(p: V3): number
  // How much of a point hangs from the neck and from the chest instead of the head, and `settle`'s share.
  hang(p: V3): V3
}

export function trunk(id: PlayerId): Trunk {
  const { build, cut, neck, bands } = OUTFITS[id], far = skinOf({ build, cut, v: neck.v, bands }), { k, drop } = seat(id), e = 0.002
  const out = (p: V3): V3 => [JOINT[0] + k * p[0] / 1000, JOINT[1] + k * (1.7 + p[1] / 1000 - JOINT[1] - drop), JOINT[2] + k * (p[2] / 1000 - JOINT[2])]
  const back = (q: V3, p: V3) => { p[0] = q[0] / k * 1000; p[1] = ((q[1] - JOINT[1]) / k + JOINT[1] + drop - 1.7) * 1000; p[2] = ((q[2] - JOINT[2]) / k + JOINT[2]) * 1000 }
  const slope = ([x, y, z]: V3, n: V3) => { n[0] = far(x + e, y, z) - far(x - e, y, z); n[1] = far(x, y + e, z) - far(x, y - e, z); n[2] = far(x, y, z + e) - far(x, y, z - e); const l = Math.hypot(...n) || 1; for (let c = 0; c < 3; c++) n[c] /= l; return l / 2 / e }
  // What stands out from the skin below, as the shoulders this neck came with do, is taken in from higher up.
  const share = (q: V3, d: number) => smooth(MEET + 0.080 + 0.011 * smooth(0, 0.006, d), MEET + 0.034, level(q[1], q[2]))
  // A hair above the skin of the body, so that only one of them shows. Its last edge dips under the skin, as the edge of the body's own neck dips under this one.
  const onto = (q: V3, n: V3, s: number) => {
    for (let i = 0; i < 7; i++) { const steep = slope(q, n), d = (far(...q) / steep + sunk(2 * MEET - 0.006 - level(q[1], q[2])) * 1.1 - 0.0008) * (i ? 1 : s); if (i && s < 1) break; for (let c = 0; c < 3; c++) q[c] -= n[c] * d }
  }
  return {
    settle(p, nor) { const q = out(p), s = share(q, far(...q)); if (s) { onto(q, nor, s); back(q, p) } return s },
    down(p, by) { const q = out(p), n: V3 = [0, 0, 0]; slope(q, n); const t = [n[1] * n[0], n[1] * n[1] - 1, n[1] * n[2]], l = Math.hypot(...t) || 1; for (let c = 0; c < 3; c++) q[c] += t[c] / l * by; back(q, p) },
    left(p) { const q = out(p); return Math.max(0, level(q[1], q[2]) - MEET + 0.020) },
    hang(p) { const q = out(p), [neck, head] = nod(level(q[1], q[2])); return [neck, 1 - neck - head, share(q, 0)] },
  }
}

// How the neck's two lower bones move a point of a head that hangs from the head bone at rest:
// its own place in `seat`, carried by the bone, seen from the head bone as it is now.
export class Hang {
  private put = new THREE.Matrix4(); private take = new THREE.Matrix4(); private free = new THREE.Matrix4(); private m = new THREE.Matrix4()
  /** Where the neck and the chest carry a point, the way back from the chest, and the height above the collar, in body lengths up the head's own y. */
  readonly uniforms = { uNeck: { value: new THREE.Matrix4() }, uChest: { value: new THREE.Matrix4() }, uFree: { value: new THREE.Matrix4() }, uCollar: { value: new THREE.Vector4() } }
  constructor(id: PlayerId) {
    const { k, drop } = seat(id), [x, y, z] = JOINT
    this.put.makeTranslation(x, y, z).scale(new THREE.Vector3(k, k, k)).multiply(this.m.makeTranslation(-x, -y - drop, -z)); this.take.copy(this.put).invert()
    this.uniforms.uCollar.value.set(0, 1, 0.34, 1 / k * (y * (1 - k) - k * drop + 0.34 * (z * (1 - k) + 0.03) - MEET - 0.022))
  }
  /** Takes how far the bones of the head, the neck and the chest have moved since rest. */
  bend(head: THREE.Matrix4, neck: THREE.Matrix4, chest: THREE.Matrix4) {
    const { uNeck, uChest, uFree } = this.uniforms
    this.free.copy(head).invert()
    for (const [out, bone] of [[uNeck.value, neck], [uChest.value, chest]] as const) out.copy(this.take).multiply(this.free).multiply(bone).multiply(this.put)
    uFree.value.copy(uChest.value).invert()
  }
}
