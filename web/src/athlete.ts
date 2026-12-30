// One player on screen: a skinned body posed from scratch every frame.
// The stroke poses say where the hands, racket and trunk go; two-bone IK
// solves the limbs, and a step planner keeps the feet planted on the floor.
import * as THREE from "three"
import { blendOut, clone, keysFor, LOADED, BACK_LOADED, MANNERS, mix, PLAIN, prepFor, READY, sample, serveStance, type Key, type Manner, type V3 } from "./poses"
import { PHASE, STROKES, type PlayerState, type Sim } from "./sim"
import { Warp } from "./body"
import { buildHead, type Head } from "./heads"
import { dress } from "./kit"
import { OUTFITS, plain, type Kit } from "./outfits"
import { makeRacket, SWEET } from "./racket"
import { PLAYERS, type PlayerId, type RacketId } from "./roster"

const V = THREE.Vector3, Q = THREE.Quaternion
type Vec = THREE.Vector3
type Quat = THREE.Quaternion
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1)
const rad = Math.PI / 180
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt)
const fromAuthor = (out: Vec, v: V3) => out.set(-v[0], v[1], v[2])

const basis = new THREE.Matrix4(), bx = new V(), by = new V(), bz = new V()
// Rotation whose Y axis is `dir` and whose Z axis leans towards `pole`.
function frame(out: Quat, dir: Vec, pole: Vec): Quat {
  by.copy(dir).normalize()
  bx.crossVectors(by, pole)
  if (bx.lengthSq() < 1e-8) bx.crossVectors(by, Math.abs(by.y) < 0.9 ? Y : X)
  bx.normalize()
  bz.crossVectors(bx, by)
  return out.setFromRotationMatrix(basis.makeBasis(bx, by, bz))
}

// Turns `last` towards `want` about `axis` instead of jumping to it. A weak
// `want` (nearly along the axis) has little say, so limbs cannot flip.
function steer(want: Vec, last: Vec, axis: Vec, ease: number) {
  const say = Math.min(1, want.length() * 2.5) * ease
  if (want.lengthSq() > 1e-9) want.normalize()
  const old = new V().copy(last).addScaledVector(axis, -last.dot(axis))
  if (old.lengthSq() < 1e-4) return
  old.normalize()
  const angle = Math.atan2(new V().crossVectors(old, want).dot(axis), old.dot(want))
  want.copy(old).applyAxisAngle(axis, clamp(angle * say, -0.35, 0.35))
}

export interface Joint { bone: THREE.Bone, parent: Joint | null, len: Vec, rest: Quat, restPos: Vec, q: Quat, p: Vec, local: Quat }

export interface Foot { pos: Vec, yaw: number, t: number, dur: number, goal: Vec, lift: number, side: number, air: Vec, pitch: number, drag: boolean }

export interface Scene { phase: number, serving: boolean, incoming: boolean, highFor: number, opponentContact: number, shuttle: Vec, won: number, reach: number, reachIn: number, back?: number }

// What player i needs to know about the match to pick a pose.
export function sceneFor(sim: Pick<Sim, "m" | "players" | "shuttle">, i: 0 | 1): Scene {
  const m = sim.m, o = sim.players[1 - i], s = sim.shuttle, live = m.phase === PHASE.RALLY, incoming = live && m.hitter !== i
  const high = ["clear", "lift", "serveHigh"].includes(STROKES[m.last_stroke])
  return {
    phase: m.phase, serving: m.phase === PHASE.SERVE && m.server === i, incoming,
    highFor: incoming && high && s.y > 1.9 && Math.abs(m.land_z) > 3 ? 1 : 0,
    opponentContact: live && o.stroke > 0 ? o.t - o.lead : 1,
    shuttle: new V(s.x, s.y, s.z), won: m.winner === i ? 1 : 0, ...(incoming ? passing(s, sim.players[i], i) : { reach: 0, reachIn: 9 }),
  }
}

// Where a low shuttle will pass this player: metres to the right, and when.
function passing(b: Sim["shuttle"], p: PlayerState, i: number) {
  const sd = i === 0 ? 1 : -1, h = 0.02
  let { x, y, z, vx, vy, vz } = b
  for (let t = 0; t < 0.5 && y > 0.15; t += h) {
    if ((z - p.z) * sd > -0.6) return y < 1.75 && vz * sd > 0 ? { reach: (x - p.x) * sd, reachIn: t } : { reach: 0, reachIn: 9 }
    const drag = 9.81 * Math.hypot(vx, vy, vz) / 46.2
    vx -= vx * drag * h; vy -= (9.81 + vy * drag) * h; vz -= vz * drag * h
    x += vx * h; y += vy * h; z += vz * h
  }
  return { reach: 0, reachIn: 9 }
}

