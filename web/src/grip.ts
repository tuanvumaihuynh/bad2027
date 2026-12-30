// How the racket sits in the hand. Both grips are fitted to the skin of the
// hand model itself: the handle is laid on the palm, then each finger closes
// joint by joint until it touches. Lengths are in the rig's own frame, where the
// right hand points along -X with the palm down (-Y) and the thumb forward (+Z).
import * as THREE from "three"
import { BUTT, handleRadius } from "./racket"
import type { Joint } from "./athlete"

const V = THREE.Vector3, Q = THREE.Quaternion
type Vec = THREE.Vector3
type Quat = THREE.Quaternion
const X = new V(1, 0, 0), Z = new V(0, 0, 1), rad = Math.PI / 180
const FINGERS = ["index", "middle", "ring", "pinky"]

export interface Grip {
  at: Vec                    // the racket's origin, from the wrist
  q: Quat                    // the racket's turn, in the hand's rest frame
  bones: Map<string, Quat>   // finger joints, in their parents' frames
}
interface Hold {
  across: number             // degrees from the line of the fingers to the shaft
  palm: [number, number]     // where the middle of the hand crosses the handle (x, z)
  slide: number              // how far the racket's origin lies towards its head from there
  face: number               // turn of the strings about the shaft; 0 lies flat on the palm
  spread: number[]           // sideways turn of each finger, positive towards the thumb
  thumb: { along: number, around: number, flat: number }   // where the thumb's pad rests, and how far it points up the shaft
}
// Forehand: like shaking hands with the handle, the first finger a little ahead.
const FORE: Hold = { across: 64, palm: [-0.0783, -0.0043], slide: 0.019, face: 0, spread: [11.3, 4.4, -2.6, -7.9], thumb: { along: 0.050, around: 45, flat: 0.55 } }
// Backhand: the handle turns in the fingers and the thumb lies along its wide side.
const BACK: Hold = { across: 64, palm: [-0.0805, -0.0001], slide: 0.019, face: 60, spread: [5.9, -0.4, -2.8, -9.6], thumb: { along: 0.074, around: 72, flat: 1 } }
// Slimmer hands take the handle nearer the wrist, or the first finger could not bend round it.
const SLIM: [Hold, Hold] = [{ ...FORE, across: 66, palm: [-0.0743, -0.0074], spread: [11.3, 5.6, -1, -7] }, { ...BACK, across: 66, palm: [-0.0723, -0.0093], spread: [8.4, 1.9, -3.7, -8.9] }]
const PRESS = 0.0012         // how far soft skin gives way

interface Skin { p: Vec, own: string, by: [string, number][] }
interface Link { joint: Joint, back: Quat, q: Quat, p: Vec }   // a joint, its rest turn undone, and where it is now

function skinOf(mesh: THREE.SkinnedMesh): Skin[] {
  const A = mesh.geometry.attributes, out: Skin[] = [], seen = new Set<string>()
  for (let i = 0; i < A.position.count; i++) {
    const by: [string, number][] = []
    for (let k = 0; k < 4; k++) { const w = A.skinWeight.getComponent(i, k); if (w > 0.01) by.push([mesh.skeleton.bones[A.skinIndex.getComponent(i, k)].name.replace("DEF-", ""), w]) }
    if (!by.length) continue
    by.sort((a, b) => b[1] - a[1])
    if (!/^(hand|thumb|f_).*R$/.test(by[0][0])) continue
    const p = new V().fromBufferAttribute(A.position, i), key = p.toArray().map(x => x.toFixed(4)).join()
    if (seen.has(key)) continue
    seen.add(key); out.push({ p, own: by[0][0], by })
  }
  return out
}

