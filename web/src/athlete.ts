// One player on screen: a skinned body posed from scratch every frame.
// The stroke poses say where the hands, racket and trunk go; two-bone IK
// solves the limbs, and a step planner keeps the feet planted on the floor.
import * as THREE from "three"
import { blendOut, clone, dive, feintKeys, keysFor, lying, newLay, saveKeys, tipped, LOADED, BACK_LOADED, MANNERS, mix, PLAIN, prepFor, raised, READY, sample, SERVE, type Act, type Key, type Lay, type Manner, type Move, type V3 } from "./poses"
import { fatigue, PHASE, SAVES, STEP, STROKES, type PlayerState, type Sim, type Stroke } from "./sim"
import { TAUNT, taunts } from "./taunt"
import { Warp } from "./body"
import { buildHead, type Head } from "./heads"
import { gripsFor, type Grip } from "./grip"
import { dress } from "./kit"
import { OUTFITS, plain, seat, type Kit } from "./outfits"
import { makeRacket, SWEET } from "./racket"
import { HELD, SCALE } from "./shuttle"
import { PLAYERS, type PlayerId, type RacketId } from "./roster"

const V = THREE.Vector3, Q = THREE.Quaternion
const ONE = new THREE.Vector3(1, 1, 1)
type Vec = THREE.Vector3
type Quat = THREE.Quaternion
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1)
const rad = Math.PI / 180
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
// `x`, bending over so that it never gets past `most`.
const soft = (x: number, most: number) => most * Math.tanh(x / most)
const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt)
const fromAuthor = (out: Vec, v: V3) => out.set(-v[0], v[1], v[2])

// A key with its vectors in the player's own frame instead of that of the turned body.
function face(k: Key): Key {
  const c = Math.cos(k.turn * rad), s = Math.sin(k.turn * rad)
  if (k.turn) for (const v of [k.grip, k.dir, k.face, k.elbow, k.off]) { const [x, , z] = v; v[0] = x * c + z * s; v[2] = z * c - x * s }
  return k
}
const contacts = new WeakMap<Key[], Key>()
function contactKey(keys: Key[]): Key {
  let k = contacts.get(keys)
  if (!k) contacts.set(keys, k = face(clone(keys.find(k => k.t === 0)!)))
  return k
}
const wrap = (x: number) => x - 360 * Math.round(x / 360)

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

// How far a forearm turns, and how far a wrist bends: palm or back, towards the little finger, towards the thumb.
const TURN = 95 * rad, FLEX = 57 * rad, ULNAR = 36 * rad, RADIAL = 22 * rad, SOFT = 3 * rad
// How much a joint minds a turn: a little anywhere, a lot near its limit. It sets in
// gently: at a sudden bend the answer would hop from one side to the other every frame.
const past = (x: number, limit: number) => { const over = Math.max(0, Math.abs(x) - limit * 0.7); return x * 0.12 + Math.sign(x) * 3 * over * over / (over + SOFT) }

// Moves `now` towards `want`, by `most` radians at the most.
const chase = (now: Quat, want: Quat, most: number) => { const far = now.angleTo(want); return far > most ? now.slerp(want, most / far) : now.copy(want) }

// Solves the linear equations in the rows of `A`, whose last column is the right side.
function solve(A: number[][]): number[] {
  const N = A.length, x: number[] = []
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const w = A[j][i] / A[i][i]; for (let m = i; m <= N; m++) A[j][m] -= w * A[i][m] }
  for (let i = N - 1; i >= 0; i--) { x[i] = A[i][N]; for (let j = i + 1; j < N; j++) x[i] -= A[i][j] * x[j]; x[i] /= A[i][i] }
  return x
}

// The part of a turn that is about the forearm, which rests along -X.
const twist = (q: Quat) => { const a = 2 * Math.atan2(-q.x, q.w); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a }

export interface Joint { bone: THREE.Bone, parent: Joint | null, len: Vec, rest: Quat, restPos: Vec, q: Quat, p: Vec, local: Quat }

// How the racket arm is held: turn of the hand from the T-pose, swing of the elbow, turn of the forearm.
interface Hold { q: Quat, swing: number, roll: number }
// The joints of that arm: upper arm in the body's frame, elbow, then forearm turn and the wrist both ways.
interface Arm { upper: Quat, elbow: Quat, turns: number[] }

export interface Foot { pos: Vec, yaw: number, t: number, dur: number, goal: Vec, lift: number, side: number, air: Vec, pitch: number, drag: boolean }

/** A shoe at work: where, how hard it comes down from 0 to 1 (0 while it stands and pushes off), and how much the sole has to hold, which makes it squeak. */
export interface Fall { x: number, force: number, grip: number }

export interface Scene { phase: number, serving: boolean, incoming: boolean, highFor: number, opponentContact: number, shuttle: Vec, won: number, reach: number, reachIn: number, back?: number, walk?: Walk, shape?: Stroke, taunt?: boolean }   // `shape`: the shot the body shows before the swing. `back`: 1 once an overhead backhand is certain, 0.5 while it is only likely

/** A walk made elsewhere: what the upper body does, how far the hips lean over the standing leg, and both feet, left first, in the player's own frame. */
export interface Walk { act: Act, sway: number, feet: { x: number, y: number, z: number, yaw: number, pitch: number }[] }

// The free hand before a serve: thumb and first finger pinch a feather near its tip. Fitted to the skin of
// a man's and a woman's hand. `rim` is that place on the shuttle: out from its axis, and up from its middle.
const PINCH = {
  index: [-6.9, 60.7, 36.3, -4.3], thumb: [0.8, -8, -1.9, 32.7, 29.5],   // degrees: sideways and three bends; saddle joint and two bends
  hand: new Q().setFromEuler(new THREE.Euler(-50.6 * rad, 238.7 * rad, -5.9 * rad, "YZX")),
  rim: [0.0325, 0.046], round: 274.8 * rad, wrist: new V(0.138, 0.063, -0.044),
}

// The same hand closed: three bends of a finger, and the thumb across them like in PINCH.
const FIST = { finger: [85, 95, 60], thumb: [20, 10, -3, 42, 58] }

// The shot a button promises, as the body shows it. A feint goes on showing the first one, and where a soft shot would be a chop (ALOFT and CHOP_AT in main.blood) it looks like a smash.
// That goes by the feet at the hit, `left` seconds from now, as in the sim.
const PROMISE: Stroke[][] = [[], ["clear", "lift"], ["drop", "net"], ["smash", "drive"]]
const promised = (p: PlayerState, button = p.show || p.hold, left = 0.18): Stroke | undefined => PROMISE[button === 2 && p.y > 0 && p.y + (p.vy - 9.81 * left / 2) * left > 0.2 && p.cy > 2.3 ? 3 : button][p.cy > 1.75 ? 0 : 1]

// What player i needs to know about the match to pick a pose. `mind` tells whether the user means to hit
// an overhead backhand; the computer shows it in its own state.
export function sceneFor(sim: Pick<Sim, "m" | "players" | "shuttle">, i: 0 | 1, mind?: boolean): Scene {
  const m = sim.m, o = sim.players[1 - i], s = sim.shuttle, live = m.phase === PHASE.RALLY, incoming = live && m.hitter !== i
  const high = ["clear", "lift", "serveHigh"].includes(STROKES[m.last_stroke]) && !(sim.players[i].fooled > 0 && sim.players[i].think > 0), p = sim.players[i]   // whoever was fooled has not seen it yet
  // Against an attack the racket only comes up to block.
  const pressed = m.counter > 0.5 || m.tell > 0.5 || ["smash", "kill"].includes(STROKES[m.last_stroke])
  const back = p.y > 0 || p.cy <= 1.75 || !(mind ?? (incoming && p.stroke === 0 && p.think <= 0 && p.leave < 0.5 && p.backhand > 0.5)) ? 0 : firm(s, p) ? 1 : 0.5
  return {
    phase: m.phase, serving: m.phase === PHASE.SERVE && m.server === i, incoming,
    shape: incoming && !pressed ? promised(p) : undefined,
    highFor: back || incoming && high && s.y > 1.9 && Math.abs(m.land_z) > 3 ? 1 : 0, back,
    opponentContact: (live || m.phase === PHASE.SERVE) && o.stroke > 0 ? o.t - o.lead : 1,
    shuttle: new V(s.x, s.y, s.z), won: m.winner === i ? 1 : 0, taunt: taunts(p), ...(incoming ? passing(s, sim.players[i], i) : { reach: 0, reachIn: 9 }),
  }
}

// A person shapes up for the stroke that is coming, and raises the racket when it is held. Player 1 is a friend online.
export function ownScene(sim: Pick<Sim, "m" | "players" | "shuttle">, i: 0 | 1 = 0): Scene {
  // Without a cue there is nothing to hit, or they let it go.
  const m = sim.m, me = sim.players[i], [cue, side, tell] = i ? [m.far_cue, m.far_side, m.far_tell] : [m.cue, m.side, m.tell]
  const coming = m.phase === PHASE.RALLY && (m.hitter !== i || tell > 0.5) && cue < 8, sc = sceneFor(sim, i, coming && side < 0)
  if (coming && me.hold > 0) { if (me.cy > 1.75) sc.highFor = 1; else { sc.highFor = 0; sc.reach = (me.cx - me.x) * (i ? -1 : 1); sc.reachIn = Math.min(sc.reachIn, 0.2) } }
  return sc
}