export class Athlete {
  readonly root = new THREE.Group()
  readonly racket: THREE.Group
  readonly id: PlayerId | null
  readonly head = new V()
  readonly racketHead = new V()
  readonly racketNeck = new V()
  private j = new Map<string, Joint>()
  readonly feet: Foot[]
  private pose = clone(READY)
  private stroke = clone(READY)
  private pelvis = new V(0, 0.8, 0)
  private look = new V(0, 1.5, 4)
  private secondary = new V(0, 1, 0)
  private sway: Vec          // how far loose cloth trails the body
  private swayV = new V()
  private lastV = new V()
  private free = fromAuthor(new V(), READY.off)
  private bends = new Map<string, Vec>()   // last bend direction of each limb
  private ease = 1
  private roll = 0
  private gaze = { yaw: 0, pitch: 0 }
  private source = 0       // which swing drives the pose; 0 when none
  private swingT = 0
  private offset = clone(READY)
  private offsetT = 1
  private offsetFor = 0.15
  private wasHit = false
  private prep = 0
  private prepSide = 1
  private loaded = 0
  private turn = 0
  private away = clone(LOADED)
  private weight = 0
  private idle = clone(READY)
  private sinkV = 0
  private sink = 0
  private time = Math.random() * 10
  private wasUp = false
  private flying = false
  private footBase: number
  private leg: [number, number]
  private arm: [number, number]
  // The figure is posed at the standard 1.84 m and scaled as a whole, mirrored
  // for a left-hander; lengths and speeds from the match are brought into that frame.
  private size = 1
  private hand: 1 | -1 = 1
  private sweet: number    // grip to sweet spot, on the standard figure
  private hips: number     // height of the hips when standing
  private manner: Manner
  private bust: Head | null = null
  private lastHead = new V(); private lastHeadV = new V(); private pushHead = new V()
  private calmT = 0
  private fist = 0
  private toWrist = new V()  // from the grip to the wrist, as last solved
  private hop = 0          // how far a short player leaves the floor to reach

