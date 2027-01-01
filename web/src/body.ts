// Binds the meshed figure to the rig. Of the packed model only the skeleton is kept,
// and the head when there is no other. Everything is drawn at the standard size;
// `Warp` then moves it, together with the bones, to the player's own proportions,
// so paint positions never change.
import * as THREE from "three"
import { clamp, FINGERS, level, MEET, PART, shape, smooth, type Build, type Shape } from "./mesh"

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

// Blending two bones that are far apart pinches the skin between them, and a turning
// forearm wrings it like a cloth. So each joint gets helpers that go part of the way:
// `~` has half of its bend, `=` all of the bend but none of the turn along the limb,
// and `@`, at the wrist, all of the turn but none of the bend. `1` to `3` spread the
// turn evenly along the limb: that of the hand over the forearm, as its two bones do,
// and that of the upper arm, which a smash turns by a third of a circle, from the
// shoulder down. `^` is for a sleeve, which hangs loosely round the arm: it follows
// small turns and swings back in large ones, so it never has a turn to let go of.
const JOINTS: [string, string, string][] = [["upper_arm", "shoulder", "~=^123"], ["forearm", "upper_arm", "~="], ["hand", "forearm", "~@123"], ["thigh", "hips", "~="], ["shin", "thigh", "~"], ["foot", "shin", "~"]]
interface Helper { bone: THREE.Bone, kind: string }
interface Bend { name: string, child: number, parent: number, at: THREE.Vector3, axis: THREE.Vector3, helpers: Helper[], twist: number, was?: { pose: THREE.Quaternion, swing: THREE.Quaternion } }

class Rig extends THREE.Skeleton {
  private bends: Bend[]
  constructor(bones: THREE.Bone[], rests: Map<string, THREE.Matrix4>) {
    const all = [...bones], inverses = bones.map(b => rests.get(b.name)!.clone().invert()), bends: Bend[] = [], find = (n: string) => bones.findIndex(b => b.name === "DEF-" + n)
    for (const S of ["L", "R"]) for (const [name, up, kinds] of JOINTS) {
      const child = find(name + S), rest = rests.get(bones[child].name)!
      const helpers = [...kinds].map(kind => {
        const bone = new THREE.Bone()
        bone.name = `DEF-${name}${kind}${S}`; all.push(bone); inverses.push(new THREE.Matrix4())
        return { bone, kind }
      })
      bends.push({ name, child, parent: find(up === "hips" ? up : up + S), at: new THREE.Vector3().setFromMatrixPosition(rest), axis: new THREE.Vector3(0, 1, 0).transformDirection(rest), helpers, twist: 0 })
    }
    super(all, inverses)
    this.bends = bends
  }
  private a = new THREE.Matrix4(); private b = new THREE.Matrix4(); private q = new THREE.Quaternion(); private turn = new THREE.Quaternion(); private p = new THREE.Vector3()
  // Runs once a frame, when the renderer has placed the real bones.
  override update() {
    let elbow = 0   // how far the forearm has turned at the elbow, for the hand after it
    for (const joint of this.bends) {
      const { name, child, parent, at, axis, helpers } = joint
      const { a, b, q, turn, p } = this
      a.multiplyMatrices(this.bones[parent].matrixWorld, this.boneInverses[parent])
      b.multiplyMatrices(this.bones[child].matrixWorld, this.boneInverses[child]).premultiply(turnBack.copy(a).invert())
      q.setFromRotationMatrix(b)
      const free = name === "upper_arm"
      if (free) turn.copy(follow(joint, q)).invert().multiply(q); else turn.copy(q)
      const dot = turn.x * axis.x + turn.y * axis.y + turn.z * axis.z, w = turn.w
      turn.set(axis.x * dot, axis.y * dot, axis.z * dot, w)
      if (turn.lengthSq() < 1e-8) turn.identity(); else turn.normalize()
      if (!free) swing.copy(q).multiply(back.copy(turn).invert())
      // An angle comes back within half a turn of zero. Counting on from the last frame
      // keeps the shares of the forearm from jumping when it passes that point.
      const raw = 2 * Math.atan2(dot, w), wrapped = joint.twist = raw + 2 * Math.PI * Math.round((joint.twist - raw) / (2 * Math.PI))
      if (name === "forearm") elbow = wrapped
      // Strokes can turn a limb round and round. Past two thirds of a turn it lets go of
      // a whole one at once: easing it out would wring some part of the skin through half
      // a turn, where it closes to a point, while a jump of a round, plain limb hardly
      // shows. No share of it is ever wrung by more than 60 degrees.
      const before = name === "hand" ? elbow : 0, over = before + wrapped
      if (helpers.length > 3 && Math.abs(over) > Math.PI * 4 / 3) joint.twist -= 2 * Math.PI * Math.round(over / (2 * Math.PI))
      for (const { bone, kind } of helpers) {
        const h = pose
        if (kind > "0" && kind < "4") {
          h.setFromAxisAngle(axis, (before + joint.twist) * Number(kind) / 4 - before)
          if (free) h.premultiply(swing)
        } else if (kind === "^") h.setFromAxisAngle(axis, 0.6 * Math.sin(wrapped)).premultiply(swing)
        else if (kind === "@") h.copy(turn)
        else if (free && kind === "~") {
          // Halfway from the T-pose, by way of the front.
          p.copy(axis).applyQuaternion(q)
          const far = 1 - p.dot(axis)
          point(h, axis, p.add(axis).addScaledVector(ahead(axis), far * 0.6).normalize())
        } else {
          // Knees and ankles are hinges: there the turn is shared like the bend.
          h.copy(helpers.length > 1 ? swing : q)
          if (kind === "~") h.slerp(NONE, 0.5)
          if (helpers[1]?.kind === "@") h.multiply(turn)
        }
        p.copy(at).applyQuaternion(h).negate().add(at)
        bone.matrixWorld.makeRotationFromQuaternion(h).setPosition(p).premultiply(a)
      }
    }
    super.update()
  }
}
const NONE = new THREE.Quaternion(), pose = new THREE.Quaternion(), back = new THREE.Quaternion(), swing = new THREE.Quaternion(), turnBack = new THREE.Matrix4()

