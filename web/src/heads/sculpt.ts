// The skin of a head: a loft of horizontal sections, whose curves are the front
// and side silhouettes, with the features pushed out of it. Lengths are in
// millimetres around a point at ear height (y = 1.7 m). Features are placed on
// a common face, then `level` slides them to where each player has them.
import * as THREE from "three"
import type { Face } from "./data"

export type V3 = [number, number, number]
export const RAD = Math.PI / 180, MID = 62
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
const bell = (d: number, s: number) => Math.exp(-(d * d) / (s * s))
const smax = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return b + (a - b) * h + k * h * (1 - h) }

// A smooth curve through [at, value] keys.
export function curve(keys: number[][]): (x: number) => number {
  const n = keys.length, slope = keys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0
    const a = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]), b = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0])
    return a * b <= 0 ? 0 : 2 * a * b / (a + b)
  })
  return x => {
    if (x <= keys[0][0]) return keys[0][1]
    if (x >= keys[n - 1][0]) return keys[n - 1][1]
    let i = 0
    while (x > keys[i + 1][0]) i++
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t
    return keys[i][1] * (2 * t3 - 3 * t2 + 1) + slope[i] * h * (t3 - 2 * t2 + t) + keys[i + 1][1] * (3 * t2 - 2 * t3) + slope[i + 1] * h * (t3 - t2)
  }
}

export interface Loft {
  f: Face
  // Bare skull at an angle around the head (0 is the front) and a height.
  bare(a: number, y: number, out: V3): V3
  // The same with the features of the face.
  skin(a: number, y: number, out: V3): V3
  eyeZ(x: number, y: number): number
  // How far the line of the lips bends the row at y.
  bend(x: number, y: number): number
  level(y: number): number
}

