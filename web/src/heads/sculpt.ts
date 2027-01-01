// The skin of a head: a loft of horizontal sections, whose curves are the front
// and side silhouettes, with the features of the face shaped on it. Lengths are in
// millimetres around a point at ear height (y = 1.7 m). Features are placed on
// a common face, then `level` slides them to where each player has them. The rows
// of the mesh follow the edges of the lids and lips, so those have a thickness.
import * as THREE from "three"
import type { Face } from "./data"

export type V3 = [number, number, number]
export const RAD = Math.PI / 180, MID = 62
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
const bell = (d: number, s: number) => Math.exp(-(d * d) / (s * s))
const smax = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return b + (a - b) * h + k * h * (1 - h) }

// A smooth curve through [at, value] keys, in any order.
export function curve(points: number[][]): (x: number) => number {
  const keys = [...points].sort((a, b) => a[0] - b[0]), n = keys.length, slope = keys.map((_, i) => {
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
  const F = curve([[-140, 38 * thin], [-104, 42 * thin], [-94, 44 * thin], [-86, 52 * thin], [-79, f.chinZ - 17], [-74, f.chinZ - 4.5], [-66, f.chinZ], [-54, f.chinZ + 1], [-36, f.lipF], [-16, f.lipF + 1], [4, 88], [22, 89], [40, f.browZ], [MID, f.foreZ]])
  const B = curve([[-140, -70 * thin], [-100, -64 * thin], [-72, -62 * thin], [-50, -67], [-30, -78], [-6, -92], [22, f.backZ + 1], [MID, f.backZ]])
  const W = curve([[-140, f.neckBase], [-104, f.neckW], [-87, f.neckW + 1], [-80, f.jawW - 7], [-74, f.jawW - 2.5], [-60, mix(f.jawW, f.cheekW, 0.2)], [-34, mix(f.jawW, f.cheekW, 0.62)], [6, f.cheekW], [24, f.cheekW + 0.5], [42, f.templeW], [MID, f.skullW]])
  // Behind the jaw's angle the neck begins, narrower, up to the ear.
  const N = curve([[-140, f.neckBase], [-104, f.neckW], [-72, f.neckW], [-52, f.neckW + 2], [-30, mix(f.neckW, f.cheekW, 0.35)], [-6, mix(f.neckW, f.cheekW, 0.8)], [14, f.cheekW], [24, f.cheekW + 0.5], [42, f.templeW], [MID, f.skullW]])
  const Z = curve([[-140, -16], [-100, -10], [-72, 2], [-16, -4], [22, -7], [MID, -8]])
  const P = curve([[-140, 2], [-90, 2], [-72, f.chinP], [-40, mix(f.chinP, 2.25, 0.6)], [4, 2.3], [34, 2.4], [MID, 2.12]])
  const lift = curve([[-140, 0], [-104, 12], [-84, f.jawUp - 3], [-72, f.jawUp], [-50, f.jawUp * 0.74], [-16, f.jawUp * 0.28], [22, 0]])
  const level = curve([[-140, -140], [-100, -101], [-72, f.chinY], [-36, f.mouthY], [-16, f.noseY], [22, f.eyeY], [MID, MID], [138, f.top]])
  const mouth = (x: number) => { const u = Math.min(1.2, Math.abs(x) / f.mouthW); return f.smile * u * u - 0.5 * bell(x, 6) + 0.3 * bell(Math.abs(x) - 10, 6) }

  const bend = (x: number, y: number) => mouth(x) * bell(y + 36, 9 + Math.max(0, f.smile) * 1.3) * smooth(f.mouthW * 1.9, f.mouthW * 0.9, Math.abs(x))

  const bare = (a: number, y: number, o: V3): V3 => {
    let s = 1, wide = 1, q = y
    if (y > MID) { q = MID; const t = Math.min(1, (y - MID) / (138 - MID)); s = Math.max(0, 1 - t ** 1.8) ** (1 / 1.85); wide = Math.max(0, 1 - t ** 1.7) ** (1 / 1.75) }
    const c = Math.cos(a), n = Math.sin(a), p = c > 0 ? Math.max(1.85, P(q)) : 2.15, r = (Math.abs(n) ** p + Math.abs(c) ** p) ** (-1 / p)
    const zc = Z(q)
    o[0] = (c < 0 ? mix(W(q), N(q), smooth(0, 0.42, -c)) : W(q)) * wide * n * r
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

  // Nose: how far it stands out along the middle, and the half widths of its
  // flat ridge and of its foot.
  const ridge = curve([[46, 0], [37, f.bridge * 0.45], [27, f.bridge], [17, mix(f.bridge, f.noseH, 0.24) + f.hump * 0.6], [7, mix(f.bridge, f.noseH, 0.56) + f.hump], [-2, f.noseH * 0.9], [-7.5, f.noseH], [-11, f.noseH * 0.9], [-14, f.noseH * 0.55], [-17, 2.4], [-22, 0]])
  const flatW = curve([[36, 2], [26, f.bridgeW * 0.28], [8, f.bridgeW * 0.36], [-7, f.tipW * 0.4], [-16, 2.4]])
  const foot = curve([[40, 11], [27, f.bridgeW + 5.5], [8, f.bridgeW + 9], [-6, f.noseW * 0.9], [-17, f.noseW * 0.72]])
  const nose = (x: number, Y: number) => {
    const d = flatW(Y), t = clamp((x - d) / (foot(Y) - d))
    let z = ridge(Y) * (1 - t * t * (3 - 2 * t))
    const q = (x / (f.tipW * 0.98)) ** 2 + ((Y + 7.6 - f.tipUp) / 8) ** 2
    if (q < 1) z = smax(z, f.noseH + f.ball * 0.5 - 7 + 7 * Math.sqrt(1 - q), 2.5)
    const u = x - f.noseW + 5.6, v = Y + 10.2, w = ((u + v * 0.12) / 6) ** 2 + ((v - u * 0.15) / 7.2) ** 2
    if (w < 1) z = smax(z, (f.wing + 1.6) * Math.sqrt(1 - w) - 1.8, 2.6)
    return z - 0.35 * bell(Math.sqrt(w) - 1.1, 0.25) * smooth(f.noseW - 5, f.noseW, x + 0.5 * v) * smooth(-19, -14, Y)
  }
  const upper = curve([[0, 0.1], [0.14, 0.66], [0.38, 1], [0.7, 0.84], [1, 0.46], [1.2, 0.24], [2, 0]]), lower = curve([[0, 0.05], [0.14, 0.66], [0.42, 1], [0.75, 0.78], [1, 0.36], [1.3, 0.1], [2, 0]])

  // A muscle runs down each side of the neck, from behind the ear to the pit of
  // the throat, with the voice box between the two.
  const neck = (a: number, y: number, o: V3) => {
    const c = Math.cos(a), n = Math.sin(a), d = Math.abs(a) / RAD, on = smooth(-80, -98, y), path = mix(30, 96, smooth(-146, -78, y))
    const out = on * (f.throat * 0.7 + 1.5) * (bell(d - path, 15) - 0.7 * bell(d - path + 27, 14)) + on * f.throat * bell(d, 11) * bell(y + 113, 10)
    o[0] += n * out; o[2] += c * out
  }
  // y as it is on the common face, with the lips shut along y = -36.
  const skin = (a: number, y: number, o: V3): V3 => {
    bare(a, y, o)
    const front = smooth(0.05, 0.45, Math.cos(a))
    if (y < -80) neck(a, y, o)
    if (front === 0 || y < -100 || y > 120) return o
    const X = o[0], x = Math.abs(X), side = Math.sign(X), Y = y, cheeks = smooth(0.22, 0.75, Math.cos(a))
    let z = 0, dx = 0, dy = bend(X, y)
    // Brow ridge, sockets with a deeper corner beside the nose, temples.
    z += f.brow * bell(Y - f.browY + 3, 8) * (0.35 + 0.65 * smooth(4, 18, x)) * smooth(66, 46, x)
    z -= f.socket * Math.exp(-((((x - f.eyeX + 2) / 19) ** 2 + ((Y - 24) / 13) ** 2) ** 1.5))
    z -= f.socket * 0.25 * bell(x - 16, 6.5) * bell(Y - 25, 9)
    dx -= f.temple * bell(x - 64, 16) * bell(Y - 46, 16)
    // The cheekbone runs back and up towards the ear, with the hollow along its lower edge.
    const along = Y - 1 - (x - 40) * 0.22, bone = cheeks * f.cheek * bell(along, 14) * smooth(20, 44, x)
    z += bone * 0.6; dx += bone * 0.6
    const hollow = cheeks * f.hollow * bell(along + 30, 19) * smooth(26, 48, x)
    z -= hollow * 0.7; dx -= hollow * 0.8
    const full = cheeks * f.full * bell(x - 36, 19) * bell(Y + 20, 18)
    z += full * 0.7; dx += full * 0.35
    // The trough from the inner corner of the eye down across the cheek.
    z -= (0.8 + f.bag) * bell((Y - 13) + (x - 20) * 0.5, 4.5) * smooth(10, 18, x) * smooth(44, 28, x)
    // Muzzle, chin, and the crease from nose to mouth.
    z += f.muzzle * bell(X, 27) * bell(Y + 35, 18)
    z += f.chin * Math.exp(-(((X / (f.chinW * 1.25)) ** 2 + ((Y + 63) / 10) ** 2) ** 1.3))
    z -= 2.4 * bell(X, 19) * bell(Y + 52, 5.5)
    z -= f.cleft * bell(X, 3) * bell(Y + 66, 7)
    const crease = f.noseW + 3 + (-12 - Y) * 0.5
    z -= f.fold * bell(x - crease, 4.5) * smooth(-46, -34, Y) * smooth(-4, -12, Y)
    z += f.fold * 0.9 * bell(x - crease - 9, 9) * smooth(-46, -30, Y) * smooth(6, -10, Y)
    z -= f.dimple * bell(x - f.mouthW - 13 - (Y + 36) * 0.12, 3.4) * smooth(-64, -48, Y) * smooth(-12, -28, Y)
    // Nose with its nostrils, and the two edges of the philtrum under it.
    z += smax(0, nose(x, Y), 2.2)
    dy -= 0.9 * bell(X, 7) * bell(Y + 15, 3.5)
    const hole = ((x - f.noseW * 0.47 - (Y + 15) * 0.3) / (f.noseW * 0.3)) ** 2 + ((Y + 15.4 - x * 0.1) / 2.6) ** 2
    z -= 4 * Math.exp(-(hole ** 1.5))
    z += (0.5 * bell(x - 5, 2.8) - 0.45 * bell(X, 3)) * bell(Y + 25, 6)
    // Lips: full in the middle, and sunk into the cheek at the corners.
    const v = Y + 36, [up, lo] = lips(f, x), open = Math.max(0, 1 - (x / f.mouthW) ** 2) ** 0.55
    z += f.lipZ * 1.35 * open * (v > 0 ? upper(Math.min(2, v / (up + 0.01))) * (1 + 0.12 * bell(X, 4)) : lower(Math.min(2, -v / (lo + 0.01))) * (0.94 + 0.1 * bell(x - 6, 5)))
    z -= 1 * bell(x - f.mouthW, 5) * bell(v, 5)
    o[2] += z * front
    // The lids lie on the eyeball. Above them the skin of the brow hangs over the fold.
    const e = x - f.eyeX, u = e / f.eyeW
    if (Math.abs(e) < 26 && Math.abs(Y - 22) < 18) {
      const [top, low] = lids(f, x), c = fold(f, x), on = smooth(1.5, 1, u) * smooth(-1.2, -0.85, u)
      const plate = eyeZ(Math.max(x, f.eyeX - f.eyeW), Y) + 1.3, off = Math.max(0, Y - top - c, low - 1 - Y) + Math.max(0, Math.abs(e) - f.eyeW) * 0.9
      o[2] = mix(smax(o[2], plate, 2), plate, smooth(-f.eyeW - 7, -f.eyeW + 2, e) * smooth(f.eyeW + 6, f.eyeW - 1, e) * Math.exp(-((off / 4.5) ** 2)))
      const over = smooth(c * 0.95, c * 1.1 + 0.5, Y - top) * smooth(c + 13, c + 2, Y - top)
      o[2] += on * (f.hood * over - (0.5 + f.hood * 0.25) * bell(Y - top - c, 0.7))
      o[2] += on * f.bag * bell(Y - low + 4.5, 2.8)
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
// Height of the fold over the upper lid's edge: it starts low at the nose.
const fold = (f: Face, x: number) => { const u = (x - f.eyeX) / f.eyeW; return mix(0.9, f.crease, smooth(-1.1, -0.25, u)) * mix(1, 1.15, smooth(0.2, 1, u)) }
// Height of the upper and the lower lip at x.
export function lips(f: Face, x: number): [number, number] {
  const k = Math.max(0, 1 - (x / f.mouthW) ** 2)
  return [f.upH * (k ** 0.75 * 0.9 + k * (0.13 * bell(x - 4.5, 4) - 0.1 * bell(x, 2.6))), f.loH * k ** 0.62]
}

export class Build {
  pos: number[] = []; rest: number[] = []; nor: number[] = []; fx: number[] = []; lid: number[] = []; index: number[] = []
  get count() { return this.pos.length / 3 }
  put(p: V3, rest: V3, fx: number[], lid = [0, 0, 0, 0]) { this.pos.push(p[0] / 1000, 1.7 + p[1] / 1000, p[2] / 1000); this.rest.push(...rest); this.fx.push(...fx); this.lid.push(...lid); return this.count - 1 }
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
    g.setAttribute("lid", new THREE.Float32BufferAttribute(this.lid, 4))
    g.setIndex(this.index)
    return g
  }
}

// The rows of the mesh, from the neck up: a height on the common face, or a place
// by the lips or the lids. `in` rows lie behind the edge, out of sight.
type Row = { y: number } | { lip: number, in?: boolean } | { lid: number, in?: boolean }
const at = (...ys: number[]): Row[] => ys.map(y => ({ y }))
const ROWS: Row[] = [
  ...at(-140, -130, -120, -112, -105, -96, -88, -83, -79, -76, -73.5, -71, -68, -64.5, -61),
  ...[-2, -1.7, -1.4, -1.2, -1.07, -0.95, -0.78, -0.58, -0.38, -0.2, -0.07, -0.001].map(lip => ({ lip })), { lip: -0.001, in: true },
  { lip: 0.001, in: true }, ...[0.001, 0.08, 0.22, 0.42, 0.65, 0.85, 0.97, 1.1, 1.35, 1.7, 2].map(lip => ({ lip })),
  ...at(-19.5, -18.2, -17, -16, -15, -14, -12.5, -10.5, -8.5, -6, -3, 0, 3.5),
  ...[-1, -0.75, -0.52, -0.33, -0.18, -0.07, -0.001].map(lid => ({ lid })), { lid: -0.001, in: true },
  { lid: 0.001, in: true }, ...[0.001, 0.25, 0.7, 0.93, 1.1, 1.4, 1.5, 1.66, 1.83, 2].map(lid => ({ lid })),
  ...at(40, 43.5, 47.5, 52, 57, MID, 70, 79, 88, 98, 110), // The hair covers the rest.
]
const HALF = (() => {
  const half: number[] = []
  for (let a = 1.05; a < 36; a += 1.22) half.push(a)
  half.push(38.5, 42, 46.5, 52, 58.5, 66, 74, 83, 93, 105, 120, 138, 158)
  return half
})()

// fx: how a point follows the mouth (up 1, down -1), the brow, its height over
// the hairline in millimetres, and how open it is to the light. lid: the way to
// the shut eye (up and forwards), how far the lower lid rises with effort, and
// what the point is: 0 skin, 1 behind a lid, 2 to 3 inside the mouth, 4 to 5 a lash.
// `thick` is the depth of the hair at a point: skin well below it is left out.
export function skinGeometry(l: Loft, over: (a: number, y: number) => number, thick: (a: number, y: number) => number): THREE.BufferGeometry {
  const b = new Build(), f = l.f, p: V3 = [0, 0, 0], q: V3 = [0, 0, 0]
  // Columns are nudged so that one runs through each corner of the eyes and mouth.
  const angle = (x: number, y: number) => { let lo = 0, hi = 1.4; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; l.bare(m, y, q); if (q[0] < x) lo = m; else hi = m } return lo / RAD }
  const snap = (y: number, ...xs: number[]) => {
    const keys = [[0, 0], ...xs.map(x => { const a = angle(x, y), i = HALF.reduce((n, h, k) => Math.abs(h - a) < Math.abs(HALF[n] - a) ? k : n, 0); return [HALF[i], a - HALF[i]] }), [60, 0]]
    return HALF.map(a => { const k = Math.max(1, keys.findIndex(v => v[0] >= a)); return a >= 60 ? 0 : mix(keys[k - 1][1], keys[k][1], (a - keys[k - 1][0]) / (keys[k][0] - keys[k - 1][0])) })
  }
  const eye = snap(22, f.eyeX - f.eyeW, f.eyeX + f.eyeW), lip = snap(-36, f.mouthW), half = HALF.length, cols = half * 2 + 2
  const buried: boolean[] = []
  for (const row of ROWS) for (let i = 0; i < cols; i++) {
    const s = i < half ? -1 : 1, k = i < half ? half - 1 - i : i - half - 1, mid = i === half
    const near = "y" in row ? row.y : "lip" in row ? -36 : 22
    const a = (mid ? 0 : k >= half ? 180 : s * (HALF[k] + eye[k] * smooth(-10, 8, near) * smooth(62, 40, near) + lip[k] * smooth(-10, -22, near) * smooth(-66, -56, near))) * RAD
    l.bare(a, near, p)
    const x = Math.abs(p[0]), front = Math.cos(a) > 0 ? 1 : 0
    let y = near, back = 0, kind = 0, shut = 0, rise = 0
    if ("lip" in row) {
      const t = Math.abs(row.lip), up = row.lip > 0, far = 1.6 * smooth(f.mouthW - 2, f.mouthW + 11, x), tall = lips(f, x)[up ? 0 : 1] + far * (up ? 3 : 4), end = up ? 15 : 23
      y = -36 + (up ? 1 : -1) * (t <= 1 ? t * tall : mix(tall, end, t - 1))
      if (row.in) { back = 6 * smooth(1, 0.8, x / f.mouthW) * front; kind = up ? 2 : 3 }
    } else if ("lid" in row) {
      const t = Math.abs(row.lid), up = row.lid > 0, [top, low] = lids(f, x), far = smooth(f.eyeW, f.eyeW + 9, Math.abs(x - f.eyeX)), c = mix(fold(f, x), 3.2, far)
      const from = up ? top + far * 0.6 : low - far * 0.6
      y = up ? t <= 1.4 ? from + t * c : mix(from + 1.4 * c, 37, (t - 1.4) / 0.6) : mix(from, 7, t)
      const gap = top - low
      if (row.in) { back = Math.min(2.8, gap * 2) * front; kind = back > 0 ? 1 : 0 }
      if (up) shut = front * (low + 0.25 - top) * (t <= 1.1 ? 1 - 0.4 * t / 1.1 : 0.6 * smooth(1.75, 1.1, t))
      else rise = front * f.lidLo * 0.35 * (gap / (f.lidUp + f.lidLo)) * (1 - t)
    }
    l.skin(a, y, p)
    const reach = front * mix(smooth(f.mouthW * 1.7, f.mouthW * 0.75, x), Math.sqrt(Math.max(0, 1 - (x / f.mouthW) ** 2)), bell(y + 36, 11))
    const above = "lip" in row ? row.lip > 0 : y > -36
    const talk = above ? reach * smooth(-19, -34, y) * 0.15 : -reach * smooth(-88, -76, y) * mix(0.75, 1, smooth(-60, -44, y))
    const brow = front * bell(y - f.browY, 9) * smooth(52, 30, x), roll = shut ? l.eyeZ(x, y + shut) - l.eyeZ(x, y) : 0
    buried.push(over(a, l.level(p[1])) > 9 && thick(a, y) > 2)
    b.put([p[0], l.level(p[1]), back && "lid" in row ? mix(p[2], l.eyeZ(x, y) - 1.5, Math.min(1, back)) : p[2] - back], [p[0], y, p[2]], [talk, brow, over(a, l.level(p[1])), 1], [shut, roll, rise, kind])
  }
  const rows = ROWS.length, same = (u: number, v: number) => Math.abs(b.pos[u * 3] - b.pos[v * 3]) + Math.abs(b.pos[u * 3 + 1] - b.pos[v * 3 + 1]) + Math.abs(b.pos[u * 3 + 2] - b.pos[v * 3 + 2]) < 2e-5
  const tri = (u: number, v: number, w: number) => { if (!same(u, v) && !same(v, w) && !same(u, w)) b.index.push(u, v, w) }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < cols; i++) {
    const u = j * cols + i, v = j * cols + (i + 1) % cols, w = u + cols, x = v + cols
    if (buried[u] && buried[v] && buried[w] && buried[x]) continue
    tri(u, v, w); tri(v, x, w)
  }
  b.shade(0, 0)
  // Where the rows of an opening meet again past its corner, both sides share a normal.
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows;) {
    let n = 1; const sum = [0, 0, 0], add = (k: number) => { for (let c = 0; c < 3; c++) sum[c] += b.nor[(k * cols + i) * 3 + c] }
    add(j)
    while (j + n < rows && same(j * cols + i, (j + n) * cols + i)) { add(j + n); n++ }
    if (n > 1) { const l = Math.hypot(...sum) || 1; for (let k = j; k < j + n; k++) for (let c = 0; c < 3; c++) b.nor[(k * cols + i) * 3 + c] = sum[c] / l }
    j += n
  }
  // The teeth face forwards, whatever the folds of the lips around them do.
  for (let v = 0; v < rows * cols; v++) if (b.lid[v * 4 + 3] >= 2) { const a = b.pos[v * 3] * 12, l = Math.hypot(a, 1); b.nor[v * 3] = a / l; b.nor[v * 3 + 1] = 0; b.nor[v * 3 + 2] = 1 / l }
  cavities(b, cols, rows)
  for (const s of [1, -1]) ear(b, l, s)
  const bare = b.index.length
  for (const s of [1, -1]) lashes(b, l, s)
  const g = b.geometry()
  g.userData.bare = bare // the face without its lashes, for tools/face/check.mjs
  return g
}

// Less light reaches a point that lies deeper than the skin around it.
function cavities(b: Build, cols: number, rows: number) {
  const P = Float64Array.from(b.pos, v => v * 1000), N = b.nor, near = 3.5, far = 10
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = (j * cols + i) * 3, x = P[v], y = P[v + 1], z = P[v + 2]
    let small = 0, large = 0
    for (let way = 0; way < 4; way++) {
      const di = way === 0 ? 1 : way === 1 ? cols - 1 : 0, dj = way === 2 ? 1 : way === 3 ? -1 : 0
      let u = v, ii = i, jj = j, d = 0, seen = false
      for (let n = 1; n < 14; n++) {
        ii = (ii + di) % cols; jj += dj
        if (jj < 0 || jj >= rows) break
        u = (jj * cols + ii) * 3; d = (P[u] - x) ** 2 + (P[u + 1] - y) ** 2 + (P[u + 2] - z) ** 2
        if (!seen && d > near * near) { seen = true; small += rise(u) / Math.sqrt(d) }
        if (d > far * far) break
      }
      if (!seen) small += rise(u) / near
      large += rise(u) / Math.max(far, Math.sqrt(d))
    }
    function rise(u: number) { return (P[u] - x) * N[v] + (P[u + 1] - y) * N[v + 1] + (P[u + 2] - z) * N[v + 2] }
    b.fx[v / 3 * 4 + 3] = clamp(1 - 0.9 * (Math.max(0, small / 4 - 0.02) + Math.max(0, large / 4 - 0.02)), 0.25, 1)
  }
}

// The lashes of the upper lid, each a thin triangle that curls up.
function lashes(b: Build, l: Loft, s: number) {
  const f = l.f, n = 26
  for (let i = 0; i < n; i++) {
    const first = b.count, u = mix(-0.8, 1.02, i / (n - 1)), x = f.eyeX + u * f.eyeW, [top, low] = lids(f, x), fan = u * 0.5 + 0.12 * Math.sin(i * 2.4)
    const len = (1.2 + f.lash * 2.1) * mix(0.45, 1, smooth(-0.9, 0.7, u)) * (0.88 + 0.12 * Math.sin(i * 5.1)), z = l.eyeZ(x, top) + 1.2
    for (const [w, k] of [[-0.16, 0], [0.16, 0], [0.09, 0.6], [0, 1]]) {
      b.put([s * (x + w + fan * len * k), l.level(top) + len * (0.5 * k * k - 0.12 * k), z + len * 0.8 * k], [s * x, top, z], [0, 0, -99, 1], [low + 0.25 - top - len * 0.6 * k, l.eyeZ(x, low) - l.eyeZ(x, top), 0, 4])
      b.nor.push(0, 0, 1)
    }
    b.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
}

// An ear is a dish on its own plane. The rings run from the bowl over the inner
// fold, the groove and the curled rim round to the back: [share of the outline, height].
const RINGS = [[0, -5], [0.18, -5.2], [0.34, -4.6], [0.46, -1.5], [0.55, 2.2], [0.63, 2.9], [0.72, 1], [0.8, 0.1], [0.87, 1.6], [0.93, 4.6], [0.98, 4.9], [1.02, 3], [0.99, 0], [0.82, -4.5], [0.45, -13]]
function ear(b: Build, l: Loft, s: number) {
  const f = l.f, first = b.count, from = b.index.length, n = 26, at: V3 = [0, 0, 0]
  l.bare(94 * RAD, 2, at)
  const outline = (q: number) => { // Angle from the top, turning backwards.
    const c = Math.cos(q), k = Math.sin(q)
    return [k > 0 ? 20 * k * (1 + 0.22 * c) : 12 * k * (1 - 0.1 * c) * (1 + 0.35 * c * c), c > 0 ? 31 * c : 33 * c]
  }
  const yaw = f.earOut * RAD, lean = 0.2
  RINGS.forEach(([r, h], j) => {
    for (let i = 0; i < n; i++) {
      const q = i / n * Math.PI * 2, c = Math.cos(q), [ox, oy] = outline(q), front = smooth(-0.35, -0.9, Math.sin(q)), lobe = smooth(-0.6, -0.92, c)
      // The bowl sits low and forward; the lobe is a soft pad, the front edge joins the cheek.
      let u = ox * r - (1 - r) * 3.5, v = oy * r - (1 - r) * 5, k = h
      if (j > 2 && j < 12) k = mix(k, j < 9 ? 1.5 : 2.2, lobe)
      // The inner fold flattens out and forks at the top, where a shallow hollow lies between.
      if (j >= 3 && j < 7) k = mix(k, -0.4, smooth(0.75, 0.98, c) * 0.9)
      // In front only the small flap over the canal stands up, and the rim runs into the bowl over it.
      if (j > 2 && j < 12) k = mix(k, 0.6 + 3.4 * bell(c + 0.22, 0.28) * smooth(0.95, 0.5, r) - 1.2 * bell(c - 0.25, 0.2) * smooth(0.9, 0.5, r), front)
      u *= f.ear; v *= f.ear
      const bu = u * Math.cos(lean) + v * Math.sin(lean), bv = v * Math.cos(lean) - u * Math.sin(lean)
      const out = (bu + 12) * Math.sin(yaw) + k * Math.cos(yaw), back = (bu + 12) * Math.cos(yaw) - k * Math.sin(yaw) - 10
      const p: V3 = [s * (at[0] + 0.6 + out), l.level(8) + bv, at[2] - back]
      b.put(p, [p[0], 200, 0], [0, 0, -99, j < 4 ? mix(0.15 + j * 0.2, 0.8, front * 0.5) : j === 6 || j === 7 ? 0.62 : 1])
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
      const x = l.f.eyeX + (i / (n - 1) * 2 - 1) * (l.f.eyeW + 7), y = 22 + (j / (m - 1) * 2 - 1) * 11
      b.put([s * x, l.level(y), l.eyeZ(x, y)], [s * x, y, 0], [0, 0, 0, 1])
    }
    b.grid(first, n, m, false, s < 0)
    b.shade(from, first)
  }
  return b.geometry()
}