// Turns an upper arm from the T-pose to `to` without a turn along itself, by way of a
// point in front. That leaves the turn undefined only up behind the neck, where arms
// seldom point; the shortest way would leave it so straight across the chest.
const FRONT = new THREE.Vector3(0.74, -0.45, 0.50).normalize(), front = new THREE.Vector3(), first = new THREE.Quaternion()
const ahead = (axis: THREE.Vector3) => front.set(FRONT.x * Math.sign(axis.x), FRONT.y, FRONT.z)
const point = (out: THREE.Quaternion, axis: THREE.Vector3, to: THREE.Vector3) => out.setFromUnitVectors(ahead(axis), to).multiply(first.setFromUnitVectors(axis, front))
// The swing of an upper arm. Near that undefined spot `point` spins round, and would
// take the sleeve with it. So the last swing is carried along with the arm, and only
// drawn back to `point` at a rate that keeps to the arm's own.
function follow(joint: Bend, q: THREE.Quaternion): THREE.Quaternion {
  const { axis } = joint, to = limb.copy(axis).applyQuaternion(q)
  point(swing, axis, to)
  const was = joint.was ??= { pose: q.clone(), swing: swing.clone() }
  back.setFromUnitVectors(from.copy(axis).applyQuaternion(was.swing), to)
  was.swing.premultiply(back).normalize()
  back.copy(was.swing).invert().multiply(swing)
  const off = 2 * Math.atan2(back.x * axis.x + back.y * axis.y + back.z * axis.z, back.w), most = 0.12 + 0.5 * was.pose.angleTo(q)
  was.swing.multiply(back.setFromAxisAngle(axis, clamp(off - 2 * Math.PI * Math.round(off / (2 * Math.PI)), -most, most)))
  was.pose.copy(q)
  return swing.copy(was.swing)
}
const limb = new THREE.Vector3(), from = new THREE.Vector3()

type Weights = [string, number][]
// Shares a chain of bones out: at `steps[i]` along the limb bone i gives way to the next.
function along(at: number, names: string[], steps: [number, number][], share: number, S: string, out: Weights) {
  let left = share
  for (let i = names.length - 1; i > 0; i--) { const w = left * smooth(steps[i - 1][0], steps[i - 1][1], at); out.push([names[i] + S, w]); left -= w }
  out.push([names[0] + S, left])
}

const ARM = ["upper_arm~", "upper_arm=", "upper_arm1", "upper_arm2", "upper_arm3", "upper_arm", "forearm~", "forearm=", "hand1", "hand2", "hand3", "hand@", "hand~", "hand"]
const ARM_AT: [number, number][] = [[0, 0], [0.215, 0.265], [0.260, 0.310], [0.305, 0.355], [0.350, 0.402], [0.408, 0.466], [0.466, 0.524], [0.515, 0.570], [0.550, 0.615], [0.600, 0.665], [0.650, 0.714], [0.712, 0.740], [0.740, 0.768]]
const SLEEVE = ["upper_arm=", "upper_arm^"], SLEEVE_AT: [number, number][] = [[0.215, 0.38]]
const LEG = ["thigh~", "thigh=", "thigh", "shin~", "shin", "foot~", "foot"]
const LEG_AT: [number, number][] = [[-0.93, -0.80], [-0.82, -0.62], [-0.592, -0.532], [-0.532, -0.472], [-0.185, -0.138], [-0.138, -0.092]]
const FINGER = ["thumb", "f_index", "f_middle", "f_ring", "f_pinky"]