export function loft(f: Face): Loft {
  const thin = f.neckBase / 54
  const F = curve([[-140, 38 * thin], [-104, 42 * thin], [-90, 48 * thin], [-80, f.chinZ - 20], [-74, f.chinZ - 6], [-66, f.chinZ], [-54, f.chinZ + 1], [-36, f.lipF], [-16, f.lipF + 1], [4, 88], [22, 89], [40, f.browZ], [MID, f.foreZ]])
  const B = curve([[-140, -70 * thin], [-100, -67 * thin], [-72, -74], [-36, -85], [-16, -91], [22, f.backZ + 1], [MID, f.backZ]])
  const W = curve([[-140, f.neckBase], [-104, f.neckW], [-88, f.neckW], [-76, f.jawW - 3], [-66, f.jawW], [-34, mix(f.jawW, f.cheekW, 0.6)], [6, f.cheekW], [24, f.cheekW + 0.5], [42, f.templeW], [MID, f.skullW]])
  const Z = curve([[-140, -16], [-100, -10], [-72, 2], [-16, -4], [22, -7], [MID, -8]])
  const P = curve([[-140, 2], [-90, 2], [-72, f.chinP], [-40, mix(f.chinP, 2.25, 0.6)], [4, 2.3], [42, 2.5], [MID, 2.45]])
  const lift = curve([[-140, 0], [-104, 12], [-84, f.jawUp - 3], [-72, f.jawUp], [-50, f.jawUp * 0.74], [-16, f.jawUp * 0.28], [22, 0]])
  const level = curve([[-140, -140], [-100, -101], [-72, f.chinY], [-36, f.mouthY], [-16, f.noseY], [22, f.eyeY], [MID, MID], [138, f.top]])
  const mouth = (x: number) => { const u = Math.min(1.2, Math.abs(x) / f.mouthW); return f.smile * u * u - 0.5 * bell(x, 6) + 0.3 * bell(Math.abs(x) - 10, 6) }

  const bend = (x: number, y: number) => mouth(x) * bell(y + 36, 9 + Math.max(0, f.smile) * 1.3) * smooth(f.mouthW * 1.9, f.mouthW * 0.9, Math.abs(x))

  const bare = (a: number, y: number, o: V3): V3 => {
    let s = 1, wide = 1, q = y
    if (y > MID) { q = MID; const t = Math.min(1, (y - MID) / (138 - MID)); s = Math.max(0, 1 - t ** 2) ** (1 / 2.05); wide = Math.max(0, 1 - t ** 1.75) ** (1 / 1.9) }
    const c = Math.cos(a), n = Math.sin(a), p = c > 0 ? Math.max(1.85, P(q)) : 2.15, r = (Math.abs(n) ** p + Math.abs(c) ** p) ** (-1 / p)
    const zc = Z(q)
    o[0] = W(q) * wide * n * r
    o[2] = zc + (c > 0 ? F(q) - zc : zc - B(q)) * s * c * r
    o[1] = y + lift(q) * (c > 0 ? (n * n) ** f.jawK : 1)
    return o
  }
  const at: V3 = [0, 0, 0]
  // Where the front of the eyeball sits under the brow.
  let eyeFront = 0
  { let lo = 0, hi = 1.2; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; bare(m, 22, at); if (at[0] < f.eyeX) lo = m; else hi = m } eyeFront = at[2] - f.eyeIn }
  const eyeZ = (x: number, y: number) => {
    const u = Math.abs(x) - f.eyeX, d = 1 - (u / 18.5) ** 2 - ((y - 22) / 14) ** 2
    return eyeFront - u * 0.24 + 12.5 * (Math.sqrt(Math.max(0, d)) - 1) - Math.max(0, -d) * 14
  }

  const skin = (a: number, y: number, o: V3): V3 => {
    bare(a, y, o)
    const front = smooth(0.05, 0.45, Math.cos(a))
    if (front === 0 || y < -100 || y > 120) return o
    const X = o[0], x = Math.abs(X), side = Math.sign(X), soft = Math.sqrt(X * X + 40) - 1 // no crease down the middle
    let z = 0, dx = 0, dy = 0
    const Y = y, cheeks = smooth(0.28, 0.8, Math.cos(a))
    dy += bend(X, y)
    // Brow, sockets, cheeks.
    z += f.brow * bell(Y - f.browY + 3, 8) * bell(Math.max(0, x - 22), 22) * (1 - 0.3 * bell(X, 9))
    z -= f.socket * bell(soft - f.eyeX + 3, 17) * bell(Y - 24, 12)
    z -= f.socket * 0.15 * bell(soft - 14, 8) * bell(Y - 26, 9)
    const bone = cheeks * f.cheek * bell(x - f.eyeX - 16, 19) * bell(Y - 2, 16)
    z += bone * 0.75; dx += bone * 0.6
    const full = cheeks * f.full * bell(x - 38, 20) * bell(Y + 22, 20)
    z += full * 0.8; dx += full * 0.5
    const hollow = cheeks * f.hollow * bell(x - 46, 17) * bell(Y + 30, 20)
    z -= hollow * 0.7; dx -= hollow * 0.7
    dx -= f.temple * bell(x - 64, 16) * bell(Y - 46, 16)
    // Muzzle, chin, and the crease from nose to mouth.
    z += f.muzzle * bell(X, 25) * bell(Y + 34, 17)
    z += f.chin * bell(X, f.chinW) * bell(Y + 64, 10)
    z -= 2.2 * bell(X, 17) * bell(Y + 52, 5)
    z -= f.cleft * bell(X, 3) * bell(Y + 66, 7)
    const crease = f.noseW + 4 + (-16 - Y) * 0.5
    z -= f.fold * bell(x - crease, 4) * smooth(-46, -34, Y) * smooth(-6, -14, Y)
    z += f.fold * 0.8 * bell(x - crease - 8, 8) * smooth(-44, -30, Y) * smooth(4, -10, Y)
    // Nose: a ridge that grows towards the tip, a ball, and two wings.
    const t = clamp((34 - Y) / 46), under = smooth(-21.5, -8.5, Y - 0.2 * x)
    const ridge = mix(f.bridge, f.noseH, t ** 1.25) + f.hump * bell(t - 0.42, 0.22), w = mix(f.bridgeW, f.tipW, t ** 1.4)
    const top = smooth(44, 30, Y)
    z += ridge * top * under * (0.3 * Math.exp(-((x / (w * 1.3)) ** 2.2)) + 0.7 * bell(X, w * 2.1))
    z += f.ball * 1.35 * under * bell(X, f.tipW) * bell(Y + 6, 8.5)
    const wing = bell(x - f.noseW + 5.5, 5.4) * bell(Y + 11, 6.8) * smooth(-18.5, -13.5, Y)
    z += f.wing * wing
    dx += 1.4 * wing
    z -= 2 * bell(x - f.noseW - 2.4, 2.4) * bell(Y + 11, 7)
    // The tip hangs a little below the wings, and the nostrils cut in.
    dy += (f.tipUp - 2.2) * bell(X, f.tipW * 0.85) * bell(Y + 13, 6)
    z -= 2 * bell(x - f.noseW * 0.45, 3.4) * bell(Y + 16.2, 1.7)
    z += (0.7 * bell(x - 4.6, 2.2) - 1.1 * bell(X, 2.4)) * bell(Y + 25, 6)
    // Lips.
    const u = Math.min(1, x / f.mouthW), open = Math.sqrt(1 - u * u), v = Y + 36
    z += f.lipZ * open * (0.9 * bell(v - f.upH * 0.55, f.upH * 0.7) + 1.1 * bell(v + f.loH * 0.5, f.loH * 0.66) * (0.86 + 0.18 * bell(x - 6, 6)))
    z -= 1.8 * Math.sqrt(open) * bell(v, 1.9)
    z -= 1.8 * bell(x - f.mouthW - 0.5, 3.5) * bell(v - f.smile, 4)
    // The edge of the jaw: the neck tucks in under it.
    const edge = smooth(0.35, 0.8, Math.abs(Math.sin(a)))
    dx += edge * (0.6 * bell(Y + 68, 12) - 3.2 * bell(Y + 86, 9))
    o[2] += z * front
    // Lids follow the eyeball; the fold above them hangs forward.
    const e = x - f.eyeX
    if (Math.abs(e) < 24 && Math.abs(Y - 22) < 17) {
      o[2] = smax(o[2], eyeZ(X, Y) + 0.9, 2.2)
      const lid = lids(f, x)
      const over = smooth(lid[0] + f.crease - 0.8, lid[0] + f.crease + 1.6, Y) * smooth(lid[0] + f.crease + 13, lid[0] + f.crease + 3, Y)
      o[2] += (f.hood * over - 0.7 * bell(Y - lid[0] - f.crease, 1.1)) * smooth(20, 11, Math.abs(e))
      o[2] += f.bag * bell(Y - lid[1] + 4.5, 2.6) * smooth(17, 8, Math.abs(e))
    }
    o[0] += side * dx * front
    o[1] += dy * front
    return o
  }
  return { f, bare, skin, eyeZ, bend, level }
}

