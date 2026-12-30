// Binds the meshed figure to the rig. Only the head and hands of the packed model
// are kept. Everything is drawn at the standard size; `Warp` then moves it, together
// with the bones, to the player's own proportions, so paint positions never change.
import * as THREE from "three"
import { clamp, PART, shape, smooth, type Build, type Shape } from "./mesh"

// Moves rest positions to the player's proportions. Legs gain length from the
// trunk, so the head stays where it is.
export class Warp {
  readonly stretch: number   // how much longer the leg bones are
  private hand: number
  constructor(readonly b: Build) {
    this.stretch = 1 + b.legs / 0.828
    this.hand = b.shoulders + 0.547 * (b.arms - 1)
  }
  private rise(y: number) { return this.b.legs * (y < 0.932 ? clamp((y - 0.104) / 0.828) : clamp((1.488 - y) / 0.556)) }
  move(p: THREE.Vector3): THREE.Vector3 {
    const b = this.b, ax = Math.abs(p.x), limb = smooth(0.10, 0.19, ax) * smooth(1.2, 1.36, p.y)
    p.y += this.rise(p.y) * (1 - limb) + this.rise(1.441) * limb
    p.x += Math.sign(p.x) * limb * (ax < 0.192 ? b.shoulders : Math.min(b.shoulders + (ax - 0.192) * (b.arms - 1), Math.max(b.shoulders, this.hand), ax > 0.739 ? this.hand : 9))
    return p
  }
}

// Bone weights by place on the T-pose.
function weights(x: number, y: number, z: number, part: number, skirt: number): [string, number][] {
  const S = x > 0 ? "L" : "R", ax = Math.abs(x)
  if (part === PART.SHOE || part === PART.SOLE) { const toe = smooth(0.06, 0.13, z); return [["foot" + S, 1 - toe], ["toe" + S, toe]] }
  if (part >= PART.BAND && y > 1) { const fore = smooth(0.415, 0.515, ax); return [["upper_arm" + S, 1 - fore], ["forearm" + S, fore]] }
  if (part === PART.CHAIN || part === PART.COLLAR) return [["spine003", 0.55], ["neck", 0.45]]
  const limb = part >= PART.BAND || part === PART.SKIN && ax < 0.2 && y < 0.95, skirted = part === PART.SKIRT
  if (limb || part === PART.SHORTS || skirted) {
    const shin = smooth(0.585, 0.475, y), foot = smooth(0.13, 0.085, y), left = limb ? +(x > 0) : skirted ? smooth(-0.09, 0.09, x) : smooth(-0.035, 0.035, x)
    // A skirt hangs from the hips and gives way to the thighs.
    const leg = limb ? 1 : skirted ? smooth(0.98, skirt + 0.03, y) * 0.94 : smooth(1.0, 0.80, y)
    const own = (s: string, w: number): [string, number][] => skirted ? [["thigh" + s, w]] : [["thigh" + s, w * (1 - shin)], ["shin" + s, w * shin * (1 - foot)], ["foot" + s, w * foot]]
    return [["hips", 1 - leg], ...own("L", leg * left), ...own("R", leg * (1 - left))]
  }
  const arm = smooth(0.125, 0.255, ax) * smooth(1.22, 1.38, y), fore = smooth(0.415, 0.515, ax), trunk = 1 - arm
  const collar = smooth(0.05, 0.17, ax) * smooth(1.28, 1.44, y) * 0.75 * trunk, core = trunk - collar
  const up = [0.93, 1.05, 1.18, 1.32, 1.52, 1.61], names = ["hips", "spine001", "spine002", "spine003", "neck", "head"]
  const r: [string, number][] = [["upper_arm" + S, arm * (1 - fore)], ["forearm" + S, arm * fore], ["shoulder" + S, collar]]
  // The hem rides on the thighs a little, so a lunge does not push through it.
  const ride = part === PART.SHIRT ? smooth(1.0, 0.82, y) * 0.6 : 0, left = smooth(-0.05, 0.05, x)
  if (ride) r.push(["thighL", ride * left], ["thighR", ride * (1 - left)])
  for (let i = 0; i < up.length; i++) {
    const rise = i ? smooth(up[i - 1], up[i], y) : 1, fall = i < up.length - 1 ? 1 - smooth(up[i], up[i + 1], y) : 1
    r.push([names[i], (1 - ride) * core * Math.min(rise, fall)])
  }
  return r
}