function handWeights(x: number, y: number, z: number, S: string): Weights {
  const r: Weights = []
  let rest = 1
  // How much each finger holds a point: the nearest one, with a soft change at the webs.
  const far = FINGERS.map(f => {
    const [a, , , b] = f, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], t = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz))
    return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t, z - a[2] - uz * t)
  }), pull = far.map(d => Math.exp(-(d - Math.min(...far)) / 0.0025)), sum = pull.reduce((a, b) => a + b, 0)
  FINGERS.forEach((f, i) => {
    const [a, b, c, d] = f, l = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), at = ((x - a[0]) * (d[0] - a[0]) + (y - a[1]) * (d[1] - a[1]) + (z - a[2]) * (d[2] - a[2])) / l
    const two = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), three = two + Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])
    const own = pull[i] / sum * (i ? smooth(-0.014, 0.012, at) : smooth(-0.012, 0.026, at) * smooth(0.040, 0.016, far[0])), w3 = smooth(three - 0.007, three + 0.007, at), w2 = smooth(two - 0.008, two + 0.008, at)
    if (own < 1e-3) return
    rest -= own
    r.push([`${FINGER[i]}03${S}`, own * w3], [`${FINGER[i]}02${S}`, own * w2 * (1 - w3)], [`${FINGER[i]}01${S}`, own * (1 - w2) * (1 - w3)])
  })
  along(x, ARM.slice(10), ARM_AT.slice(10), rest, S, r)
  return r
}

// How much of the skin under a moulded head goes with the neck at a height, as `level` has it,
// and how much with the head. It bends between the collar, which lies still on the chest, and the jaw.
export function nod(high: number): [number, number] {
  const head = smooth(MEET + 0.050, MEET + 0.090, high)
  return [smooth(MEET + 0.018, MEET + 0.052, high) * (1 - head), head]
}

// Bone weights by place on the T-pose. Skin and cloth that lie together share them, so
// they also move together.
function weights(x: number, y: number, z: number, part: number, woman: boolean, collared: boolean, cut: boolean): Weights {
  const S = x > 0 ? "L" : "R", ax = Math.abs(x), r: Weights = []
  if (part === PART.SHOE || part === PART.SOLE) { const toe = smooth(0.06, 0.13, z); return [["foot" + S, 1 - toe], ["toe" + S, toe]] }
  if (part !== PART.SHORTS && y > 1.2 && ax > 0.30) {
    if (ax > 0.742) return handWeights(ax, y, z, S)
    if (part === PART.SHIRT) along(ax, SLEEVE, SLEEVE_AT, 1, S, r); else along(ax, ARM, ARM_AT, 1, S, r)
    return r
  }
  if (part >= PART.BAND || part === PART.SKIN && y < 1.1) { along(-y, LEG, LEG_AT, 1, S, r); return r }
  // The hips hold cloth down to the crotch, where it goes over to the thighs. The two
  // legs of the shorts part there, each as sure of its thigh as the skin is; a skirt or a shirt is shared out more softly.
  const hold = smooth(1.0, 0.86, y), bend = hold * smooth(0.92, 0.79, y), turn = bend * smooth(0.82, 0.62, y), soft = part === PART.SHORTS ? 0.004 + 0.031 * smooth(0.72, 0.82, y) : 0.07, left = smooth(-soft, soft, x)
  if (part !== PART.SKIN) for (const [s, w] of [["L", left], ["R", 1 - left]] as [string, number][]) r.push(["thigh~" + s, (hold - bend) * w], ["thigh=" + s, (bend - turn) * w], ["thigh" + s, turn * w])
  if (part === PART.SHORTS || part === PART.SKIRT) { r.push(["hips", 1 - hold]); return r }
  // The arm takes over along a slanted line, from the top of the shoulder into the armpit.
  const out = ax - 0.192 + Math.min(0, y - 1.41) * 0.9, arm = smooth(-0.065, 0.030, out), trunk = 1 - arm
  if (arm) { const swing = arm * smooth(-0.010, 0.060, out); r.push(["upper_arm~" + S, arm - swing]); if (part === PART.SHIRT) along(ax, SLEEVE, SLEEVE_AT, swing, S, r); else along(ax, ARM.slice(1, 6), ARM_AT.slice(1, 5), swing, S, r) }
  // Skin that a moulded head's neck runs into stays on the chest with the cloth and the chain;
  // further out it rises with the shoulder as the cloth over it does.
  const nape = cut && part === PART.SKIN, [neck, head] = nape ? nod(level(y, z)) : [0, 0]
  const collar = smooth(0.05, 0.17, ax) * (nape ? smooth(0.095, 0.125, Math.hypot(x, z + 0.03)) : 1) * smooth(1.28, 1.44, y) * 0.75 * trunk, core = (trunk - collar) * (1 - neck - head)
  // Cloth stays on the shoulders while the neck turns inside it; a chain goes with the
  // skin, unless a collar holds it.
  const column = !cut && (part === PART.SKIN || part === PART.CHAIN && !collared) ? smooth(0.092, 0.056, Math.hypot(x, z + 0.028) - Math.max(0, y - 1.46) * 0.3) : 0, high = y - Math.max(0, y - 1.32) * 0.7 * (1 - column)
  // From the lower edge of the modelled head's neck upwards, the skin turns with the head.
  // The neck begins only just below its joint: chest that followed it would swing out
  // over the collar when the head tips back.
  const edge = woman ? 1.499 : 1.516, steps = [[0.93, 1.05], [1.05, 1.18], [1.18, 1.32], [edge - 0.090, edge - 0.040], [edge - 0.040, edge]], names = ["hips", "spine001", "spine002", "spine003", "neck", "head"]
  if (nape) r.push(["neck", neck], ["head", head])
  r.push(["shoulder" + S, collar])
  for (let i = 0; i < names.length; i++) {
    const rise = i ? smooth(steps[i - 1][0], steps[i - 1][1], high) : 1, fall = i < steps.length ? 1 - smooth(steps[i][0], steps[i][1], high) : 1
    r.push([names[i], (1 - hold) * core * Math.min(rise, fall)])
  }
  return r
}