// Upper and lower edge of the open eye at a distance x from the middle of the face.
export function lids(f: Face, x: number): [number, number] {
  const u = clamp((x - f.eyeX) / f.eyeW, -1, 1), slant = 22 + f.slant * u
  return [slant + f.lidUp * (1 - Math.abs(u + 0.12 * (1 - u * u)) ** 2.3), slant - f.lidLo * (1 - Math.abs(u - 0.15 * (1 - u * u)) ** 2.2)]
}

export class Build {
  pos: number[] = []; rest: number[] = []; nor: number[] = []; fx: number[] = []; index: number[] = []
  get count() { return this.pos.length / 3 }
  put(p: V3, rest: V3, fx: number[]) { this.pos.push(p[0] / 1000, 1.7 + p[1] / 1000, p[2] / 1000); this.rest.push(...rest); this.fx.push(...fx); return this.count - 1 }
  grid(first: number, cols: number, rows: number, wrap: boolean, flip = false) {
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < (wrap ? cols : cols - 1); i++) {
      const a = first + j * cols + i, b = first + j * cols + (i + 1) % cols, c = a + cols, d = b + cols
      if (flip) this.index.push(a, c, b, b, c, d); else this.index.push(a, b, c, b, d, c)
    }
  }
  // Smooth normals for the vertices added since `first`.
  shade(from: number, first: number) {
    const n = new Float64Array(this.pos.length), p = this.pos
    for (let i = from; i < this.index.length; i += 3) {
      const [a, b, c] = [this.index[i] * 3, this.index[i + 1] * 3, this.index[i + 2] * 3]
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z }
    }
    for (let i = first * 3; i < p.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; this.nor.push(n[i] / l, n[i + 1] / l, n[i + 2] / l) }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute("rest", new THREE.Float32BufferAttribute(this.rest, 3))
    g.setAttribute("fx", new THREE.Float32BufferAttribute(this.fx, 4))
    g.setIndex(this.index)
    return g
  }
}

const ROWS = (() => {
  const r = [-140, -122, -106, -96, -89, -84, -80, -77, -74, -71, -67, -62, -57, -53, -50, -47.5, -45, -42.5, -40, -38, -36.9, -35.1, -34, -32, -30, -27.5, -25, -22, -19.6, -18, -17, -16, -15, -13.8, -12, -9.5, -6.5, -3, 1, 5, 9, 12]
  for (let y = 14; y <= 36; y += 1.7) r.push(y)
  r.push(38, 41, 45, 50, 56)
  r.push(MID, 70, 78, 86, 94, 102, 110) // The hair covers the rest.
  return r
})()
const COLS = (() => {
  const half: number[] = []
  for (let a = 1.05; a < 46; a += 2.1) half.push(a)
  half.push(50, 55, 61, 68, 76, 86, 98, 114, 132, 150, 166)
  return [...half.map(a => -a).reverse(), 0, ...half, 180].map(a => a * RAD)
})()

