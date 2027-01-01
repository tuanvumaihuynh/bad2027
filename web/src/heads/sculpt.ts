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

export interface Skull {
  // The head without its face and ears, at an angle around it (0 is the front) and a height.
  bare(a: number, y: number, out: V3): V3
  level(y: number): number
  // The angle around the head, as `bare` takes it, of a point.
  angle(x: number, z: number): number
  lobe: V3 // the tip of the right ear's lobe
}

// The front and side silhouettes that a player's numbers describe, as a loft of
// horizontal sections. base.ts bends the common head to fit them.
export function outline(f: Face): Pick<Skull, "bare" | "level"> {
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
  return { bare, level }
}

// Upper and lower edge of the open eye at a distance x from the middle of the face.
export function lids(f: Face, x: number): [number, number] {
  const u = clamp((x - f.eyeX) / f.eyeW, -1, 1), slant = 22 + f.slant * u
  return [slant + f.lidUp * (1 - Math.abs(u + 0.12 * (1 - u * u)) ** 2.3), slant - f.lidLo * (1 - Math.abs(u - 0.15 * (1 - u * u)) ** 2.2)]
}
// Height of the upper and the lower lip at x.
export function lips(f: Face, x: number): [number, number] {
  const k = Math.max(0, 1 - (x / f.mouthW) ** 2)
  return [f.upH * (k ** 0.75 * 0.9 + k * (0.13 * bell(x - 4.5, 4) - 0.1 * bell(x, 2.6))), f.loH * k ** 0.62]
}

export class Build {
  pos: number[] = []; rest: number[] = []; nor: number[] = []; fx: number[] = []; lid: number[] = []; index: number[] = []
  get count() { return this.pos.length / 3 }
  move(i: number, p: V3) { this.pos[i * 3] = p[0] / 1000; this.pos[i * 3 + 1] = 1.7 + p[1] / 1000; this.pos[i * 3 + 2] = p[2] / 1000 }
  at(i: number): V3 { return [this.pos[i * 3] * 1000, (this.pos[i * 3 + 1] - 1.7) * 1000, this.pos[i * 3 + 2] * 1000] }
  put(p: V3, rest: V3, fx: number[], lid = [0, 0, 0, 0]) { this.pos.push(p[0] / 1000, 1.7 + p[1] / 1000, p[2] / 1000); this.rest.push(...rest); this.fx.push(...fx); this.lid.push(...lid); return this.count - 1 }
  grid(first: number, cols: number, rows: number, wrap: boolean, flip = false) {
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < (wrap ? cols : cols - 1); i++) {
      const a = first + j * cols + i, b = first + j * cols + (i + 1) % cols, c = a + cols, d = b + cols
      if (flip) this.index.push(a, c, b, b, c, d); else this.index.push(a, b, c, b, d, c)
    }
  }
  // Splits edges longer than `most` metres, which may change with the height in millimetres, along the curve that the normals at their
  // ends suggest, so that an outline is round where the mesh is coarse.
  refine(most: (y: number) => number) {
    const P = this.pos, N = this.nor, halves = new Map<number, number>(), out: number[] = []
    const half = (a: number, b: number) => {
      const d = [0, 1, 2].map(c => P[b * 3 + c] - P[a * 3 + c])
      if (Math.hypot(...d) < most((P[a * 3 + 1] + P[b * 3 + 1] - 3.4) * 500)) return -1
      const key = Math.min(a, b) * 65536 + Math.max(a, b), have = halves.get(key)
      if (have !== undefined) return have
      const da = d[0] * N[a * 3] + d[1] * N[a * 3 + 1] + d[2] * N[a * 3 + 2], db = d[0] * N[b * 3] + d[1] * N[b * 3 + 1] + d[2] * N[b * 3 + 2]
      const n = [0, 1, 2].map(c => N[a * 3 + c] + N[b * 3 + c]), l = Math.hypot(...n) || 1
      for (let c = 0; c < 3; c++) { P.push((P[a * 3 + c] + P[b * 3 + c]) / 2 + (db * N[b * 3 + c] - da * N[a * 3 + c]) / 8); N.push(n[c] / l); this.rest.push((this.rest[a * 3 + c] + this.rest[b * 3 + c]) / 2) }
      for (const q of [this.fx, this.lid]) for (let c = 0; c < 4; c++) q.push((q[a * 4 + c] + q[b * 4 + c]) / 2)
      halves.set(key, this.count - 1)
      return this.count - 1
    }
    for (let i = 0; i < this.index.length; i += 3) {
      let [a, b, c] = [this.index[i], this.index[i + 1], this.index[i + 2]], [x, y, z] = [half(a, b), half(b, c), half(c, a)]
      const cuts = +(x >= 0) + +(y >= 0) + +(z >= 0)
      if (!cuts) { out.push(a, b, c); continue }
      if (cuts === 3) { out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue }
      // Turn the triangle so that the first edge is cut, and the last is not.
      while (x < 0 || z >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x]
      if (cuts === 1) out.push(a, x, c, x, b, c); else out.push(x, b, y, a, x, y, a, y, c)
    }
    this.index = out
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