// The four strongest, less what the fifth has: dropping it outright would show as a seam.
function four(all: Weights): Weights {
  const w = all.filter(a => a[1] > 1e-3).sort((a, b) => b[1] - a[1]), cut = w[4]?.[1] ?? 0, kept = w.slice(0, 4).map(([n, v]): [string, number] => [n, v - cut]), sum = kept.reduce((a, b) => a + b[1], 0)
  return kept.map(([n, v]) => [n, v / sum])
}

// Replaces the model's meshes with one skinned mesh and returns it. `rests` are
// the bones' rest places after the warp. Without `face` the model's head goes too.
export function buildBody(model: THREE.Object3D, of: Shape, warp: Warp, rests: Map<string, THREE.Matrix4>, face: boolean): THREE.SkinnedMesh {
  const old: THREE.SkinnedMesh[] = []
  model.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) old.push(o as THREE.SkinnedMesh) })
  const made = shape(of), bones = old[0].skeleton.bones, { hem, shorts, skirt, sleeve, dress, wide, polo } = of.cut, rig = new Rig(bones, rests)
  const pos = [...made.pos], nor = [...made.nor], part = [...made.part], index = [...made.index], si: number[] = [], sw: number[] = [], loose: number[] = []
  const bone = new Map(rig.bones.map((b, i) => [b.name.replace("DEF-", ""), i]))
  for (let i = 0; i < part.length; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1]
    const w = four(weights(x, y, pos[i * 3 + 2], part[i], of.build.bust > 0, polo, !!of.build.cut))
    for (let k = 0; k < 4; k++) { si.push(w[k] ? bone.get(w[k][0])! : 0); sw.push(w[k] ? w[k][1] : 0) }
    loose.push(part[i] === PART.SHIRT ? dress ? smooth(1.0, skirt, y) * 1.2 : Math.max(smooth(hem + 0.35, hem + 0.05, y), sleeve < 0.2 ? 0 : smooth(sleeve - 0.105, sleeve, Math.abs(x)) * 0.35)
      : part[i] === PART.SHORTS ? smooth(shorts + 0.21, shorts, y) * (wide < 0.8 ? 0 : skirt ? 0.2 : 0.8) : part[i] === PART.SKIRT ? smooth(0.94, skirt, y) * 1.5 : 0)
  }
  // Keep the triangles of the head if there is no other.
  if (face) for (const m of old) {
    const A = m.geometry.attributes, idx = m.geometry.index!, map = new Map<number, number>()
    const keep = (i: number) => {
      let b = 0, best = -1
      for (let k = 0; k < 4; k++) { const w = A.skinWeight.getComponent(i, k); if (w > best) { best = w; b = A.skinIndex.getComponent(i, k) } }
      return m.skeleton.bones[b].name === "DEF-head"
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
  body.bind(rig, old[0].bindMatrix)
  for (const m of old) m.removeFromParent()
  return body
}