function fit(g: (name: string) => Joint, skin: Skin[], hold: Hold, size: number): Grip {
  const wrist = g("handR").restPos, a = hold.across * rad
  const shaft = new V(-Math.cos(a), 0, Math.sin(a))
  // `up` leads from the handle into the palm, `side` towards the thumb.
  const up = new V(0, 1, 0), side = new V().crossVectors(up, shaft)
  if (side.x < 0) side.negate()
  const mid = new V(hold.palm[0], 0, hold.palm[1]).add(wrist), rel = new V()
  // Height of a point above the skin of the handle.
  const over = (p: Vec) => { const s = rel.subVectors(p, mid).dot(shaft); return s < BUTT / size + hold.slide ? 1 : rel.addScaledVector(shaft, -s).length() - handleRadius((s - hold.slide) * size) / size }

  // Lower the handle from inside the palm until only soft skin touches it.
  const palm = skin.filter(v => v.own === "handR")
  let lo = 0, hi = 0.1
  for (let i = 0; i < 16; i++) { mid.y = wrist.y - (lo + hi) / 2; if (palm.some(v => over(v.p) < -PRESS)) lo = wrist.y - mid.y; else hi = wrist.y - mid.y }

  const bones = new Map<string, Quat>(), v = new V(), d = new V()
  const links = (names: string[]): Link[] => names.map(n => ({ joint: g(n), back: g(n).rest.clone().invert(), q: new Q(), p: new V() }))
  const chain = (ls: Link[], local: Quat[]) => ls.forEach((l, i) => {
    const pq = i ? ls[i - 1].q : l.joint.parent!.rest, pp = i ? ls[i - 1].p : l.joint.parent!.restPos
    l.q.copy(pq).multiply(local[i]); l.p.copy(l.joint.len).applyQuaternion(pq).add(pp)
  })
  // The skin that moves with some links, ready to be placed.
  const flesh = (names: string[], own: string[]) => skin.filter(s => own.includes(s.own)).map(s => ({ s, tip: s.own === names[2], by: s.by.map(([n, w]): [number, number] => [names.indexOf(n), w]) }))
  const place = (f: ReturnType<typeof flesh>[number], ls: Link[]) => {
    v.set(0, 0, 0)
    for (const [i, w] of f.by) {
      if (i < 0) { v.addScaledVector(f.s.p, w); continue }
      const l = ls[i]
      v.addScaledVector(d.subVectors(f.s.p, l.joint.restPos).applyQuaternion(l.back).applyQuaternion(l.q).add(l.p), w)
    }
    return v
  }

  FINGERS.forEach((f, n) => {
    const names = [1, 2, 3].map(i => `f_${f}0${i}R`), bend = [0, 0, 0], mine = names.map(b => flesh(names, [b])), ls = links(names)
    const local = () => names.map((b, i) => g(b).local.clone().multiply(i ? new Q() : new Q().setFromAxisAngle(Z, -hold.spread[n] * rad)).multiply(new Q().setFromAxisAngle(X, bend[i] * rad)))
    const hits = (i: number) => { chain(ls, local()); return mine[i].some(s => over(place(s, ls)) < -PRESS) }
    const close = (i: number) => {
      const most = [96, 108, 80][i]
      // A joint that starts inside the handle asks the one before it to open.
      while (i && bend[i - 1] > 0 && hits(i)) bend[i - 1] -= 2
      while (bend[i] < most && !hits(i)) bend[i] += 4
      if (bend[i] >= most && !hits(i)) return false
      let a = Math.max(0, bend[i] - 4), b = bend[i]
      for (let k = 0; k < 6; k++) { bend[i] = (a + b) / 2; if (hits(i)) b = bend[i]; else a = bend[i] }
      bend[i] = a
      return true
    }
    close(0); close(1)
    // If the tip curls past the handle, open the knuckle a little and try again.
    for (let k = 0; !close(2) && k < 5; k++) { bend[0] -= 5; bend[1] = bend[2] = 0; close(1) }
    local().forEach((l, i) => bones.set(names[i], l))
  })

  // The thumb has a saddle joint and two hinges. A short descent finds the bend
  // that lays its pad on the handle without any of it going in.
  const names = [1, 2, 3].map(i => `thumb0${i}R`), mine = flesh(names, names), ls = links(names)
  const around = hold.thumb.around * rad, out = side.clone().multiplyScalar(Math.sin(around)).addScaledVector(up, -Math.cos(around))
  const goal = mid.clone().addScaledVector(shaft, hold.thumb.along).addScaledVector(out, handleRadius(0) / size)
  const pose = [0, 0, 0, 0, 0], tip = new V(), along = new V()
  const thumb = () => names.map((b, i) => g(b).local.clone().multiply(i ? new Q().setFromAxisAngle(X, pose[i + 2] * rad) : new Q().setFromEuler(new THREE.Euler(pose[0] * rad, pose[1] * rad, pose[2] * rad))))
  // Penalties are in square metres, scaled so that skin inside the handle costs most.
  const cost = () => {
    chain(ls, thumb())
    let c = 0, near = 1
    for (const s of mine) { const h = over(place(s, ls)) + PRESS; if (h < 0) c += h * h * 40; if (s.tip) near = Math.min(near, Math.abs(h)) }
    along.set(0, 1, 0).applyQuaternion(ls[2].q)
    tip.copy(ls[2].p).addScaledVector(along, 0.022)
    c += near * near * 60 + Math.max(0, tip.distanceTo(goal) - 0.0095) ** 2 * 6
    c += (along.dot(shaft) - hold.thumb.flat) ** 2 * 0.004
    // Stay near the relaxed thumb, and never bend a joint too far either way.
    for (let i = 0; i < 5; i++) c += (pose[i] / 60) ** 2 * 0.00008
    c += Math.max(0, -pose[3] - 5) ** 2 * 1e-5 + Math.max(0, -pose[4] - 18) ** 2 * 1e-5 + Math.max(0, Math.abs(pose[1]) - 35) ** 2 * 1e-5 + Math.max(0, pose[3] - 60) ** 2 * 1e-5 + Math.max(0, pose[4] - 75) ** 2 * 1e-5
    return c
  }
  let best = cost()
  for (let step = 24; step > 0.5; step *= 0.5) for (let round = 0; round < 3; round++) for (let i = 0; i < 5; i++) for (const s of [step, -step]) {
    pose[i] += s
    const c = cost()
    if (c < best) best = c; else pose[i] -= s
  }
  thumb().forEach((l, i) => bones.set(names[i], l))

  // The strings' normal: out of the palm, turned towards the thumb.
  const f = hold.face * rad, normal = up.clone().multiplyScalar(-Math.cos(f)).addScaledVector(side, Math.sin(f))
  const r = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(shaft, normal), shaft, normal))
  return { at: mid.clone().addScaledVector(shaft, hold.slide).sub(wrist), q: r, bones }
}

const cache = new Map<string, [Grip, Grip]>()
// The forehand and the backhand grip for a player of this size, with a man's or a woman's slimmer hand.
export function gripsFor(g: (name: string) => Joint, mesh: THREE.SkinnedMesh, size: number, slim: boolean): [Grip, Grip] {
  const key = `${size.toFixed(3)} ${slim}`, old = cache.get(key)
  if (old) return old
  const skin = skinOf(mesh), [fore, back] = slim ? SLIM : [FORE, BACK], made: [Grip, Grip] = [fit(g, skin, fore, size), fit(g, skin, back, size)]
  cache.set(key, made)
  return made
}