// The back turns for an overhead backhand only this close to the hit. Earlier the feet may still get
// round to the forehand, and nobody turns their back to the net and then changes their mind.
const FIRM = 0.5
function firm(b: Sim["shuttle"], p: PlayerState) {
  const h = 0.02; let { y, vx, vy, vz } = b
  for (let t = 0; t < FIRM; t += h) {
    if (vy < 0 && y <= p.cy) return true
    const drag = 9.81 * Math.hypot(vx, vy, vz) / 46.2
    vx -= vx * drag * h; vy -= (9.81 + vy * drag) * h; vz -= vz * drag * h; y += vy * h
  }
  return false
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

// A dive under way: which way it goes, turned from the net and in the hall, how long it takes from the hit until the
// body is up, and what the body did as it began.
interface Dive { rows: Lay[], turn: number, x: number, z: number, whole: number, hips: number, feet: Vec[], from: number, down: boolean }

const FOLD = 0.16  // no closer does a heel come to the hip, m
const HOP = 0.18   // seconds in the air in a split step: 4 cm high

export class Athlete {
  readonly root = new THREE.Group()
  readonly racket: THREE.Group
  readonly id: PlayerId | null
  readonly head = new V()
  readonly racketHead = new V()
  readonly racketNeck = new V()
  private j = new Map<string, Joint>()
  readonly feet: Foot[]
  readonly falls: Fall[] = []   // since the last frame
  private pose = clone(READY)
  private stroke = clone(READY)
  private pelvis = new V(0, 0.8, 0)
  private look = new V(0, 1.5, 4)
  private now: Hold = { q: new Q().setFromAxisAngle(new V(0, 1, 0), -Math.PI / 2), swing: 0, roll: 0 }
  private ahead: Hold = { q: new Q(), swing: 0, roll: 0 }   // the same at the coming contact
  private meet: Arm | null = null
  private body = new V()   // how far the hips give way for that contact
  private spot = new V()   // the same, with what the joints' limits leave missing
  private give = new V()   // how far the hips have gone there
  private last = new Map<string, Quat>()   // turns of the racket arm in the last frame
  private joints: Arm | null = null   // the arm as it is
  private foreRest = frame(new Q(), new V(-1, 0, 0), new V(0, 0, -1)).invert()
  private sway: Vec          // how far loose cloth trails the body
  private swayV = new V()
  private lastV: Vec | null = new V()   // none after a cut, which is no change of speed
  private push = new V()   // the smoothed acceleration, m/s², to the left and forwards
  private dug = false       // the standing foot is pushing off hard
  private split = 9        // seconds since the last split step, and since the last jump came down
  private down = 9
  private free = fromAuthor(new V(), READY.off)
  private pinch = new V()  // where the wrist of the free hand is when it holds the shuttle
  private pinched = 0      // how far it has taken hold
  /** Where the server of a serve to come has the shuttle while dancing with it, and where its cork points. Only the picture has it there. */
  carried: { at: Vec, cork: Vec } | null = null
  private taking = -1      // the same as a share of the time that needs; -1 takes hold at once
  private lean = new Q()
  private bends = new Map<string, Vec>()   // last bend direction of each limb
  private ease = 1
  private dt = 0.01
  private spin = 0         // twirl of the handle in the fingers
  private met = false      // a swing was under way in the last frame
  private quick = 20       // how fast a joint of the racket arm may turn, rad/s
  private asked = new V()      // where the pose wanted the racket in the last frame
  private pinned = new V()     // how far the hand moved so the racket still met the shuttle
  private gaze = { yaw: 0, pitch: 0 }
  private source = 0       // which swing drives the pose; 0 when none
  private swingT = 0
  private offset = clone(READY)
  private offsetT = 1
  private offsetFor = 0.15
  private wasHit = false
  private played: Pick<PlayerState, "backhand" | "cx" | "cy" | "cz"> | null = null   // the hand and the contact of this stroke
  private prep = 0
  private prepSide = 1
  private loaded = 0
  private backed = 0       // how far the backhand has taken the place of the forehand in the wait for a high shuttle
  private turn = 0         // the way the whole body faces, in degrees from the net
  private turnV = 0
  private heading = new Q()   // the same as a rotation, with what the stroke adds
  private away = clone(LOADED)
  private raised = clone(LOADED)       // how the racket waits for a high shuttle, and for a low one
  private lowered = clone(prepFor(1))
  private guise: Stroke | null = null  // what this swing pretended to be
  private cut = 0                      // the way a chop is cut: 1 to the left, -1 to the right, 0 for any other stroke
  private swung = 0                    // the stroke of the last frame, which a late feint changes in mid-swing
  private weight = 0
  private rest = 0         // 1 while the racket arm has nothing to do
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
  private tauntT = -1      // seconds into a taunt, -1 without one, and how far the body has taken it up
  private taunting = 0
  private teased = false   // this press has had its dance
  private jig = clone(READY)
  private fist = 0
  private grips: [Grip, Grip]
  private grip = { at: new V(), q: new Q() }   // the grip in use, between the two
  private changed = 0
  private hold = -1        // 0 is the forehand grip, 1 the backhand grip
  private hop = 0          // how far a short player leaves the floor to reach
  private dive: Dive | null = null
  private lay = newLay(); private landing = newLay()   // the body in it now, and at the hit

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
    this.curl()
    const hj = this.g("head"), dressed = dress(model, hj.bone, hj.rest, hj.restPos, outfit, warp, rests, this.hand < 0, !this.id)
    this.sway = dressed.sway
    let body!: THREE.SkinnedMesh
    model.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh })
    this.grips = gripsFor(n => this.g(n), body, this.size, info?.sex === "w")
    this.take(0)
    if (this.id) {
      this.bust = buildHead(this.id)
      dressed.skin.set(this.bust.skin)
      this.bust.group.position.copy(hj.restPos).negate()
      dressed.head.add(this.bust.group)
      // A left-hander's face is not mirrored.
      const { k, drop } = seat(this.id)
      this.bust.group.position.y -= drop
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

  // Closes the free hand to a fist by the share `fist`, below 0 stretches it, or goes as far as `pinched` says round a feather, with the other fingers at ease.
  private curl(fist = 0) {
    const w = this.pinched, turn = new Q(), { index, thumb } = PINCH, shut = clamp(fist, 0, 1) * (1 - w), ease = 0.42 + Math.min(0, fist) * 0.95 * (1 - w)
    for (const f of ["index", "middle", "ring", "pinky"]) for (const n of [1, 2, 3]) {
      const j = this.g(`f_${f}0${n}L`), own = f === "index" ? w : 0, soft = ease * (f === "pinky" ? 1.1 : 0.8) * (n === 1 ? 0.85 : 1), bend = soft + (FIST.finger[n - 1] * rad - soft) * shut
      j.bone.quaternion.copy(j.local)
      if (n === 1) j.bone.quaternion.multiply(turn.setFromAxisAngle(Z, index[0] * rad * own))
      j.bone.quaternion.multiply(turn.setFromAxisAngle(X, bend + (index[n] * rad - bend) * own))
    }
    for (const n of [1, 2, 3]) {
      const j = this.g(`thumb0${n}L`), at = (a: number[]) => n === 1 ? new Q().setFromEuler(new THREE.Euler(a[0] * rad, a[1] * rad, a[2] * rad)) : new Q().setFromAxisAngle(X, a[n + 1] * rad)
      j.bone.quaternion.copy(j.local).multiply(turn.identity().slerp(at(FIST.thumb), shut * shut).slerp(at(thumb), w))
    }
  }

  // Sets the racket hand between the forehand grip (0) and the backhand grip (1).
  // Halfway, the fingers open a little to let the handle turn.
  take(w: number) {
    if (Math.abs(w - this.hold) < 1e-4) return
    this.hold = w
    const [a, b] = this.grips, open = 0.16 * w * (1 - w)
    this.grip.at.lerpVectors(a.at, b.at, w); this.grip.q.slerpQuaternions(a.q, b.q, w)
    for (const [n, q] of a.bones) { const j = this.g(n); j.bone.quaternion.slerpQuaternions(q, b.bones.get(n)!, w).slerp(j.local, open) }
  }

  // Puts the racket into the hand, wherever the hand is.
  seat() {
    const h = this.g("handR"), q = this.q3.copy(h.rest).invert().premultiply(h.q)
    this.racket.position.copy(this.grip.at).applyQuaternion(q).add(h.p)
    this.racket.quaternion.copy(q).multiply(this.grip.q)
  }
  /** Length of a leg and height of the hips, on the standard figure. */
  get legs() { return { long: this.leg[0] + this.leg[1], hips: this.hips } }
  /** Looks towards the far end of the hall (0) or the near one (1), with nothing left of what the arms did before. Followed by `place`. */
  toward(facing: 0 | 1) { this.facing = facing; this.weight = 0; this.root.rotation.y = facing === 0 ? Math.PI : 0 }
  get twist() { return this.now.roll }      // turn of the racket forearm
  get holding() { return this.hold }    // 0 forehand grip, 1 backhand grip

  // Places a joint from its parent and gives it a model-space rotation.
  private put(name: string, q: Quat): Joint {
    const j = this.g(name)
    if (j.parent) j.p.copy(j.len).applyQuaternion(j.parent.q).add(j.parent.p)
    j.q.copy(q)
    j.bone.quaternion.copy(j.parent ? j.parent.q : j.rest).invert().multiply(q)
    return j
  }

  private toLocal(out: Vec, world: Vec): Vec {
    if (this.dive) { out.copy(world).sub(this.root.position).applyQuaternion(this.q4.copy(this.root.quaternion).invert()).divideScalar(this.size); out.x *= this.hand; return out }
    const s = (this.facing === 0 ? -1 : 1) / this.size
    return out.set((world.x - this.root.position.x) * s * this.hand, (world.y - this.root.position.y) / this.size, (world.z - this.root.position.z) * s)
  }
  // Only x and z: feet keep their height in the player's own frame.
  private toWorld(out: Vec, x: number, y: number, z: number): Vec {
    const s = (this.facing === 0 ? -1 : 1) * this.size
    return out.set(this.root.position.x + x * s * this.hand, y, this.root.position.z + z * s)
  }

  // Puts the player somewhere without a move: at the start, and when a replay cuts in or out, maybe `danced` seconds into a taunt.
  place(x: number, z: number, danced = 0) {
    this.taking = -1; this.join(danced); this.teased = true
    this.played = null; this.dive = null
    this.wasHit = true   // a picture that cuts in after a hit does not show the hit
    this.turn = this.turnV = this.backed = this.loaded = 0
    this.carry(this.heading.clone().invert()); this.heading.identity()
    this.gaze = { yaw: 0, pitch: 0 }; this.look.set(0, 1.5, 4)
    this.lastV = null; this.push.set(0, 0, 0); this.wasUp = false; this.split = this.down = 9; this.falls.length = 0; this.dug = false
    this.root.position.set(x, 0, z); this.root.rotation.set(0, this.facing === 0 ? Math.PI : 0, 0)
    for (const f of this.feet) { this.toWorld(f.pos, f.side * 0.24, 0, 0); f.t = -1 }
  }

  /** Puts the player on their mark for a serve as if they had stood there for a while: the pose, both feet and the free hand are settled before anyone looks. */
  arrive(p: PlayerState, sc: Scene, danced = 0) {
    this.place(p.x, p.z); this.weight = 0
    for (let i = 0; i < 24; i++) { this.join(danced); this.update(1 / 30, p, sc) }
    this.join(danced); this.falls.length = 0
  }
  private join(danced: number) { this.tauntT = danced > 0 ? danced : -1; this.taunting = clamp(danced / 0.22, 0, 1) }

  private m1 = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private m3 = new THREE.Matrix4(); private m4 = new THREE.Matrix4()
  /** How a bone has moved since rest. */
  private since(name: string, out: THREE.Matrix4) { const j = this.g(name); return out.compose(j.p, j.q, ONE).multiply(this.m4.compose(j.restPos, j.rest, ONE).invert()) }
  private t1 = new V(); private t2 = new V(); private t3 = new V(); private t4 = new V(); private t5 = new V()
  private q3 = new Q(); private q4 = new Q()

  // `ahead` is how far the frame lies past the last simulated step.
  update(dt: number, now0: PlayerState, sc: Scene, ahead = 0) {
    // Speeds are differences over dt, so an empty frame would break the pose.
    if (dt <= 0) return
    const p = { ...now0 }
    // Once the shuttle is hit, or missed, the player may already be lining up the next one. This stroke ends as it was played,
    // and after a miss from the first frame on: the shuttle is still coming, and the next contact can be at the other end of the
    // body. A hit says itself where it was; online, the stroke shown before it may have been a wrong guess.
    if (p.stroke > 0 && p.hit > 0.5 && (this.wasHit || sc.incoming && p.t > dt + 0.02) && this.played) Object.assign(p, this.played); else this.played = { backhand: p.backhand, cx: p.cx, cy: p.cy, cz: p.cz }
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
    // A flat shot taken above the shoulder in the backhand corner has the back to the net like the others.
    const over = p.backhand > 0.5 && p.cy > 1.75, called = STROKES[p.stroke], swinging = p.stroke > 0
    // Which way a chop is cut is settled as the arm comes up.
    if (called !== "chop") this.cut = 0; else if (!this.cut || p.t < 0.05) this.cut = (p.aim_x * 2.47 * (this.facing ? -1 : 1) - p.cx) * s * this.hand > 0 ? 1 : -1
    const name: Move = over && called === "drive" ? "smash" : this.cut < 0 ? "reverse" : called
    // Every serve is played with the thumb behind the handle.
    const thumbed = p.backhand > 0.5 || name === "serveHigh"
    // The frame in which contact happens shows the contact itself.
    const now = swinging && p.hit > 0.5 && !this.wasHit
    const t = now ? 0 : p.t - p.lead
    this.wasHit = swinging && p.hit > 0.5
    this.falls.length = 0
    const stood = !this.dive, save = SAVES[Math.max(0, p.save || 0)], lie = this.throwDown(p, save === "dive", t, ahead), cut = lie && stood && p.hit > 0.5   // the picture starts with them on the floor
    this.ease = 1 - Math.exp(-24 * dt)
    this.dt = dt

    this.split += dt; this.down += dt
    const v = new V(vx, 0, vz), gain = v.clone().sub(this.lastV ?? v).divideScalar(dt)
    this.lastV = v
    // Cloth is a soft spring pushed by the body's speed and changes of speed.
    const pushX = clamp(-vx * 0.007 - gain.x * 0.0006, -0.05, 0.05), pushZ = clamp(-vz * 0.007 - gain.z * 0.0006, -0.05, 0.05)
    // In the air there is nothing to push against. In slow motion a whole step of the match falls into one short frame.
    this.push.lerp(up ? gain.set(0, 0, 0) : gain.clampLength(0, 60 * Math.max(1, STEP / dt)), 1 - Math.exp(-11 * dt))
    this.swayV.x += ((pushX - this.sway.x) * 260 - this.swayV.x * 13) * dt
    this.swayV.z += ((pushZ - this.sway.z) * 260 - this.swayV.z * 13) * dt
    this.swayV.y += ((clamp(-p.vy * 0.012, -0.03, 0.045) - this.sway.y) * 260 - this.swayV.y * 13) * dt
    this.sway.addScaledVector(this.swayV, dt)

    // ---- Which pose ----
    // A backhand that is only likely shows in the shoulders once the feet are slow. Until then nobody shapes up for the forehand either.
    const likely = sc.back === 0.5, still = 1 - smooth(1.5, 3.5, speed), wantLoad = sc.incoming && !swinging ? sc.highFor * (likely ? still : 1) : 0
    this.loaded = damp(this.loaded, wantLoad, 9, dt)
    const pose = this.pose
    if (!swinging) this.backed = this.loaded < 0.05 ? Number(!!sc.back) : damp(this.backed, Number(!!sc.back), 12, dt)
    const settle = 1 - Math.exp(-13 * dt)
    mix(this.raised, this.raised, raised(sc.shape), settle)
    mix(pose, stance, mix(this.away, this.raised, BACK_LOADED, this.backed), this.loaded)
    // The whole body turns as one, from side-on to the back at the net, and without hurry once the point is over.
    const calm = sc.phase === PHASE.DEAD || sc.phase === PHASE.OVER ? 1 : 0, rate = calm ? 6 : 12
    const turnTo = sc.back === 1 ? BACK_LOADED.turn : likely ? -25 - 40 * still : 0
    if (swinging) { this.turnV = 0 } else {
      this.turnV += ((turnTo - this.turn) * rate * rate - this.turnV * rate * 2) * dt
      this.turn += this.turnV * dt
      pose.turn = this.turn
    }
    if (sc.phase === PHASE.SERVE && sc.serving && !swinging) mix(pose, SERVE, SERVE, 0)
    // Loose arms and a taller trunk while running, and between points.
    const run = smooth(1.2, 4.5, speed) * (1 - this.loaded)
    pose.lean += run * clamp(vz * 2.6, -7, 10)
    pose.grip[2] += run * 0.03
    this.weight = damp(this.weight, calm, 5, dt)
    this.calmT = calm ? this.calmT + dt : 0
    // Between points: wait, or celebrate, in their own way.
    const act = sc.walk ? sc.walk.act : calm ? sc.won > 0.5 ? this.manner.cheer(this.calmT) : this.manner.wait(this.calmT) : null
    if (act) mix(this.idle, act.key, act.key, 0)
    if (this.weight > 0.01) mix(pose, pose, this.idle, this.weight)
    // A taunt is for a body at rest, and whatever the match asks of it comes first.
    const holding = sc.phase === PHASE.SERVE && sc.serving && p.hit < 0.5, free0 = !swinging && !lie && !up
    if (!sc.taunt) this.teased = false
    else if (!this.teased && free0) { this.teased = true; this.tauntT = 0 }
    // (A serve meets the shuttle 0.3 s after the key, which is time enough to bring it back.)
    if (!sc.taunt || !free0 || this.tauntT > TAUNT) this.tauntT = -1; else if (this.tauntT >= 0) this.tauntT += dt
    const dance = this.tauntT >= 0 ? (this.manner.taunt ?? PLAIN.taunt!)(this.tauntT) : null
    if (dance) mix(this.jig, dance.key, dance.key, 0)
    this.taunting = clamp(this.taunting + (dance ? dt / 0.22 : -dt / (speed <= 0.5 && free0 ? 0.42 : holding ? 0.22 : 0.14)), 0, 1)
    const jig = smooth(0, 1, this.taunting), shows = dance ?? act
    if (jig > 0) mix(pose, pose, this.jig, jig)
    // On the way between serve and dance the racket passes in front of the hand with the shuttle.
    if (holding && jig > 0) { const pass = 4 * jig * (1 - jig); pose.grip[2] += 0.14 * pass; pose.dir[2] += 0.9 * pass; pose.off[0] -= 0.22 * pass; pose.off[2] -= 0.06 * pass }
    // Sent the wrong way: as the legs brake, the body goes on over them and the free arm flies out.
    if (!swinging && p.fooled > 0) {
      const trip = smooth(0, 0.2, p.fooled) * smooth(0.6, 0.36, p.fooled), far = Math.max(speed, 1)
      pose.lean += 17 * trip * vz / far; pose.roll -= 15 * trip * vx / far; pose.sink += 0.07 * trip
      pose.off[0] -= 0.30 * trip; pose.off[1] += 0.24 * trip; pose.off[2] -= 0.36 * trip; pose.grip[0] += 0.12 * trip
    }
    const fist = damp(this.fist, shows?.fist ?? 0, 12, dt)
    this.taking = this.taking < 0 ? Number(holding) : clamp(this.taking + (holding ? dt : -dt) / 0.35, 0, 1)
    const pinched = smooth(0, 1, this.taking)
    if (Math.abs(fist - this.fist) > 1e-3 || pinched !== this.pinched) { this.fist = fist; this.pinched = pinched; this.curl(fist) }
    // Shape up early for a low shuttle: the racket goes out to the side it will pass.
    const near = !swinging && sc.reachIn < 0.5 ? smooth(0.5, 0.2, sc.reachIn) * (sc.shape ? 0.9 : 0.7) * (1 - jig) : 0
    this.prep = damp(this.prep, near, 14, dt)
    if (near > 0) this.prepSide = damp(this.prepSide, sc.reach * this.hand < -0.12 ? -1 : 1, 14, dt)
    mix(this.lowered, this.lowered, prepFor(this.prepSide, sc.shape), this.prep > 0.01 ? settle : 1)
    if (this.prep > 0.01) mix(pose, pose, this.lowered, this.prep)
    let swingW = 0
    if (!swinging || p.t < this.swingT) this.guise = null
    const shown = this.guise
    if (swinging && p.hit < 0.5 && p.show) this.guise = promised(p, p.show, Math.max(0, p.lead - p.t))!
    const turned = swinging && p.hit < 0.5 && p.t >= this.swingT && (p.stroke !== this.swung || shown !== this.guise)   // the feint of the last moment, or a jump that came late
    this.swung = p.stroke
    const keys = save === "legs" || save === "behind" ? saveKeys(save, tall, Math.atan2((p.cx - p.want_x) * s * this.hand, (p.want_z - p.cz) * s) / rad) : keysFor(name, p.backhand > 0.5, tall)
    if (lie) { mix(pose, lie.key, lie.key, 0); swingW = 1 }
    else if (swinging) {
      sample(pose, this.guise ? feintKeys(this.guise, name, p.backhand > 0.5, tall) : keys, t, clamp(p.lead / 0.32, 0.4, 1), smooth(0.03, 0.24, p.lead))
      swingW = Math.min(smooth(0, Math.min(0.12, p.lead * 0.55), p.t), 1 - smooth(0.34, 0.5, t))
    }
    // When another motion takes over, carry the old pose into it and let the difference fade.
    const fresh = swinging && (p.t < this.swingT || turned), source = swinging || lie ? (fresh || !this.source ? this.source + 1 : this.source) : 0
    this.swingT = swinging ? p.t : 1e9
    if (source !== this.source) {
      this.source = source
      mix(this.offset, this.stroke, this.stroke, 0)
      blendOut(this.offset, pose)
      this.offsetT = 0
      this.offsetFor = swinging ? clamp((p.lead - p.t) * 0.9, 0.05, 0.2) : 0.24
    }
    this.offsetT = cut ? 9 : this.offsetT + dt
    const keep = now ? 0 : 1 - smooth(0, this.offsetFor, this.offsetT)
    if (keep > 0) blendOut(pose, this.offset, keep)
    mix(this.stroke, pose, pose, 0)
    if (lie) this.turnV = 0
    if (swinging || lie) this.turn = pose.turn
    // From here on every length is in the player's own frame, which faces the net.
    const was = this.q4.copy(this.heading).invert(), way = -pose.turn * rad
    this.heading.setFromAxisAngle(Y, way)
    this.carry(was.premultiply(this.heading))
    face(pose); if (lie) tipped(pose, lie)

    // ---- Grip ----
    // The thumb goes up the handle for a backhand before the swing needs it.
    const back = swinging ? thumbed : sc.serving && sc.phase === PHASE.SERVE || this.backed * this.loaded > 0.3 || this.prep > 0.15 && this.prepSide < 0
    const slip = (swinging ? Math.max(6, 0.85 / p.lead) : 6) * dt
    this.changed = clamp(back ? 1 : 0, this.changed - slip, this.changed + slip)
    this.take(smooth(0, 1, this.changed))

    // ---- Aim the sweet spot at the planned contact ----
    const grip = fromAuthor(this.t1, pose.grip), dir = fromAuthor(this.t2, pose.dir).normalize()
    const pull = swinging ? smooth(-Math.min(0.17, p.lead), -0.008, t) * (1 - smooth(0.02, 0.15, t)) : 0
    this.quick = swinging ? 30 + 30 * pull : 16
    const shift = this.t3.set(0, 0, 0), whole = new V(), key0 = lie ? tipped(clone(this.landing.key), this.landing) : contactKey(keys)
    if (swinging && t < 0.15) {
      const c = lie ? this.toLying(this.t4, p, t) : this.toLocal(this.t4, this.t5.set(p.cx, p.cy, p.cz))
      const d0 = fromAuthor(this.t5, key0.dir).normalize()
      shift.copy(c).addScaledVector(d0, -this.sweet)
      shift.x += key0.grip[0]; shift.y -= key0.grip[1]; shift.z -= key0.grip[2]
      whole.copy(shift); shift.clampLength(0, 1.7)
      grip.addScaledVector(shift, pull)
    }

    // ---- Trunk ----
    // How much of a low contact the knees take up. With the back to the net it is mostly the arm.
    const dip = swinging && over ? 0.1 : 0.32
    // A spring gives the hips weight: they dip on the split step and on landing. The split step starts with
    // a light hop as the rival's racket comes, so that the feet land just after the hit, ready to push off.
    const ready = !swinging && !up && !lie, hit = sc.opponentContact
    if (ready && hit > -HOP / 2 && hit < 0 && this.split > 0.4 && speed < 2.5) { this.split = 0; this.sinkV -= 1.8 * (1 - smooth(1.5, 2.5, speed)) }
    const split = ready && hit > 0.06 && hit < 0.24 ? 0.09 : 0
    if (this.wasUp && !up) {
      this.sinkV += 1.7
      // Online a late key can put a player back into the air for a moment. They still land once.
      if (this.down > 0.3) this.falls.push({ x: p.x, force: 1, grip: 0.6 })
      this.down = 0
    }
    this.wasUp = up
    const air = up ? -0.05 : 0
    // Pushing hard, to start, stop or turn, sits the body lower.
    const wantSink = pose.sink + split + air + run * 0.02 + 0.045 * smooth(6, 24, this.push.length()) * (1 - swingW)
    this.sinkV += ((wantSink - this.sink) * 190 - this.sinkV * 21) * dt
    this.sink += this.sinkV * dt
    const low = swinging && !lie ? clamp(-shift.y, 0, 0.8) * pull : 0
    const target = this.t4.set(shift.x * 0.18 * pull, this.hips - this.sink - low * dip, shift.z * 0.15 * pull)
    const mid = this.toLocal(this.t5, this.feet[0].pos).add(this.toLocal(new V(), this.feet[1].pos)).multiplyScalar(0.5)
    if (!up) { target.x += clamp(mid.x, -0.2, 0.2) * 0.4; target.z += clamp(mid.z, -0.3, 0.3) * 0.45 * (1 - 0.7 * run) }
    target.y += Math.sin(this.time * this.manner.pace) * this.manner.bounce * (1 - run) * (1 - swingW) * (1 - this.weight * 0.7)
    if (dance?.sway) { const way = -pose.turn * rad; target.x -= dance.sway * jig * Math.cos(way); target.z += dance.sway * jig * Math.sin(way) }
    this.pelvis.x = damp(this.pelvis.x, target.x, 18, dt)
    this.pelvis.z = damp(this.pelvis.z, target.z, 18, dt)
    this.pelvis.y = damp(this.pelvis.y, target.y, 34, dt)
    // A walk knows where its hips are.
    if (sc.walk) { this.sink = pose.sink; this.sinkV = 0; this.pelvis.set(sc.walk.sway, this.hips - pose.sink, 0) }
    // The hips of a diver are where the whole body turns about.
    if (lie) { this.sink = this.hips - lie.hips[0]; this.sinkV = 0; this.pelvis.set(0, lie.hips[0], 0) }

    // The body leans where it pushes: into a start, back against a stop, inwards in a turn. A stroke needs it straight.
    const free = lie ? 0 : 1 - swingW, sway = lie ? 0 : 1, bank = -(soft(vx * 0.8, 4) * sway + soft(this.push.x * 0.6, 13) * free) * rad, tilt = soft(this.push.z * 0.6, this.push.z > 0 ? 15 : 12) * free * rad
    const chestQ = new Q(), hipQ = new Q(), turnQ = new Q(), front = new V()
    const trunk = (k: Key, low: number, at: Vec, grip: Vec) => {
      const way = -k.turn * rad, over = bank * Math.cos(way) + tilt * Math.sin(way), lean = (k.lean + low * 26) * rad - bank * Math.sin(way) + tilt * Math.cos(way), q = new Q()
      turnQ.setFromAxisAngle(Y, way); front.copy(Z).applyQuaternion(turnQ)
      chestQ.setFromAxisAngle(X, lean).multiply(q.setFromAxisAngle(Z, k.roll * rad + over)).multiply(q.setFromAxisAngle(Y, -k.chest * rad)).premultiply(turnQ)
      hipQ.setFromAxisAngle(X, lean * 0.42).multiply(q.setFromAxisAngle(Z, over * 0.6)).multiply(q.setFromAxisAngle(Y, -k.hip * rad)).premultiply(turnQ)
      this.g("hips").q.copy(hipQ).multiply(this.g("hips").rest)
      this.stand(at)
      ;["spine001", "spine002", "spine003"].forEach((n, i) => this.put(n, q.slerpQuaternions(hipQ, chestQ, (i + 1) / 3).multiply(this.g(n).rest)))
      const raise = clamp((grip.y - 1.45) * 0.55, -0.1, 0.42), hug = clamp(new V().subVectors(grip, this.g("spine003").p).dot(front) * 0.4, -0.25, 0.3)
      this.put("shoulderR", q.setFromAxisAngle(Z, -raise).premultiply(chestQ).multiply(this.q4.setFromAxisAngle(Y, hug)).multiply(this.g("shoulderR").rest))
      this.put("shoulderL", q.setFromAxisAngle(Z, clamp((k.off[1] - 1.45) * 0.5, 0, 0.35)).premultiply(chestQ).multiply(this.g("shoulderL").rest))
    }
    // Around contact the strings must face the shot; otherwise the wrist stays easy.
    const faceOf = (k: Key) => fromAuthor(new V(), k.face).multiplyScalar(thumbed ? -1 : 1), square = Math.max(swinging ? smooth(-Math.min(0.16, p.lead), -0.02, t) * (1 - smooth(0.05, 0.2, t)) : 0,
      lie && p.hit > 0.5 ? 0.6 * smooth(40, 80, lie.tip) : 0)   // on the floor the racket lies flat
    // The contact is worked out ahead, body and all, so that the hips can be on
    // their way there instead of being dragged along when the arm falls short. What
    // the feet still cover comes off the whole way, before any limit on the stretch.
    if (swinging && t <= 0) {
      const key = key0, run = new V(vx, up ? (p.vy + 4.9 * t) / this.size : 0, vz).multiplyScalar(lie ? 0 : -t), lack = whole.clone().sub(run).clampLength(0, 1.7), meet = fromAuthor(new V(), key.grip).add(lack), down = lie ? 0 : clamp(-lack.y, 0, 0.8)
      const from = lie ? new V(0, this.pelvis.y, 0) : new V(lack.x * 0.18, this.hips - key.sink - down * dip, lack.z * 0.15), to = fromAuthor(new V(), key.dir).normalize(), face = faceOf(key), body = this.body, arm = this.ahead
      const search = (rounds: number) => {
        let cost = 0
        for (; rounds > 0; rounds--) {
          trunk(key, down, new V().addVectors(from, body), meet)
          cost = this.hit(arm, meet.clone(), to.clone(), key, face, 1, 1, t > -0.05 && !fresh ? 1 : 0, body)   // too late now for another arm: only the body still adjusts
        }
        return cost
      }
      if (fresh || !this.met) {
        // A new stroke: try the arm as it is and the perfect racket with the elbow low, level and high, and keep the best.
        const now = this.now, ideal = frame(new Q(), to, face).multiply(new Q().copy(this.grip.q).invert())
        let best = Infinity, won = { q: now.q, swing: 0, roll: 0, body: new V(), spot: new V(), meet: this.meet }
        for (const [q, swing] of [[now.q, now.swing], [ideal, 0], [ideal, 0.8], [ideal, -0.8]] as [Quat, number][]) {
          arm.q.copy(q); arm.swing = swing; arm.roll = now.roll; body.set(0, 0, 0)
          const cost = search(3)
          if (cost < best) { best = cost; won = { q: arm.q.clone(), swing: arm.swing, roll: arm.roll, body: body.clone(), spot: this.spot.clone(), meet: this.meet } }
        }
        arm.q.copy(won.q); arm.swing = won.swing; arm.roll = won.roll; body.copy(won.body); this.spot.copy(won.spot); this.meet = won.meet
      } else search(1)
      // The hips travel at an even speed that brings them there on time.
      const time = Math.min(0.2, p.lead), go = smooth(-time - dt, -time * 0.75, t) * dt / (dt - t)
      this.give.add(from.add(this.spot).sub(this.pelvis).sub(this.give).multiplyScalar(go))
    // From a long lunge the body takes its time to come back.
    } else this.give.multiplyScalar(Math.max(Math.exp(-14 * dt), 1 - 9 * dt / Math.max(this.give.length(), 1e-6)))
    this.met = swinging
    this.rest = swinging || sc.incoming ? 0 : damp(this.rest, 1, 5, dt)
    // At contact the sweet spot is on the shuttle; then the hand drifts back.
    const pin = !swinging || t < 0 ? 0 : t === 0 ? 1 : -t

    // ---- Racket arm ----
    trunk(pose, low, new V().addVectors(this.pelvis, this.give), grip)
    // The last rally can leave the arm in an answer with the elbow above the shoulder. So start
    // afresh from the perfect racket until the server has come out of the rest and changed grip.
    // A walk starts like that too, and a picture of somebody on the floor.
    if (cut) { this.joints = null; this.last.clear() }
    if (cut || (sc.walk ? this.weight < 0.9 : sc.phase === PHASE.SERVE && sc.serving && !swinging && (this.weight > 0.05 || this.changed < 1))) {
      this.now.q.copy(frame(new Q(), dir, sc.walk || cut ? faceOf(pose) : fromAuthor(new V(), SERVE.face).negate())).multiply(new Q().copy(this.grip.q).invert())
      this.now.swing = this.now.roll = 0; this.asked.copy(dir)
    }
    const left = new V()
    this.hit(this.now, grip, dir, pose, faceOf(pose), square, pin, !swinging ? 0 : t <= 0 ? pull * pull : save && !lie ? 0.7 * (1 - smooth(0, 0.09, t)) : 0, left, -t)   // behind the back the arm leaves its answer slowly, clear of the body
    // Whatever the arm could not do in time, the whole body makes up for.
    this.give.add(left)
    for (const n of ["spine001", "spine002", "spine003", "shoulderR", "shoulderL", "upper_armR", "forearmR", "handR"]) this.g(n).p.add(left)
    this.stand(new V().addVectors(this.pelvis, this.give))
    // Past tiptoe, a short player leaves the floor for what is missing.
    this.hop = up || lie ? 0 : clamp(this.give.y - 0.07, 0, 0.5)
    this.seat()
    const palm = this.racket.position
    const twirl = (shows?.spin ?? 0) * (dance ? jig : this.weight)
    this.spin = clamp(twirl, this.spin - 12 * dt, this.spin + 12 * dt)
    this.racket.quaternion.multiply(this.q3.setFromAxisAngle(Y, this.spin))
    this.racketHead.copy(dir).multiplyScalar(this.sweet + 0.11 / this.size).add(palm)
    this.root.updateMatrixWorld()
    this.root.localToWorld(this.racketHead)
    this.root.localToWorld(this.racketNeck.copy(dir).multiplyScalar(this.sweet - 0.12 / this.size).add(palm))

    // ---- Free arm ----
    const off = this.free, reachOut = fromAuthor(new V(), pose.off).sub(off)
    off.addScaledVector(reachOut.clampLength(0, (lie ? 16 : calm ? 5 : 8) * dt), 1)   // no hurry once the point is over
    // It travels with the body, and never folds into the shoulder.
    const hold = new V().addVectors(this.pelvis, this.give).setY(clamp(this.pelvis.y + this.give.y - this.hips + 0.09, -0.4, 0.1)).multiplyScalar(lie ? 0 : 0.9).add(off)
    // Before a serve it holds the shuttle, which hangs at the same height for tall and short.
    if (holding) {
      // The hand leans with the shuttle, whose cork points the same way on both sides of the net.
      const [out, up] = PINCH.rim, k = SCALE / this.size, w = s * this.hand * this.size
      this.lean.setFromUnitVectors(this.t5.set(0, -1, 0), this.pinch.set(HELD.x * w, HELD.y, HELD.z * s * this.size))
      this.pinch.set(Math.sin(PINCH.round) * out, up, Math.cos(PINCH.round) * out).multiplyScalar(k).add(PINCH.wrist).applyQuaternion(this.lean).add(this.toLocal(this.t5, sc.shuttle))
    }
    const kept = this.pinched * (1 - jig)   // a dance takes the hand along, and the shuttle in it
    if (kept > 0.01) hold.lerp(this.pinch, kept)
    const la = this.g("upper_armL"); la.p.copy(la.len).applyQuaternion(la.parent!.q).add(la.parent!.p)
    const gapL = new V().subVectors(hold, la.p), room = 0.26 - gapL.length()
    if (room > 0) hold.add(new V(0.3, -0.5, 0.8).applyQuaternion(this.heading).multiplyScalar(room * 1.3))
    this.limb("upper_armL", "forearmL", hold, this.elbowL(hold), new V(0, 0, -1), this.arm, true)
    const fl = this.g("forearmL")
    const held = new Q().multiplyQuaternions(this.lean, PINCH.hand), palmQ = new Q().copy(fl.q).multiply(fl.rest.clone().invert()).multiply(new Q().setFromAxisAngle(X, 0.5)).slerp(held, kept)
    const wrist = this.put("handL", palmQ.clone().multiply(this.g("handL").rest)).p
    this.carried = null
    if (holding && jig > 0) {
      const by = palmQ.multiply(held.invert()), c = this.toLocal(new V(), sc.shuttle), at = c.clone().sub(this.pinch).applyQuaternion(by).add(wrist).lerp(c, 1 - this.pinched)
      const tip = this.t5.set(0, -1, 0).applyQuaternion(this.lean).applyQuaternion(by).add(at)
      const world = (v: Vec) => this.toWorld(new V(), v.x, v.y * this.size + this.root.position.y, v.z), place = world(at)
      this.carried = { at: place, cork: world(tip).sub(place).normalize() }
    }
    if (lie) this.palm(lie)

    // ---- Head ----
    const eye = this.toLocal(new V(), sc.shuttle)
    if (shows?.eye) fromAuthor(eye, shows.eye); else if (calm) eye.set(Math.sin(this.time * 0.6) * 1.2, 1.35, 3)
    this.look.lerp(eye, 1 - Math.exp(-16 * dt))
    const neck = this.g("neck"); neck.p.copy(neck.len).applyQuaternion(neck.parent!.q).add(neck.parent!.p)
    const to = new V().subVectors(this.look, neck.p).normalize()
    const cy = -pose.chest - pose.turn, from = this.gaze.yaw - cy, yaw = clamp(from + wrap(Math.atan2(to.x, to.z) / rad - cy - from), -72, 72) + cy
    // A head with a neck of its own cannot tip back as far when it is turned.
    const least = this.bust?.neck ? -48 + 24 * ((yaw - cy) / 72) ** 2 : -48, pitch = clamp(-Math.asin(clamp(to.y, -1, 1)) / rad, least, 38)
    const g = this.gaze, turn = (a: number, b: number) => a + clamp((b - a) * (1 - Math.exp(-14 * dt)), -620 * dt, 620 * dt)
    g.yaw = turn(g.yaw, yaw); g.pitch = turn(g.pitch, pitch)
    const headQ = new Q().setFromAxisAngle(Y, g.yaw * rad).multiply(new Q().setFromAxisAngle(X, g.pitch * rad))
    this.put("neck", new Q().slerpQuaternions(chestQ, headQ, 0.45).multiply(neck.rest))
    const h = this.put("head", new Q().copy(headQ).multiply(this.g("head").rest))
    this.head.copy(h.p)
    if (this.bust) {
      this.bust.neck?.bend(this.since("head", this.m1), this.since("neck", this.m2), this.since("spine003", this.m3))
      // Hair is dragged by the head's acceleration, felt in the head's own frame.
      const v = this.t1.copy(this.root.position).multiplyScalar(s).setY(this.root.position.y / this.size)
      v.x *= this.hand; v.add(h.p)
      const speedNow = this.t2.subVectors(v, this.lastHead).divideScalar(dt)
      this.lastHead.copy(v)
      const pull2 = this.t3.subVectors(speedNow, this.lastHeadV).divideScalar(dt).clampLength(0, 40)
      this.lastHeadV.copy(speedNow)
      pull2.applyQuaternion(headQ.invert()); pull2.x *= this.hand
      this.pushHead.lerp(pull2, 1 - Math.exp(-30 * dt))
      this.bust.update(dt, this.pushHead, Math.max(swingW * (p.quality > 0 && ["smash", "kill", "clear", "chop", "reverse"].includes(name) ? 0.8 : 0.35), (shows?.effort ?? 0) * (dance ? jig : this.weight)))
    }

    // ---- Legs ----
    if (sc.walk) sc.walk.feet.forEach((w, i) => { const f = this.feet[i]; this.toWorld(f.pos, w.x, w.y, w.z); f.yaw = w.yaw; f.pitch = w.pitch; f.t = -1 })
    else if (!lie) this.step(dt, p, pose, swingW, t, up, speed, name, save, dance)
    const ankle = new V(), pole = new V(), footQ = new Q()
    for (const f of this.feet) {
      const S = f.side > 0 ? "L" : "R"
      const hipJ = this.g("thigh" + S); hipJ.p.copy(hipJ.len).applyQuaternion(hipJ.parent!.q).add(hipJ.parent!.p)
      if (lie) {
        // Knees bend towards the front of the body, wherever that points, and the shoes trail or stand as the dive says.
        const tilt = -lie.tip * rad, [, , , bare, round] = lie.feet[f.side > 0 ? 0 : 1], full = this.leg[0] + this.leg[1]
        this.toLocal(ankle, f.pos).sub(hipJ.p)
        // On the chest the legs trail straight: a bent knee would go into the floor.
        ankle.setLength(Math.max(ankle.length(), full * 0.993 * smooth(80, 86, lie.tip))).add(hipJ.p)
        this.limb("thigh" + S, "shin" + S, ankle, pole.set(f.side * 0.18, 0, 1), Z, this.leg, true)
        const shoe = (heel: number) => footQ.setFromAxisAngle(X, tilt).multiply(this.q3.setFromAxisAngle(Y, (round - lie.bare) * this.dive!.turn * this.hand)).multiply(this.q3.setFromAxisAngle(X, heel))
        this.put("foot" + S, shoe(bare).multiply(this.g("foot" + S).rest))
        this.put("toe" + S, shoe(bare > 1.6 ? bare : bare * 0.12).multiply(this.g("toe" + S).rest))
        continue
      }
      if (up) ankle.copy(f.air); else { this.toLocal(ankle, f.pos); ankle.y = f.pos.y + this.hop }
      const flat = ankle.y
      const fwd = new V(Math.sin(f.yaw), 0, Math.cos(f.yaw))
      const long = Math.hypot(hipJ.p.x - ankle.x, hipJ.p.y - flat - this.footBase, hipJ.p.z - ankle.z)
      // A leg near full stretch rolls onto the ball of the foot.
      let pitch = up || sc.walk ? f.pitch : Math.max(f.pitch, clamp((long - this.leg[0] - this.leg[1] + 0.07) / 0.16, 0, 1) * 0.95)
      if (!up && !sc.walk && f.t < 0 && this.sink < 0.02) pitch = Math.max(pitch, 0.25 * pull)
      const ball = 0.135
      ankle.addScaledVector(fwd, ball - Math.cos(pitch) * ball + Math.sin(pitch) * this.footBase)
      ankle.y = flat + Math.sin(pitch) * ball + Math.cos(pitch) * this.footBase
      pole.copy(fwd).add(this.t5.set(0, 0, 0.6).applyQuaternion(hipQ)).add(this.t5.set(f.side * 0.22, 0, 0))
      const want = this.t1.copy(ankle), out = this.t2.set(ankle.x - hipJ.p.x, 0, ankle.z - hipJ.p.z), far = out.length(), drop = hipJ.p.y - ankle.y
      // In the deepest lunges the hip sinks to the height of the ankle. A foot out of reach, or tucked closer than
      // the knee folds, then moves level, not through the floor.
      const least = Math.sqrt(Math.max(0, FOLD ** 2 - drop * drop)), room = clamp(far, least, drop < 0 ? (this.leg[0] + this.leg[1]) * 0.99 : Infinity)
      if (room !== far) { if (far < 1e-3) out.copy(fwd); ankle.addScaledVector(out.normalize(), room - far) }
      this.limb("thigh" + S, "shin" + S, ankle, pole, Z, this.leg, true)
      // A planted foot the leg can no longer reach lets go and steps.
      f.drag = !up && !sc.walk && f.t < 0 && want.distanceTo(ankle) > 0.004
      footQ.setFromAxisAngle(Y, f.yaw).multiply(this.q3.setFromAxisAngle(X, pitch))
      this.put("foot" + S, new Q().copy(footQ).multiply(this.g("foot" + S).rest))
      footQ.setFromAxisAngle(Y, f.yaw).multiply(this.q3.setFromAxisAngle(X, up ? pitch * 0.7 : Math.min(pitch, 0) + pitch * 0.12))
      this.put("toe" + S, new Q().copy(footQ).multiply(this.g("toe" + S).rest))
    }
  }

  // Tips the whole body for a dive and puts its feet; null for everyone on their feet. `p.down` runs out as they get up.
  private throwDown(p: PlayerState, on: boolean, t: number, ahead: number): Lay | null {
    const { root, size, hand } = this, base = this.facing === 0 ? Math.PI : 0, before = p.stroke > 0 && p.hit < 0.5
    if (!on) {
      if (!this.dive) return null
      // Up again: the feet stay where they are.
      this.dive = null; root.rotation.set(0, base, 0)
      for (const f of this.feet) { f.pos.y = 0; f.yaw = f.pitch = 0; f.t = -1 }
      return null
    }
    if (!this.dive) {
      // A picture that cuts in later has to work out the time on the floor for itself, like `recovery` in the match, and
      // by then the place of the hit and the hand may be those of the next stroke.
      const long = Math.hypot(p.fall_x, p.fall_z), x = p.fall_x / long, z = p.fall_z / long, back = (this.facing ? -1 : 1) * hand * x < 0
      let turn = Math.atan2(x, z) - base; turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI))
      this.dive = { rows: dive(p.cy / size, back, long / size), turn, x, z, whole: before ? 0 : 1.15 + 0.35 * fatigue(p), hips: this.pelvis.y + this.give.y, feet: this.feet.map(f => f.pos.clone()), from: before ? -p.lead : -1, down: !before }
      lying(this.landing, this.dive.rows, 0, p.lead)
    }
    const d = this.dive, whole = d.rows[d.rows.length - 1].key.t
    d.whole = Math.max(d.whole, p.down)
    if (!before && !d.down) { d.down = true; this.falls.push({ x: p.x, force: 1, grip: 0.4 }) }
    const at = before ? t : d.whole ? (d.whole - Math.max(0, p.down - ahead)) * whole / d.whole : 0, lay = lying(this.lay, d.rows, at, p.lead)
    const e = before ? smooth(d.from, d.from * 0.45, t) : 1
    lay.tip *= e; lay.bare *= e; for (const foot of lay.feet) { foot[3] *= e; foot[4] *= e } lay.hips[0] += (d.hips - lay.hips[0]) * (1 - e); lay.hips[1] *= e
    root.quaternion.setFromAxisAngle(Y, base + d.turn * lay.bare).multiply(this.q3.setFromAxisAngle(X, lay.tip * rad))
    const [h, f] = lay.hips
    root.position.set(p.x + d.x * f * size, h * size, p.z + d.z * f * size).sub(this.t5.set(0, h * size, 0).applyQuaternion(root.quaternion))
    // The racket side lies to the right of the way they go, or to the left of it for a left-hander.
    this.feet.forEach((foot, i) => {
      const [side, clear, ahead, heel] = lay.feet[i], height = clear + Math.max(0.155 * Math.sin(heel) + this.footBase * Math.cos(heel), 0.09)
      foot.pos.set(p.x + (d.x * ahead - d.z * side * hand) * size, height * size, p.z + (d.z * ahead + d.x * side * hand) * size)
      if (e < 1) foot.pos.lerp(this.t5.copy(d.feet[i]).setY(d.feet[i].y + this.footBase * size), 1 - e)
      foot.t = -1
    })
    return lay
  }
  // The shuttle a diver goes for, seen from the body: as it will be at the hit while that is still to come, then as it is.
  private toLying(out: Vec, p: PlayerState, t: number): Vec {
    if (t >= 0) return this.toLocal(out, this.t5.set(p.cx, p.cy, p.cz))
    // Near the hit it shows whether the dive falls a little short.
    const k = smooth(-0.14, -0.04, t), short = (want: number, x: number, v: number) => want + (x - v * t - want) * k
    const d = this.dive!, x = (p.cx - short(p.want_x, p.x, p.vx)) / this.size, z = (p.cz - short(p.want_z, p.z, p.vz)) / this.size, { tip, hips: [h, f] } = this.landing
    const y = p.cy / this.size - h, on = x * d.x + z * d.z - f, c = Math.cos(tip * rad), s = Math.sin(tip * rad)
    return out.set((x * d.z - z * d.x) * this.hand, h + y * c + on * s, on * c - y * s)
  }

  // The free palm of a diver comes to lie on the floor, fingers ahead.
  private palm({ tip, key }: Lay) {
    const hand = this.g("handL"), c = Math.cos(tip * rad), s = Math.sin(tip * rad)
    const flat = new Q().setFromRotationMatrix(basis.makeBasis(bx.set(0, s, c), by.set(0, c, -s), bz.set(-1, 0, 0))).multiply(hand.rest)
    this.put("handL", hand.q.clone().slerp(flat, smooth(0.40, 0.20, key.off[1])))
  }

  // Puts the hips where the body stands.
  private stand(at: Vec) {
    const hips = this.g("hips"), r = hips.parent
    hips.p.copy(at)
    if (!r) return
    hips.bone.quaternion.copy(r.rest).invert().multiply(hips.q)
    hips.bone.position.copy(hips.p).sub(r.restPos).applyQuaternion(this.q3.copy(r.rest).invert())
  }

  // The free elbow hangs out and down, and turns with the arm so it never flips.
  private elbowL(hand: Vec): Vec {
    const j = this.g("upper_armL"), from = new V().copy(j.len).applyQuaternion(j.parent!.q).add(j.parent!.p)
    const q = new Q().setFromUnitVectors(new V(0.2, -0.35, 0.9).normalize(), from.subVectors(hand, from).applyQuaternion(this.q3.copy(this.heading).invert()).normalize())
    return new V(0.5, -0.78, -0.4).applyQuaternion(q).applyQuaternion(this.heading)
  }

  // Takes both arms along when the whole body turns by `by`; only what they do on top of that is their own.
  private carry(by: Quat) {
    if (by.w > 1 - 1e-12) return
    for (const q of [this.now.q, ...(this.joints ? [this.joints.upper] : []), ...this.last.values()]) q.premultiply(by)
    for (const v of [this.asked, this.free, ...[...this.bends].flatMap(([n, v]) => n.startsWith("upper") ? [v] : [])]) v.applyQuaternion(by)
  }

  // Solves the racket arm: how the hand turns and how far the elbow swings round,
  // so that the racket follows the pose, the strings face the shot (`square`) and no
  // joint goes past its reach. What cannot be had together is shared out, least
  // squares, starting from the last frame, so the arm never jumps between answers.
  // Towards contact (`pin`) the sweet spot stays on the shuttle, and the arm goes
  // over (`near`) to the one worked out ahead. For that one the body gives way too:
  // `moved` gets its move, and otherwise what is still missing at contact. Returns how
  // much is wrong with the answer. Changes `grip` and `dir`.
  private hit(arm: Hold, grip: Vec, dir: Vec, pose: Key, face: Vec, square: number, pin: number, near: number, moved: Vec, left = 0): number {
    const early = arm === this.ahead, ua = this.g("upper_armR"), elbow = fromAuthor(new V(), pose.elbow), pole = new V(), fix = new Q(), bent = new V(), wrist = new V(), mid = new V(), line = new V(), fore = new V(), at = new V(), short = new V(), body = new V(), had = moved.clone()
    ua.p.copy(ua.len).applyQuaternion(ua.parent!.q).add(ua.parent!.p)
    // A hand against its own shoulder leaves the elbow nowhere to go.
    const out = new V().subVectors(grip, ua.p), room = 0.30 - out.length()
    if (room > 0) grip.addScaledVector(out.normalize(), room * (1 - Math.max(0, pin)))
    const asked = dir.clone(), last = grip.clone(), sweet = grip.clone().addScaledVector(dir, this.sweet), shift = this.pinned.clone().multiplyScalar(pin < 0 ? Math.exp(pin * 18) : 1)
    const G = new V(0, 1, 0).applyQuaternion(this.grip.q), N = new V(0, 0, 1).applyQuaternion(this.grip.q)
    // The floor as a tipped body sees it: the way up, and where the hips are above it.
    const how = this.dive && (early ? this.landing : this.lay), flat = how && new V(0, Math.cos(how.tip * rad), -Math.sin(how.tip * rad)), flatAt = how ? [this.pelvis.y, how.hips[0]] : [0, 0]
    const aim = face.clone().addScaledVector(asked, -face.dot(asked)).normalize(), n = new V()
    // What is wrong with a hand turned to `q`, an elbow swung by `swing` and a moved body.
    const wrong = (q: Quat, swing: number, e: number[], final = false) => {
      at.copy(G).applyQuaternion(q)
      if (pin >= 0) shift.copy(sweet).addScaledVector(at, -this.sweet).sub(last).multiplyScalar(pin)
      grip.copy(last).add(shift)
      wrist.copy(this.grip.at).applyQuaternion(q).negate().add(grip).sub(body)
      line.subVectors(wrist, ua.p).normalize()
      short.copy(wrist)
      mid.copy(this.limb("upper_armR", "forearmR", wrist, pole.copy(elbow).applyAxisAngle(line, swing), new V(0, 0, -1), this.arm, final, early))
      short.sub(wrist)
      fore.subVectors(wrist, mid).normalize()
      mid.sub(ua.p).addScaledVector(line, -mid.dot(line))
      const t = twist(frame(fix, fore, mid).multiply(this.foreRest).invert().multiply(q)), turned = t + 2 * Math.PI * Math.round((arm.roll - t) / (2 * Math.PI))
      // The forearm as the hand sees it: straight on is -X.
      bent.copy(fore).applyQuaternion(fix.copy(q).invert())
      const flex = Math.asin(clamp(bent.y, -1, 1)), side = Math.atan2(bent.z, -bent.x)
      n.copy(N).applyQuaternion(q)
      e[0] = at.x - asked.x; e[1] = at.y - asked.y; e[2] = at.z - asked.z
      e[3] = (n.x - aim.x) * square; e[4] = (n.y - aim.y) * square; e[5] = (n.z - aim.z) * square
      e[6] = past(flex, FLEX); e[7] = past(side, side > 0 ? ULNAR : RADIAL); e[8] = past(turned, TURN); e[9] = swing * 0.3
      // Of a diver's racket, not even the rim goes through the floor.
      const deep = flat ? Math.max(0, 0.03 - (at.dot(flat) * this.sweet + (grip.y - short.y + body.y - flatAt[0]) * flat.y + (grip.z - short.z) * flat.z + flatAt[1] - 0.12 * Math.sqrt(Math.max(0, 1 - n.dot(flat) ** 2)))) * 8 : 0
      e[early ? 16 : 10] = deep
      if (early) { e[10] = short.x * 20; e[11] = short.y * 20; e[12] = short.z * 20; e[13] = (had.x + body.x) * 2; e[14] = (had.y + body.y) * 2; e[15] = (had.z + body.z) * 2 }
      return turned
    }
    // Start from the last hand, carried along with the racket as far as the pose has turned it. Going
    // for the pose itself would push a wrist that cannot get there away from its answer every frame.
    const q = arm.q.clone(), trial = new Q(), axis = [X, Y, Z]
    let swing = arm.swing
    if (!early) { q.premultiply(fix.setFromUnitVectors(this.asked.lengthSq() ? this.asked : asked, asked)); this.asked.copy(asked) }
    const count = early ? 7 : 4, e: number[] = [], f: number[] = [], J: number[][] = Array.from({ length: count }, () => []), H = 1e-3, hold = early ? 0.02 : 0.002 / this.dt, gone = J.map(() => 0)
    const sum = (a: number[], b: number[]) => { let x = 0; for (let i = 0; i < a.length; i++) x += a[i] * b[i]; return x }
    // One step along `x`: hand, elbow, body.
    const go = (q: Quat, x: number[]) => {
      n.set(x[0], x[1], x[2]); const by = n.length()
      if (by > 1e-9) q.premultiply(trial.setFromAxisAngle(n.divideScalar(by), by)).normalize()
      if (early) body.add(n.set(x[4], x[5], x[6]))
      return clamp(swing + x[3], -1.4, 1.4)
    }
    const next = new Q(), was = new V()
    wrong(q, swing, e)
    let stiff = 1e-3
    for (let round = 0; round < (early && near ? 0 : 6); round++) {
      for (let k = 0; k < count; k++) {
        if (k < 3) wrong(trial.setFromAxisAngle(axis[k], H).multiply(q), swing, f)
        else if (k === 3) wrong(q, swing + H, f)
        else { const c = body.getComponent(k - 4); body.setComponent(k - 4, c + H); wrong(q, swing, f); body.setComponent(k - 4, c) }
        for (let i = 0; i < e.length; i++) J[k][i] = (f[i] - e[i]) / H
      }
      // `hold` keeps the answer near the last frame; a step that makes things worse is tried again, shorter.
      const cost = sum(e, e) + hold * hold * sum(gone, gone)
      let better = false
      for (let i = 0; i < (flat ? 8 : 4) && !better; i++, stiff *= 8) {
        const x = solve(J.map((a, i) => [...J.map((b, j) => sum(a, b) + (i === j ? hold * hold + stiff : 0)), -sum(a, e) - hold * hold * gone[i]]))
        const to = go(next.copy(q), x), then = gone.map((m, i) => m + x[i])
        wrong(next, to, f)
        better = sum(f, f) + hold * hold * sum(then, then) < cost
        if (better) { q.copy(next); swing = to; then.forEach((m, i) => { gone[i] = m }); for (let i = 0; i < f.length; i++) e[i] = f[i]; was.copy(body); stiff *= 0.02 } else body.copy(was)
      }
      if (!better || cost - sum(e, e) - hold * hold * sum(gone, gone) < 1e-7) break
    }
    arm.roll = wrong(q, swing, e, true)
    arm.swing = swing
    const to = early && near && this.meet ? this.meet : this.armOf(q, arm.roll)
    // How far the sweet spot of the racket is off, in the hand as placed and turned to `q`.
    const off = (q: Quat) => {
      dir.copy(G).applyQuaternion(q)
      return new V().copy(this.grip.at).applyQuaternion(q).add(this.g("handR").p).addScaledVector(dir, this.sweet).negate().add(sweet)
    }
    if (early) {
      arm.q.copy(q); this.meet = to; this.spot.copy(had).add(off(this.setArm(to))); moved.add(body)
      return sum(e, e)
    }
    // An arm that has far to go sets off straight away.
    if (this.meet && near > 0) this.blend(to, this.meet, Math.max(near, left < 0 ? 0 : smooth(0.5, 0.9, this.apart(this.meet) / Math.max(1e-3, left * 50))))
    // While nothing hurries, a new answer is drifted into rather than taken at once.
    if (this.joints && this.rest > 0.01) this.blend(to, this.joints, this.rest * Math.exp(-22 * this.dt))
    this.move(to)
    const lacks = off(arm.q)
    if (pin === 1) moved.copy(lacks)
    if (pin >= 0) this.pinned.copy(sweet).addScaledVector(dir, -this.sweet).sub(last).sub(pin === 1 ? new V() : lacks)
    return 0
  }

  // The joints of the arm that was just placed, holding a hand turned to `q`.
  private armOf(q: Quat, roll: number): Arm {
    const ua = this.g("upper_armR"), fa = this.g("forearmR"), rel = fa.q.clone().multiply(new Q().copy(fa.rest).invert()).invert().multiply(q)
    // The hand as the forearm sees it: a turn about the forearm, then the bend of the wrist.
    const t = twist(rel), bent = new V(-1, 0, 0).applyQuaternion(rel.invert())
    return { upper: ua.q.clone(), elbow: ua.q.clone().invert().multiply(fa.q), turns: [
      clamp(t + 2 * Math.PI * Math.round((roll - t) / (2 * Math.PI)), -TURN - 0.1, TURN + 0.1),
      clamp(Math.asin(clamp(bent.y, -1, 1)), -FLEX, FLEX), clamp(Math.atan2(bent.z, -bent.x), -RADIAL, ULNAR)] }
  }
  // The longest way a joint still has to go.
  private apart(to: Arm): number {
    const j = this.joints
    return j ? Math.max(j.upper.angleTo(to.upper), j.elbow.angleTo(to.elbow), ...j.turns.map((x, i) => Math.abs(x - to.turns[i]))) : 0
  }
  private blend(a: Arm, b: Arm, w: number) { a.upper.slerp(b.upper, w); a.elbow.slerp(b.elbow, w); a.turns.forEach((x, i) => { a.turns[i] = x + (b.turns[i] - x) * w }) }

  // Turns the racket arm towards `to`, no faster than an arm goes. The turns of its
  // joints add up along the arm, so where the hand would whip round, all of them slow down.
  private move(to: Arm) {
    const old = this.joints ?? to, was = ["upper_armR", "forearmR", "handR"].map(n => this.last.get(n)), most = this.quick * this.dt, limit = Math.min(2.2 * this.quick, 90) * this.dt
    for (let share = 1; ; share *= 0.8) {
      const now = ["upper_armR", "forearmR", "handR"], j = this.joints = { upper: old.upper.clone(), elbow: old.elbow.clone(), turns: [...old.turns] }
      chase(j.upper, to.upper, most * share); chase(j.elbow, to.elbow, most * share)
      j.turns.forEach((x, i) => { j.turns[i] = x + clamp(to.turns[i] - x, -most * share, most * share) })
      this.now.q.copy(this.setArm(j)); this.now.roll = j.turns[0]
      if (share > 0.1 && now.some((n, i) => was[i] && was[i]!.angleTo(this.g(n).q) > limit)) continue
      for (const n of now) this.last.set(n, this.g(n).q.clone())
      return
    }
  }
  // Puts the racket arm into these joints and returns the turn of the hand.
  private setArm(j: Arm): Quat {
    const fa = this.g("forearmR"), F = new V(-1, 0, 0), fix = new Q(), [roll, flex, side] = j.turns, about = (part: number) => new Q().setFromAxisAngle(F, roll * part)
    this.put("upper_armR", j.upper)
    const carried = j.upper.clone().multiply(j.elbow).multiply(fix.copy(fa.rest).invert())
    const q = carried.clone().multiply(about(1)).multiply(fix.setFromUnitVectors(new V(-Math.cos(flex) * Math.cos(side), Math.sin(flex), Math.cos(flex) * Math.sin(side)), F))
    // Part of the wrist's roll belongs to the forearm.
    this.put("forearmR", carried.multiply(about(0.6)).multiply(fa.rest))
    this.put("handR", new Q().copy(q).multiply(this.g("handR").rest))
    return q
  }

  // Two-bone IK. Writes the reachable end back into `end` and returns the middle joint.
  private limb(a: string, b: string, end: Vec, pole: Vec, restPole: Vec, len: [number, number], commit: boolean, free = false): Vec {
    const ja = this.g(a), jb = this.g(b)
    ja.p.copy(ja.len).applyQuaternion(ja.parent!.q).add(ja.parent!.p)
    const d = new V().subVectors(end, ja.p), full = len[0] + len[1]
    const l = clamp(d.length(), Math.abs(len[0] - len[1]) + 0.12, full * 0.997)
    d.normalize()
    end.copy(ja.p).addScaledVector(d, l)
    const side = pole.clone().normalize()
    side.addScaledVector(d, -side.dot(d))
    const last = this.bends.get(a)
    if (last && !free) steer(side, last, d, this.ease); else side.normalize()
    if (commit && !free) this.bends.set(a, (last ?? new V()).copy(side))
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

  private step(dt: number, p: PlayerState, pose: Key, swingW: number, t: number, up: boolean, speed: number, name: string, save: string, dance: Act | null) {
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
    // The foot that stands takes the first push of a run, or of the way back.
    const dig = this.push.length() > (this.dug ? 9 : 14), on = this.feet.find(f => f.t < 0)
    if (dig && !this.dug && speed < 3 && on) this.falls.push({ x: on.pos.x, force: 0, grip: 0.3 })
    this.dug = dig
    const hip = -(pose.hip + pose.turn) * rad, c = Math.cos(hip), sn = Math.sin(hip)
    const under = swingW > 0 && !save && !["smash", "clear", "drop", "chop", "reverse", "kill", "serveHigh", "serveShort"].includes(name)
    const lunge = under && t < 0.2 ? swingW : 0
    const con = this.toLocal(new V(), new V(p.cx, p.cy, p.cz))
    const goals = this.feet.map(f => {
      const wide = 0.20 + pose.sink * 0.5 + this.manner.wide + 0.05 * (1 - smooth(0.3, 0.6, this.split))
      // With the back to the net the racket foot leads into the corner.
      const into = smooth(60, 130, -pose.turn)
      let gx = f.side * wide * (1 - 0.35 * into), gz = f.side < 0 ? -0.05 + 0.42 * into : 0.07 - 0.36 * into
      // Wide apart, one a little ahead: the racket has to get through.
      if (save === "legs" && swingW > 0.3 && t < 0.1) { gx = f.side * 0.33; gz = f.side * 0.12 }
      if (lunge > 0.3) {
        // The racket leg lunges at the shuttle.
        const big = clamp(1.25 - con.y, 0.15, 1)
        if (f.side < 0) { gx = clamp(con.x, -0.75, 0.55) * 0.62 - 0.03; gz = 0.30 + 0.38 * big } else { gx = 0.16 - con.x * 0.12; gz = -0.22 - 0.24 * big }
        return new V(gx, 0, gz)
      }
      if (dance?.feet) { const [x, z] = dance.feet[f.side > 0 ? 0 : 1]; gx -= x; gz += z }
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
    // In the split step both feet leave the floor together and land a little wider.
    if (this.split === 0) this.feet.forEach((f, i) => { if (f.t < 0) { f.t = 0; f.dur = HOP; f.goal.copy(goals[i]); f.lift = 0.045; f.drag = false } })
    this.feet.forEach((f, i) => {
      const yaw = hip * 0.8 + (f.side > 0 ? 0.26 : -0.26) + (lunge > 0.3 && f.side < 0 ? clamp(con.x * 0.5, -0.5, 0.4) : 0)
      if (f.t < 0) {
        // A foot left behind by a turning body pivots on its ball, heel up.
        const lag = Math.abs(pose.turn) > 20 ? yaw - f.yaw : 0, by = Math.sign(lag) * Math.min(Math.max(0, Math.abs(lag) - 0.5), 9 * dt)
        f.pitch = damp(f.pitch, by ? 0.35 : 0, 25, dt)
        if (by) {
          const at = here[i], ball = (sign: number) => { at.x += sign * 0.135 * Math.sin(f.yaw); at.z += sign * 0.135 * Math.cos(f.yaw) }
          ball(1); f.yaw += by; ball(-1); this.toWorld(f.pos, at.x, 0, at.z)
        }
        if (dance?.heel) f.pitch = damp(f.pitch, dance.heel[f.side > 0 ? 0 : 1], 25, dt)
        f.pos.y = 0; return
      }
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
      if (f.t >= 1) {
        f.t = -1; f.pos.y = 0
        // A sole squeaks when it takes speed away or turns it, not in a run. The last step of a lunge
        // always brakes, and a split step now and then slips a little.
        const lunging = lunge > 0.3 && f.side < 0, along = speed > 0.3 ? (this.push.x * vx + this.push.z * vz) / speed : 0, turned = Math.sqrt(Math.max(0, this.push.lengthSq() - along * along))
        this.falls.push({ x: f.pos.x, force: clamp(0.1 + speed * 0.06 + (lunging ? 0.3 : 0), 0, 0.9), grip: clamp((speed > 0.8 ? Math.max(0, Math.hypot(Math.min(0, along), turned) - 5) / 12 : 0) + (lunging ? 0.3 : 0), this.split < 0.25 && f.side < 0 ? 0.15 : 0, 0.9) })
      }
    })
  }
}