// Replaces the model's meshes with one skinned mesh and returns it. `rests` are
// the bones' rest places after the warp. Without `face` the model's head goes too.
export function buildBody(model: THREE.Object3D, of: Shape, warp: Warp, rests: Map<string, THREE.Matrix4>, face: boolean): THREE.SkinnedMesh {
  const old: THREE.SkinnedMesh[] = []
  model.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) old.push(o as THREE.SkinnedMesh) })
  const made = shape(of), bones = old[0].skeleton.bones, { hem, shorts, skirt, sleeve } = of.cut
  const pos = [...made.pos], nor = [...made.nor], part = [...made.part], index = [...made.index], si: number[] = [], sw: number[] = [], loose: number[] = []
  const bone = new Map(bones.map((b, i) => [b.name.replace("DEF-", ""), i]))
  for (let i = 0; i < part.length; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1]
    const w = weights(x, y, pos[i * 3 + 2], part[i], skirt).filter(a => a[1] > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((a, b) => a + b[1], 0)
    for (let k = 0; k < 4; k++) { si.push(w[k] ? bone.get(w[k][0])! : 0); sw.push(w[k] ? w[k][1] / sum : 0) }
    loose.push(part[i] === PART.SHIRT ? Math.max(smooth(hem + 0.35, hem + 0.05, y), sleeve < 0.2 ? 0 : smooth(sleeve - 0.105, sleeve, Math.abs(x)) * 0.35)
      : part[i] === PART.SHORTS ? smooth(shorts + 0.21, shorts, y) * (skirt ? 0.2 : 0.8) : part[i] === PART.SKIRT ? smooth(0.94, skirt, y) * 1.5 : 0)
  }
  // Keep the triangles that belong to the hands, and to the head if there is no other.
  const kept = face ? /^DEF-(head|hand|f_|thumb|palm)/ : /^DEF-(hand|f_|thumb|palm)/
  for (const m of old) {
    const A = m.geometry.attributes, idx = m.geometry.index!, map = new Map<number, number>()
    const keep = (i: number) => {
      let b = 0, best = -1
      for (let k = 0; k < 4; k++) { const w = A.skinWeight.getComponent(i, k); if (w > best) { best = w; b = A.skinIndex.getComponent(i, k) } }
      return kept.test(m.skeleton.bones[b].name)
    }
    for (let t = 0; t < idx.count; t += 3) {
      const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
      if (!tri.every(keep)) continue
      for (const i of tri) {
        if (!map.has(i)) {
          map.set(i, part.length)
          pos.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)); nor.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i))
          part.push(PART.MODEL); loose.push(0)
          for (let k = 0; k < 4; k++) { si.push(bone.get(m.skeleton.bones[A.skinIndex.getComponent(i, k)].name.replace("DEF-", ""))!); sw.push(A.skinWeight.getComponent(i, k)) }
        }
        index.push(map.get(i)!)
      }
    }
  }
  const own = new Float32Array(pos.length), v = new THREE.Vector3()
  for (let i = 0; i < pos.length; i += 3) warp.move(v.fromArray(pos, i)).toArray(own, i)
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.BufferAttribute(own, 3))
  g.setAttribute("paint", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute("part", new THREE.Float32BufferAttribute(part, 1))
  g.setAttribute("loose", new THREE.Float32BufferAttribute(loose, 1))
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4))
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4))
  g.setIndex(index)
  const body = new THREE.SkinnedMesh(g, old[0].material)
  old[0].parent!.add(body)
  body.bind(new THREE.Skeleton(bones, bones.map(b => rests.get(b.name)!.clone().invert())), old[0].bindMatrix)
  for (const m of old) m.removeFromParent()
  return body
}