// fx: how a point follows the mouth (up 1, down -1), the brow, its height over
// the hairline in millimetres, and how open it is to the light.
export function skinGeometry(l: Loft, over: (a: number, y: number) => number): THREE.BufferGeometry {
  const b = new Build(), f = l.f, p: V3 = [0, 0, 0], cols = COLS.length
  for (const y of ROWS) for (const a of COLS) {
    l.skin(a, y, p)
    const front = Math.cos(a) > 0 ? 1 : 0, x = Math.abs(p[0])
    const reach = front * mix(smooth(f.mouthW * 1.7, f.mouthW * 0.75, x), Math.sqrt(Math.max(0, 1 - (x / f.mouthW) ** 2)), bell(y + 36, 11))
    const talk = y > -36 ? reach * smooth(-19, -34, y) * 0.15 : -reach * smooth(-88, -76, y) * mix(0.75, 1, smooth(-60, -44, y))
    const brow = front * bell(y - f.browY, 9) * smooth(52, 30, x)
    const ao = 1 - front * (0.2 * bell(x - f.eyeX + 14, 9) * bell(y - 24, 9) + 0.4 * bell(x - f.noseW, 7) * bell(y + 18, 4) + 0.22 * bell(x - f.noseW - 3, 3) * bell(y + 11, 6) + 0.3 * bell(x, 15) * bell(y + 47.5, 4)) - 0.5 * smooth(-70, -86, y) * smooth(-135, -96, y)
    b.put([p[0], l.level(p[1]), p[2]], [p[0], p[1] - (front && l.bend(p[0], y)), p[2]], [talk, brow, over(a, l.level(p[1])), ao])
  }
  b.grid(0, cols, ROWS.length, true)
  b.shade(0, 0)
  for (const s of [1, -1]) ear(b, l, s)
  return b.geometry()
}

// Rings from the middle out over the rim and round the back:
// [share of the outline, height off the ear's plane].
const RINGS = [[0, -2.6], [0.20, -2.6], [0.36, -1.6], [0.50, 2.6], [0.62, 3.2], [0.74, 0.6], [0.84, 1.2], [0.92, 4.6], [1.0, 3.6], [0.99, 0], [0.80, -4.5], [0.45, -13]]
function ear(b: Build, l: Loft, s: number) {
  const f = l.f, first = b.count, from = b.index.length, n = 24, at: V3 = [0, 0, 0]
  l.bare(94 * RAD, 2, at)
  const outline = (q: number) => { // Angle from the top, turning backwards.
    const c = Math.cos(q), k = Math.sin(q)
    return [k > 0 ? 19 * k * (1 + 0.2 * c) : 12 * k * (1 - 0.1 * c) * (1 + 0.35 * c * c), 31 * c]
  }
  const yaw = f.earOut * RAD, lean = 0.2
  RINGS.forEach(([r, h], j) => {
    for (let i = 0; i < n; i++) {
      const q = i / n * Math.PI * 2, [ox, oy] = outline(q), front = smooth(-0.2, -0.9, Math.sin(q)), lobe = smooth(-0.55, -0.95, Math.cos(q))
      // The bowl sits low and forward; the lobe is flat, the front edge joins the cheek.
      let u = ox * r - (1 - r) * 3, v = oy * r - (1 - r) * 4, k = h
      if (j > 2 && j < 9) k = mix(k, 1.4, Math.max(lobe * 0.9, front * 0.85))
      if (j >= 3 && j < 6) k *= smooth(-1.1, 0.5, Math.cos(q)) * 0.6 + 0.4
      u *= f.ear; v *= f.ear
      const bu = u * Math.cos(lean) + v * Math.sin(lean), bv = v * Math.cos(lean) - u * Math.sin(lean)
      const out = (bu + 12) * Math.sin(yaw) + k * Math.cos(yaw), back = (bu + 12) * Math.cos(yaw) - k * Math.sin(yaw) - 10
      const p: V3 = [s * (at[0] + 0.6 + out), l.level(10) + bv, at[2] - back]
      b.put(p, [p[0], 200, 0], [0, 0, -99, j < 3 ? 0.12 + j * 0.3 : j === 5 || j === 6 ? 0.78 : 1])
    }
  })
  b.grid(first, n, RINGS.length, true, s < 0)
  b.shade(from, first)
}

export function eyeGeometry(l: Loft): THREE.BufferGeometry {
  const b = new Build(), n = 19, m = 11
  for (const s of [1, -1]) {
    const first = b.count, from = b.index.length
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      // The first column reaches in behind the nose, or the opening shows daylight from the side.
      const at = l.f.eyeX + (i / (n - 1) * 2 - 1) * (l.f.eyeW + 7), x = i ? at : at - 14, y = 22 + (j / (m - 1) * 2 - 1) * 11
      b.put([s * x, l.level(y), l.eyeZ(at, y) + (i ? 0 : 3)], [s * x, y, 0], [0, 0, 0, 1])
    }
    b.grid(first, n, m, false, s < 0)
    b.shade(from, first)
  }
  return b.geometry()
}