  constructor(model: THREE.Object3D, look: PlayerId | Kit, private facing: 0 | 1, racket?: RacketId) {
    this.id = typeof look === "string" ? look : null
    const info = this.id ? PLAYERS[this.id] : null, outfit = typeof look === "string" ? OUTFITS[look] : plain(look), warp = new Warp(outfit.build)
    this.manner = this.id ? MANNERS[this.id] : PLAIN
    if (info) { this.size = info.height / 1.84; this.hand = info.hand === "left" ? -1 : 1 }
    this.sweet = SWEET / this.size
    this.hips = 0.93 + outfit.build.legs
    this.racket = racket || info ? makeRacket(racket ?? info!.racket) : makeRacket((look as Kit).racket)
    // The racket keeps its real size, and its lettering, whoever holds it.
    this.racket.scale.set(this.hand / this.size, 1 / this.size, 1 / this.size)
    this.root.add(model)
    model.updateWorldMatrix(true, true)
    const inv = this.root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), s = new V(), rests = new Map<string, THREE.Matrix4>()
    model.traverse(o => {
      if (!(o as THREE.Bone).isBone) return
      const bone = o as THREE.Bone, q = new Q(), p = new V(), n = bone.name
      m.multiplyMatrices(inv, bone.matrixWorld).decompose(p, q, s)
      const parent = bone.parent ? this.j.get(bone.parent.name) ?? null : null, len = bone.position.clone()
      // Limb bones change along their own length, the trunk with the warp.
      if (/DEF-(forearm|hand)[LR]/.test(n)) len.multiplyScalar(outfit.build.arms)
      else if (/DEF-(shin|foot)[LR]/.test(n)) len.multiplyScalar(warp.stretch)
      else if (parent && /DEF-(spine|neck|head|shoulder|upper_arm|thigh)/.test(n)) len.copy(warp.move(p.clone())).sub(parent.restPos).applyQuaternion(parent.rest.clone().invert())
      else if (/DEF-hips/.test(n)) len.copy(warp.move(p.clone())).sub(parent?.restPos ?? p.clone().set(0, 0, 0)).applyQuaternion((parent?.rest ?? new Q()).clone().invert())
      if (parent) p.copy(len).applyQuaternion(parent.rest).add(parent.restPos)
      bone.position.copy(len)
      this.j.set(n, { bone, parent, len, rest: q, restPos: p, q: q.clone(), p: p.clone(), local: bone.quaternion.clone() })
      rests.set(n, new THREE.Matrix4().compose(p, q, new V(1, 1, 1)))
    })
    const d = (a: string, b: string) => this.g(a).restPos.distanceTo(this.g(b).restPos)
    this.arm = [d("upper_armR", "forearmR"), d("forearmR", "handR")]
    this.leg = [d("thighR", "shinR"), d("shinR", "footR")]
    this.footBase = this.g("footR").restPos.y
    this.feet = [1, -1].map(side => ({ pos: new V(), yaw: 0, t: -1, dur: 0.2, goal: new V(), lift: 0, side, air: new V(side * 0.14, 0.1, 0), pitch: 0, drag: false }))
    this.curl("L", 0.42)
    this.curl("R", 1.18)
    const hj = this.g("head"), dressed = dress(model, hj.bone, hj.rest, hj.restPos, outfit, warp, rests, this.hand < 0, !this.id)
    this.sway = dressed.sway
    if (this.id) {
      this.bust = buildHead(this.id)
      dressed.skin.set(this.bust.skin)
      this.bust.group.position.copy(hj.restPos).negate()
      dressed.head.add(this.bust.group)
      // Heads vary less than bodies do, and are a little larger than life so a face
      // still reads from the far court. A left-hander's face is not mirrored.
      const k = info!.sex === "m" ? 1.12 * (1 + 1 / this.size) / 2 : 1.09 / this.size
      this.bust.group.position.y -= info!.sex === "m" ? 0.036 : 0.046
      dressed.head.scale.set(k * this.hand, k, k)
    }
    this.root.add(this.racket)
    this.root.rotation.y = facing === 0 ? Math.PI : 0
    this.root.scale.set(this.size * this.hand, this.size, this.size)
  }

  // GLTFLoader drops the dots from "DEF-hand.R".
  g(name: string): Joint {
    const j = this.j.get("DEF-" + name) ?? this.j.get(name)
    if (!j) throw new Error(`No bone ${name}: ${[...this.j.keys()].join(" ")}`)
    return j
  }

  private curl(side: "L" | "R", amount: number) {
    const axis = new V(0, 0, side === "R" ? 1 : -1)
    for (const f of ["index", "middle", "ring", "pinky"]) for (const n of [1, 2, 3]) {
      const j = this.g(`f_${f}0${n}${side}`)
      const spread = side === "R" ? (f === "index" ? 0.86 : 1) : 0.8 + (f === "pinky" ? 0.3 : 0)
      j.bone.quaternion.copy(j.local).multiply(new Q().setFromAxisAngle(axis.clone().applyQuaternion(j.rest.clone().invert()), amount * spread * (n === 1 ? 0.85 : 1)))
    }
    if (side === "R") this.wrapThumb()
  }

  // Bends the thumb until its tip lies on the handle, next to the first finger.
  private wrapThumb() {
    const js = [1, 2, 3].map(n => this.g(`thumb0${n}R`)), p = js.map(j => j.restPos.clone()), q = js.map(j => j.rest.clone())
    p.push(new V(0, 0.026, 0).applyQuaternion(js[2].rest).add(js[2].restPos))
    const along = new V(-0.62, 0, 0.785).normalize()
    const goal = new V(-0.085, -0.028, 0.012).add(this.g("handR").restPos).addScaledVector(along, 0.048).add(new V(-0.006, -0.023, -0.004))
    for (let pass = 0; pass < 12; pass++) for (const i of [2, 1, 0]) {
      const turn = new Q().setFromUnitVectors(p[3].clone().sub(p[i]).normalize(), goal.clone().sub(p[i]).normalize())
      turn.slerp(new Q(), i === 0 ? 0.6 : 0.3)
      for (let k = i; k < 3; k++) q[k].premultiply(turn)
      for (let k = i + 1; k < 4; k++) p[k].sub(p[i]).applyQuaternion(turn).add(p[i])
    }
    js.forEach((j, i) => j.bone.quaternion.copy(i ? q[i - 1] : j.parent!.rest).invert().multiply(q[i]))
  }

  // Places a joint from its parent and gives it a model-space rotation.
  private put(name: string, q: Quat): Joint {
    const j = this.g(name)
    if (j.parent) j.p.copy(j.len).applyQuaternion(j.parent.q).add(j.parent.p)
    j.q.copy(q)
    j.bone.quaternion.copy(j.parent ? j.parent.q : j.rest).invert().multiply(q)
    return j
  }

  private toLocal(out: Vec, world: Vec): Vec {
    const s = (this.facing === 0 ? -1 : 1) / this.size
    return out.set((world.x - this.root.position.x) * s * this.hand, (world.y - this.root.position.y) / this.size, (world.z - this.root.position.z) * s)
  }
  // Only x and z: feet keep their height in the player's own frame.
  private toWorld(out: Vec, x: number, y: number, z: number): Vec {
    const s = (this.facing === 0 ? -1 : 1) * this.size
    return out.set(this.root.position.x + x * s * this.hand, y, this.root.position.z + z * s)
  }

  place(x: number, z: number) {
    this.root.position.set(x, 0, z)
    for (const f of this.feet) { this.toWorld(f.pos, f.side * 0.24, 0, 0); f.t = -1 }
  }

  private t1 = new V(); private t2 = new V(); private t3 = new V(); private t4 = new V(); private t5 = new V()
  private q1 = new Q(); private q2 = new Q(); private q3 = new Q(); private q4 = new Q()

  // `ahead` is how far the frame lies past the last simulated step.
  update(dt: number, now0: PlayerState, sc: Scene, ahead = 0) {
    // Speeds are differences over dt, so an empty frame would break the pose.
    if (dt <= 0) return
    const p = ahead > 0 ? { ...now0 } : now0
    if (ahead > 0) {
      p.x += p.vx * ahead; p.z += p.vz * ahead
      if (p.y > 0) p.y = Math.max(0.002, p.y + p.vy * ahead)
      // Contact is drawn when the match says so, never before.
      if (p.stroke > 0) p.t = p.hit > 0.5 ? p.t + ahead : Math.max(p.t, Math.min(p.t + ahead, p.lead - 0.001))
    }
    this.time += dt
    const s = (this.facing === 0 ? -1 : 1) / this.size, stance = this.manner.ready
    this.root.position.set(p.x, Math.max(0, p.y), p.z)
    const vx = p.vx * s * this.hand, vz = p.vz * s, tall = (p.cy - Math.max(0, p.y)) / this.size, speed = Math.hypot(vx, vz), up = p.y > 0.001
    const name = STROKES[p.stroke], swinging = p.stroke > 0
    // The frame in which contact happens shows the contact itself.
    const now = swinging && p.hit > 0.5 && !this.wasHit
    const t = now ? 0 : p.t - p.lead
    this.wasHit = swinging && p.hit > 0.5
    this.ease = 1 - Math.exp(-24 * dt)

    // Cloth is a soft spring pushed by the body's speed and changes of speed.
    const pushX = clamp(-vx * 0.007 - (vx - this.lastV.x) / dt * 0.0006, -0.05, 0.05), pushZ = clamp(-vz * 0.007 - (vz - this.lastV.z) / dt * 0.0006, -0.05, 0.05)
    this.lastV.set(vx, 0, vz)
    this.swayV.x += ((pushX - this.sway.x) * 260 - this.swayV.x * 13) * dt
    this.swayV.z += ((pushZ - this.sway.z) * 260 - this.swayV.z * 13) * dt
    this.swayV.y += ((clamp(-p.vy * 0.012, -0.03, 0.045) - this.sway.y) * 260 - this.swayV.y * 13) * dt
    this.sway.addScaledVector(this.swayV, dt)

    // ---- Which pose ----
    const wantLoad = sc.incoming && !swinging ? sc.highFor : 0
    this.loaded = damp(this.loaded, wantLoad, 9, dt)
    const pose = this.pose
    this.turn = damp(this.turn, sc.back ?? 0, 13, dt)
    if (this.turn > 0.01) mix(pose, stance, mix(this.away, LOADED, BACK_LOADED, this.turn), this.loaded)
    else mix(pose, stance, LOADED, this.loaded)
    if (sc.phase === PHASE.SERVE && sc.serving && !swinging) mix(pose, serveStance(true), serveStance(true), 0)
    // Loose arms and a taller trunk while running, and between points.
    const run = smooth(1.2, 4.5, speed) * (1 - this.loaded)
    pose.lean += run * clamp(vz * 2.6, -7, 10)
    pose.grip[2] += run * 0.03
    const calm = sc.phase === PHASE.DEAD || sc.phase === PHASE.OVER ? 1 : 0
    this.weight = damp(this.weight, calm, 5, dt)
    this.calmT = calm ? this.calmT + dt : 0
    // Between points: wait, or celebrate, in their own way.
    const act = calm ? sc.won > 0.5 ? this.manner.cheer(this.calmT) : this.manner.wait(this.calmT) : null
    if (act) mix(this.idle, act.key, act.key, 0)
    if (this.weight > 0.01) mix(pose, pose, this.idle, this.weight)
    const fist = damp(this.fist, act?.fist ?? 0, 12, dt)
    if (Math.abs(fist - this.fist) > 1e-3) { this.fist = fist; this.curl("L", 0.42 + fist * 0.95) }
    // Shape up early for a low shuttle: the racket goes out to the side it will pass.
    const near = !swinging && sc.reachIn < 0.5 ? smooth(0.5, 0.2, sc.reachIn) * 0.7 : 0
    this.prep = damp(this.prep, near, 14, dt)
    if (near > 0) this.prepSide = damp(this.prepSide, sc.reach * this.hand < -0.12 ? -1 : 1, 14, dt)
    if (this.prep > 0.01) mix(pose, pose, prepFor(this.prepSide), this.prep)
    let swingW = 0
    if (swinging) {
      sample(pose, keysFor(name, p.backhand > 0.5, tall), t, clamp(p.lead / 0.32, 0.4, 1), smooth(0.03, 0.24, p.lead))
      swingW = Math.min(smooth(0, Math.min(0.12, p.lead * 0.55), p.t), 1 - smooth(0.34, 0.5, t))
    }
    // When another motion takes over, carry the old pose into it and let the difference fade.
    const fresh = swinging && p.t < this.swingT, source = swinging ? (fresh || !this.source ? this.source + 1 : this.source) : 0
    this.swingT = swinging ? p.t : 1e9
    if (source !== this.source) {
      this.source = source
      mix(this.offset, this.stroke, this.stroke, 0)
      blendOut(this.offset, pose)
      this.offsetT = 0
      this.offsetFor = swinging ? clamp(p.lead * 0.9, 0.05, 0.2) : 0.24
    }
    this.offsetT += dt
    const keep = now ? 0 : 1 - smooth(0, this.offsetFor, this.offsetT)
    if (keep > 0) blendOut(pose, this.offset, keep)
    mix(this.stroke, pose, pose, 0)

    // ---- Aim the sweet spot at the planned contact ----
    const grip = fromAuthor(this.t1, pose.grip), dir = fromAuthor(this.t2, pose.dir).normalize()
    const pull = swinging ? smooth(-Math.min(0.17, p.lead), -0.008, t) * (1 - smooth(0.02, 0.15, t)) : 0
    const shift = this.t3.set(0, 0, 0)
    if (swinging && t < 0.15) {
      const key0 = keysFor(name, p.backhand > 0.5, tall).find(k => k.t === 0)!
      const c = this.toLocal(this.t4, this.t5.set(p.cx, p.cy, p.cz))
      const d0 = fromAuthor(this.t5, key0.dir).normalize()
      shift.copy(c).addScaledVector(d0, -this.sweet)
      shift.x += key0.grip[0]; shift.y -= key0.grip[1]; shift.z -= key0.grip[2]
      shift.clampLength(0, 1.7)
      grip.addScaledVector(shift, pull)
    }

    // ---- Trunk ----
    // A spring gives the hips weight: they dip on the split step and on landing.
    const split = sc.opponentContact > -0.02 && sc.opponentContact < 0.2 && !swinging && !up ? 0.09 : 0
    if (this.wasUp && !up) this.sinkV += 1.7
    this.wasUp = up
    const air = up ? -0.05 : 0
    const wantSink = pose.sink + split + air + run * 0.02
    this.sinkV += ((wantSink - this.sink) * 190 - this.sinkV * 21) * dt
    this.sink += this.sinkV * dt
    const low = swinging ? clamp(-shift.y, 0, 0.8) * pull : 0
    const target = this.t4.set(shift.x * 0.18 * pull, this.hips - this.sink - low * 0.32, shift.z * 0.15 * pull)
    const mid = this.toLocal(this.t5, this.feet[0].pos).add(this.toLocal(new V(), this.feet[1].pos)).multiplyScalar(0.5)
    if (!up) { target.x += clamp(mid.x, -0.2, 0.2) * 0.4; target.z += clamp(mid.z, -0.3, 0.3) * 0.45 * (1 - 0.7 * run) }
    target.y += Math.sin(this.time * this.manner.pace) * this.manner.bounce * (1 - run) * (1 - swingW) * (1 - this.weight * 0.7)
    this.pelvis.x = damp(this.pelvis.x, target.x, 18, dt)
    this.pelvis.z = damp(this.pelvis.z, target.z, 18, dt)
    this.pelvis.y = damp(this.pelvis.y, target.y, 34, dt)

    const lean = (pose.lean + low * 26) * rad, bank = clamp(-vx * 1.6, -9, 9) * rad
    const chestQ = this.q1.setFromAxisAngle(X, lean).multiply(this.q3.setFromAxisAngle(Z, pose.roll * rad + bank)).multiply(this.q4.setFromAxisAngle(Y, -pose.chest * rad))
    const hipQ = this.q2.setFromAxisAngle(X, lean * 0.42).multiply(this.q3.setFromAxisAngle(Z, bank * 0.6)).multiply(this.q4.setFromAxisAngle(Y, -pose.hip * rad))

    this.hop = 0
    // Three passes: the body gives way when the arm is too short for the shuttle.
    for (let pass = 0; pass < 3; pass++) {
      const hips = this.g("hips")
      hips.p.copy(this.pelvis)
      hips.q.copy(hipQ).multiply(hips.rest)
      if (hips.parent) {
        const r = hips.parent
        hips.bone.quaternion.copy(r.rest).invert().multiply(hips.q)
        hips.bone.position.copy(hips.p).sub(r.restPos).applyQuaternion(this.q3.copy(r.rest).invert())
      }
      const q = new Q()
      ;["spine001", "spine002", "spine003"].forEach((n, i) => this.put(n, q.slerpQuaternions(hipQ, chestQ, (i + 1) / 3).multiply(this.g(n).rest)))
      const raise = clamp((grip.y - 1.45) * 0.55, -0.1, 0.42), hug = clamp((grip.z - this.g("spine003").p.z) * 0.4, -0.25, 0.3)
      q.copy(chestQ).multiply(this.q3.setFromAxisAngle(Z, -raise)).multiply(this.q4.setFromAxisAngle(Y, hug))
      this.put("shoulderR", q.multiply(this.g("shoulderR").rest))
      this.put("shoulderL", q.copy(chestQ).multiply(this.q3.setFromAxisAngle(Z, clamp((pose.off[1] - 1.45) * 0.5, 0, 0.35))).multiply(this.g("shoulderL").rest))
      const ua = this.g("upper_armR"); ua.p.copy(ua.len).applyQuaternion(ua.parent!.q).add(ua.parent!.p)
      if (pass < 2) {
        const reach = this.arm[0] + this.arm[1] + 0.03
        const gap = new V().subVectors(grip, ua.p), over = gap.length() - reach
        if (over > 0 && pull > 0.02) {
          gap.setLength(Math.min(over, 0.5) * pull)
          // Past tiptoe, a short player leaves the floor for what is missing.
          if (!up) { this.hop = clamp(this.hop + Math.max(0, gap.y - 0.07), 0, 0.5); gap.y = Math.max(gap.y, -0.45) }
          this.pelvis.add(gap)
        }
        // And it backs off when the shuttle is too close for the arm to fold.
        const fold = new V().subVectors(ua.p, grip).sub(this.toWrist), cramped = 0.15 - fold.length()
        if (cramped > 0 && pull > 0.02) this.pelvis.add(fold.setY(0).addScaledVector(Z, -0.03).setLength(cramped * 1.6 * pull))
      }
    }

    // ---- Racket arm ----
    const ua = this.g("upper_armR"), hand = this.g("handR")
    const fore = new V().subVectors(grip, ua.p).normalize()
    const handQ = new Q(), wrist = new V()
    for (let i = 0; i < 3; i++) {
      this.gripHand(handQ, dir, fore, i === 2)
      wrist.set(-0.085, -0.028, 0.012).applyQuaternion(handQ).negate().add(grip)
      const mid2 = this.limb("upper_armR", "forearmR", wrist, fromAuthor(new V(), pose.elbow), new V(0, 0, -1), this.arm, i === 2)
      fore.subVectors(wrist, mid2).normalize()
    }
    this.toWrist.set(-0.085, -0.028, 0.012).applyQuaternion(handQ).negate()
    // Part of the wrist's roll belongs to the forearm.
    const fa = this.g("forearmR"), carried = new Q().copy(fa.q).multiply(fa.rest.clone().invert()), rel = carried.invert().multiply(handQ)
    const axis = new V(-1, 0, 0), dot = rel.x * axis.x + rel.y * axis.y + rel.z * axis.z
    let roll = 2 * Math.atan2(dot, rel.w)
    roll = this.roll += clamp(clamp(roll, -2.6, 2.6) - this.roll, -24 * dt, 24 * dt)
    this.put("forearmR", new Q().setFromAxisAngle(fore, roll * 0.6).multiply(fa.q))
    this.put("handR", new Q().copy(handQ).multiply(hand.rest))
    // The wrist may fall short of the grip; the racket stays in the hand.
    const palm = new V(-0.085, -0.028, 0.012).applyQuaternion(handQ).add(hand.p)
    this.racket.position.copy(palm)
    frame(this.racket.quaternion, dir, fromAuthor(new V(), pose.face))
    this.racketHead.copy(dir).multiplyScalar(this.sweet + 0.11 / this.size).add(palm)
    this.root.updateMatrixWorld()
    this.root.localToWorld(this.racketHead)
    this.root.localToWorld(this.racketNeck.copy(dir).multiplyScalar(this.sweet - 0.12 / this.size).add(palm))

    // ---- Free arm ----
    const off = this.free, reachOut = fromAuthor(new V(), pose.off).sub(off)
    off.addScaledVector(reachOut.clampLength(0, 8 * dt), 1)
    // It travels with the body, and never folds into the shoulder.
    const hold = new V(this.pelvis.x, clamp(this.pelvis.y - this.hips + 0.09, -0.4, 0.1), this.pelvis.z).multiplyScalar(0.9).add(off)
    const la = this.g("upper_armL"); la.p.copy(la.len).applyQuaternion(la.parent!.q).add(la.parent!.p)
    const gapL = new V().subVectors(hold, la.p), room = 0.26 - gapL.length()
    if (room > 0) hold.add(new V(0.3, -0.5, 0.8).multiplyScalar(room * 1.3))
    this.limb("upper_armL", "forearmL", hold, this.elbowL(hold), new V(0, 0, -1), this.arm, true)
    const fl = this.g("forearmL")
    this.put("handL", new Q().copy(fl.q).multiply(fl.rest.clone().invert()).multiply(new Q().setFromAxisAngle(X, 0.5)).multiply(this.g("handL").rest))

    // ---- Head ----
    const eye = this.toLocal(new V(), sc.shuttle)
    if (act?.eye) fromAuthor(eye, act.eye); else if (calm) eye.set(Math.sin(this.time * 0.6) * 1.2, 1.35, 3)
    this.look.lerp(eye, 1 - Math.exp(-16 * dt))
    const neck = this.g("neck"); neck.p.copy(neck.len).applyQuaternion(neck.parent!.q).add(neck.parent!.p)
    const to = new V().subVectors(this.look, neck.p).normalize()
    const cy = -pose.chest, yaw = clamp(Math.atan2(to.x, to.z) / rad - cy, -72, 72) + cy, pitch = clamp(-Math.asin(clamp(to.y, -1, 1)) / rad, -48, 38)
    const g = this.gaze, turn = (a: number, b: number) => a + clamp((b - a) * (1 - Math.exp(-14 * dt)), -620 * dt, 620 * dt)
    g.yaw = turn(g.yaw, yaw); g.pitch = turn(g.pitch, pitch)
    const headQ = new Q().setFromAxisAngle(Y, g.yaw * rad).multiply(new Q().setFromAxisAngle(X, g.pitch * rad))
    this.put("neck", new Q().slerpQuaternions(chestQ, headQ, 0.45).multiply(neck.rest))
    const h = this.put("head", new Q().copy(headQ).multiply(this.g("head").rest))
    this.head.copy(h.p)
    if (this.bust) {
      // Hair is dragged by the head's acceleration, felt in the head's own frame.
      const v = this.t1.copy(this.root.position).multiplyScalar(s).setY(this.root.position.y / this.size)
      v.x *= this.hand; v.add(h.p)
      const speedNow = this.t2.subVectors(v, this.lastHead).divideScalar(dt)
      this.lastHead.copy(v)
      const pull2 = this.t3.subVectors(speedNow, this.lastHeadV).divideScalar(dt).clampLength(0, 40)
      this.lastHeadV.copy(speedNow)
      pull2.applyQuaternion(headQ.invert()); pull2.x *= this.hand
      this.pushHead.lerp(pull2, 1 - Math.exp(-30 * dt))
      this.bust.update(dt, this.pushHead, Math.max(swingW * (p.quality > 0 && ["smash", "kill", "clear"].includes(name) ? 0.8 : 0.35), (act?.effort ?? 0) * this.weight))
    }

    // ---- Legs ----
    this.step(dt, p, pose, swingW, t, up, speed, name)
    const ankle = new V(), pole = new V(), footQ = new Q()
    for (const f of this.feet) {
      const S = f.side > 0 ? "L" : "R"
      const hipJ = this.g("thigh" + S); hipJ.p.copy(hipJ.len).applyQuaternion(hipJ.parent!.q).add(hipJ.parent!.p)
      if (up) ankle.copy(f.air); else { this.toLocal(ankle, f.pos); ankle.y = f.pos.y + this.hop }
      const flat = ankle.y
      const fwd = new V(Math.sin(f.yaw), 0, Math.cos(f.yaw))
      const long = Math.hypot(hipJ.p.x - ankle.x, hipJ.p.y - flat - this.footBase, hipJ.p.z - ankle.z)
      // A leg near full stretch rolls onto the ball of the foot.
      let pitch = up ? f.pitch : Math.max(f.pitch, clamp((long - this.leg[0] - this.leg[1] + 0.07) / 0.16, 0, 1) * 0.95)
      if (!up && f.t < 0 && this.sink < 0.02) pitch = Math.max(pitch, 0.25 * pull)
      const ball = 0.135
      ankle.addScaledVector(fwd, ball - Math.cos(pitch) * ball + Math.sin(pitch) * this.footBase)
      ankle.y = flat + Math.sin(pitch) * ball + Math.cos(pitch) * this.footBase
      pole.copy(fwd).add(this.t5.set(0, 0, 0.6).applyQuaternion(hipQ)).add(this.t5.set(f.side * 0.22, 0, 0))
      const want = this.t1.copy(ankle)
      this.limb("thigh" + S, "shin" + S, ankle, pole, Z, this.leg, true)
      // A planted foot the leg can no longer reach lets go and steps.
      f.drag = !up && f.t < 0 && want.distanceTo(ankle) > 0.004
      footQ.setFromAxisAngle(Y, f.yaw).multiply(this.q3.setFromAxisAngle(X, pitch))
      this.put("foot" + S, new Q().copy(footQ).multiply(this.g("foot" + S).rest))
      footQ.setFromAxisAngle(Y, f.yaw).multiply(this.q3.setFromAxisAngle(X, up ? pitch * 0.7 : Math.min(pitch, 0) + pitch * 0.12))
      this.put("toe" + S, new Q().copy(footQ).multiply(this.g("toe" + S).rest))
    }
  }

  // The free elbow hangs out and down, and turns with the arm so it never flips.
  private elbowL(hand: Vec): Vec {
    const j = this.g("upper_armL"), from = new V().copy(j.len).applyQuaternion(j.parent!.q).add(j.parent!.p)
    const q = new Q().setFromUnitVectors(new V(0.2, -0.35, 0.9).normalize(), from.subVectors(hand, from).normalize())
    return new V(0.5, -0.78, -0.4).applyQuaternion(q)
  }

  // Racket hand: the handle runs diagonally across the palm, and the wrist
  // turns about it until the hand follows the forearm.
  private gripHand(out: Quat, dir: Vec, fore: Vec, commit: boolean) {
    const G = new V(-0.62, 0, 0.785).normalize(), F = new V(-1, 0, 0)
    const want = fore.clone().addScaledVector(dir, -fore.dot(dir))
    steer(want, this.secondary, dir, this.ease)
    if (commit) this.secondary.copy(want)
    const a = frame(new Q(), dir, want), b = frame(new Q(), G, F)
    out.copy(a).multiply(b.invert())
  }

  // Two-bone IK. Writes the reachable end back into `end` and returns the middle joint.
  private limb(a: string, b: string, end: Vec, pole: Vec, restPole: Vec, len: [number, number], commit: boolean): Vec {
    const ja = this.g(a), jb = this.g(b)
    ja.p.copy(ja.len).applyQuaternion(ja.parent!.q).add(ja.parent!.p)
    const d = new V().subVectors(end, ja.p), full = len[0] + len[1]
    const l = clamp(d.length(), Math.abs(len[0] - len[1]) + 0.12, full * 0.997)
    d.normalize()
    end.copy(ja.p).addScaledVector(d, l)
    const side = pole.clone().normalize()
    side.addScaledVector(d, -side.dot(d))
    const last = this.bends.get(a)
    if (last) steer(side, last, d, this.ease); else side.normalize()
    if (commit) this.bends.set(a, (last ?? new V()).copy(side))
    const c = (len[0] ** 2 + l * l - len[1] ** 2) / (2 * len[0] * l), sn = Math.sqrt(Math.max(0, 1 - c * c))
    const mid = ja.p.clone().addScaledVector(d, c * len[0]).addScaledVector(side, sn * len[0])
    if (commit) {
      const da = new V().subVectors(mid, ja.p).normalize(), db = new V().subVectors(end, mid).normalize()
      const ra = new V(0, 1, 0).applyQuaternion(ja.rest), rb = new V(0, 1, 0).applyQuaternion(jb.rest)
      this.put(a, frame(new Q(), da, side).multiply(frame(new Q(), ra, restPole).invert()).multiply(ja.rest))
      this.put(b, frame(new Q(), db, side).multiply(frame(new Q(), rb, restPole).invert()).multiply(jb.rest))
    }
    return mid
  }

  private step(dt: number, p: PlayerState, pose: Key, swingW: number, t: number, up: boolean, speed: number, name: string) {
    const s = (this.facing === 0 ? -1 : 1) / this.size, vx = p.vx * s * this.hand, vz = p.vz * s
    if (up) {
      if (!this.flying) for (const f of this.feet) this.toLocal(f.air, f.pos).setY(0.02)
      this.flying = true
      // Scissor kick: the racket leg trails, then swings through after contact.
      const thru = swingW > 0 ? smooth(-0.08, 0.16, t) : 0
      for (const f of this.feet) {
        const R = f.side < 0
        const goal = R ? this.t5.set(-0.13, 0.30 - 0.22 * thru, -0.40 + 0.66 * thru) : this.t5.set(0.15, 0.08 + 0.18 * thru, 0.10 - 0.44 * thru)
        f.air.lerp(goal, 1 - Math.exp(-15 * dt))
        f.pitch = damp(f.pitch, 0.55, 12, dt)
        f.yaw = damp(f.yaw, 0, 8, dt)
        f.t = -1
        this.toWorld(f.pos, f.air.x, 0, f.air.z)
      }
      return
    }
    this.flying = false
    const hip = -pose.hip * rad, c = Math.cos(hip), sn = Math.sin(hip)
    const under = swingW > 0 && !["smash", "clear", "drop", "kill", "serveHigh", "serveShort"].includes(name)
    const lunge = under && t < 0.2 ? swingW : 0
    const con = this.toLocal(new V(), new V(p.cx, p.cy, p.cz))
    const goals = this.feet.map(f => {
      const wide = 0.20 + pose.sink * 0.5 + this.manner.wide
      let gx = f.side * wide, gz = f.side < 0 ? -0.05 : 0.07
      if (lunge > 0.3) {
        // The racket leg lunges at the shuttle.
        const big = clamp(1.25 - con.y, 0.15, 1)
        if (f.side < 0) { gx = clamp(con.x, -0.75, 0.55) * 0.62 - 0.03; gz = 0.30 + 0.38 * big } else { gx = 0.16 - con.x * 0.12; gz = -0.22 - 0.24 * big }
        return new V(gx, 0, gz)
      }
      // Running: land ahead of the hips by as much as the foot will trail at push-off.
      const look = Math.min(0.095, 0.40 / Math.max(speed, 0.1))
      return new V(gx * c + gz * sn + vx * look, 0, -gx * sn + gz * c + vz * look)
    })
    const here = this.feet.map(f => this.toLocal(new V(), f.pos).setY(0))
    const miss = this.feet.map((_, i) => here[i].distanceTo(goals[i]))
    const limit = lunge > 0.3 ? 0.10 : 0.13 + 1.75 * Math.min(0.095 * speed, 0.40) * smooth(0.5, 2, speed)
    const order = miss[0] > miss[1] ? [0, 1] : [1, 0]
    for (const i of order) {
      const f = this.feet[i], o = this.feet[1 - i]
      if (f.t >= 0 || miss[i] < limit && !f.drag) continue
      if (!f.drag)
        if (o.t >= 0 && o.t < (speed > 2.5 ? 0.62 : 0.85)) continue
      f.t = 0
      f.dur = clamp(0.25 - speed * 0.022 - miss[i] * 0.05, 0.13, 0.25)
      f.goal.copy(goals[i])
      f.drag = false
      f.lift = 0.04 + 0.05 * Math.min(1, miss[i] / 0.7) + 0.09 * smooth(2, 4.5, speed) * (lunge > 0.3 ? 0 : 1)
    }
    this.feet.forEach((f, i) => {
      const yaw = hip * 0.8 + (f.side > 0 ? 0.26 : -0.26) + (lunge > 0.3 && f.side < 0 ? clamp(con.x * 0.5, -0.5, 0.4) : 0)
      if (f.t < 0) { f.pitch = damp(f.pitch, 0, 25, dt); f.pos.y = 0; return }
      const g = goals[i]
      // A goal that moves late in the step gets a longer step, not a jump.
      if (f.goal.distanceTo(g) > 0.22 && f.t > 0.35) { f.t = 0.35; f.dur = Math.max(f.dur, 0.18) }
      f.goal.copy(g)
      const w0 = smooth(0, 1, f.t)
      f.t = Math.min(1, f.t + dt / f.dur)
      const left = (1 - f.t) * f.dur, w = f.t >= 1 ? 1 : (smooth(0, 1, f.t) - w0) / (1 - w0)
      const to = this.toWorld(this.t5, g.x + vx * left, 0, g.z + vz * left), y = f.pos.y
      f.pos.lerp(to, w)
      f.pos.y = y + (Math.sin(Math.PI * f.t) * f.lift - y) * (1 - Math.exp(-60 * dt))
      f.yaw += (yaw - f.yaw) * w
      f.pitch = Math.sin(Math.PI * Math.min(1, f.t * 1.3)) * 0.5 - smooth(0.7, 1, f.t) * (lunge > 0.3 && f.side < 0 ? 0.22 : 0)
      if (f.t >= 1) { f.t = -1; f.pos.y = 0 }
    })
  }
}
