// Hair: a sculpted cap over the scalp, tapered clumps growing from it, and for
// some a bun or a ponytail.
import * as THREE from "three"
import type { Clumps, Hair } from "./data"
import { Build, MID, RAD, clamp, curve, mix, smooth, type Loft, type V3 } from "./sculpt"

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const flat = (d: V3, n: V3): V3 => add(d, n, -dot(d, n))
const FINE = 2
export const random = (seed: number) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

// How far a point is over the hairline, in millimetres.
export function hairline(h: Hair) {
  const line = curve(h.line)
  // Hair does not start on a ruler: the edge wanders by a few millimetres.
  const rag = h.pull ? 0.8 : 2.4
  return (a: number, y: number) => y - line(Math.abs(a) / RAD) - rag * (Math.sin(a * 21) * 0.6 + Math.sin(a * 37 + 1) * 0.5 + Math.sin(a * 71 + 2) * 0.4)
}

export function scalp(l: Loft, h: Hair) {
  const over = hairline(h)
  const spot = (a: number, y: number): V3 => { const o: V3 = [0, 0, 0]; l.bare(a, y, o); o[1] = l.level(o[1]); return o }
  const normal = (a: number, y: number): V3 => {
    if (y > 137) return [0, 1, 0]
    const e = 0.03, u = add(spot(a + e, y), spot(a - e, y), -1), v = add(spot(a, Math.min(138, y + 1)), spot(a, y - 1), -1)
    return unit(cross(u, v))
  }
  const deep = (a: number, y: number, real: number) => {
    const d = Math.abs(a) / RAD, round = d < 90 ? mix(h.cap[0], h.cap[2], smooth(20, 62, d)) : mix(h.cap[2], h.cap[3], smooth(100, 150, d))
    let t = mix(round, h.cap[1], smooth(MID + 4, 118, y)) * smooth(0, h.ramp, over(a, real))
    // Hair clipped below the headband starts inside it.
    if (h.clipped && h.band) { const c = mix(h.band.front, h.band.back, (1 - Math.cos(a)) / 2); t = mix(-2, t, mix(1, smooth(c - 5, c + 3, real), smooth(38, 56, d))) }
    if (h.under) t = mix(-2, t, mix(1, smooth(h.under[0], h.under[0] + h.under[1], real), smooth(38, 56, d)))
    return t - 1.2
  }
  // The point on top of the cap, its normal and how thick the hair is there.
  const at = (a: number, y: number) => { const p = spot(a, y), n = normal(a, y), t = deep(a, y, p[1]); return { p: add(p, n, t), n, t } }
  // The row whose real height is y.
  const row = (a: number, y: number) => { let lo = -110, hi = 138; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (spot(a, m)[1] < y) lo = m; else hi = m } return lo }
  return { over, spot, at, row }
}

export function hairGeometry(l: Loft, h: Hair, seed: number): THREE.BufferGeometry {
  const b = new Build(), s = scalp(l, h), rnd = random(seed), line = curve(h.line), heart: V3 = [0, 22, -6]
  const pull = h.pull, axis = pull && unit(add(pull, heart, -1)), up = axis && unit(cross([1, 0, 0], axis)), side = axis && up && cross(axis, up)
  const strand = (p: V3) => {
    if (!axis || !side || !up) return Math.atan2(p[0], p[2] + 6) * 34
    const d = add(p, heart, -1)
    return Math.atan2(dot(d, side), dot(d, up)) * 26
  }
  // Cap.
  const cols = 44, rows = 15
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = (i / cols * 2 - 1) * Math.PI, y0 = s.row(a, line(Math.abs(a) / RAD) - 1 + (pull ? 0 : 1 + 2.5 * Math.abs(Math.sin(i * 12.9) * Math.cos(i * 4.7)))), low = Math.max(0, MID - y0), far = (j / (rows - 1)) ** 0.9 * (low + 115)
    const y = far < low ? y0 + far : Math.max(y0, MID + 76 * Math.sin(clamp((far - low) / 115) * Math.PI / 2))
    const { p, n } = s.at(a, y), way = axis ? unit(cross(n, cross(axis, add(p, heart, -1)))) // along the meridians that meet at the tie
       : unit(flat([0, 0.3, 1], n))
    b.put(p, way, [0, 0, strand(p), pull ? mix(0.7, 0.95, smooth(0, 3, j)) : 0.55])
  }
  b.grid(0, cols, rows, true)
  b.shade(0, 0)

  // A clump: a ridged blade in three steps that narrows to a point and bends as
  // it goes. Its underside is left open, as it is never seen.
  const clump = (root: V3, dir: V3, bend: V3, n: V3, len: number, wide: number, sway: number, dim = 0.3, peak = 1) => {
    const first = b.count, wideWay = unit(cross(dir, n)), tag = rnd() * 60, size = [0.9, 1, 0.66]
    for (let k = 0; k < 4; k++) {
      const t = k / 3, c = add(add(root, dir, len * t), bend, len * t * t / 10), way = unit(add(dir, bend, t / 5)), top = unit(cross(wideWay, way))
      const w = k < 3 ? wide * size[k] : 0
      const corners: [number, number][] = k < 3 ? [[1, -0.3], [0, 0.45], [-1, -0.3]] : [[0, 0]]
      for (const [u, v] of corners) {
        b.put(add(add(c, wideWay, u * w), top, v * w), way, [sway * t, 0, tag + u * wide * 0.42, mix(dim, peak, t ** 0.8) * (u ? 0.86 : 1)])
        b.nor.push(...unit(add(add([wideWay[0] * u, wideWay[1] * u, wideWay[2] * u], top, 1.1), n, 0.7)))
      }
    }
    for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) {
      const p = first + k * 3 + i
      b.index.push(p, p + 3, p + 1, p + 1, p + 3, p + 4)
    }
    b.index.push(first + 6, first + 9, first + 7, first + 7, first + 9, first + 8)
  }
  const grow = (c: Clumps) => {
    const n = Math.round(c.n * FINE) // Many thin locks look like hair, a few wide ones like scales.
    for (let i = 0; i < n; i++) {
      // An even spread over the zone, with a little disorder.
      const u = (i * 0.7549 + rnd() * 0.12) % 1, v = (i + 0.5) / n
      const a = mix(c.from[0], c.to[0], c.both ? Math.abs(u * 2 - 1) : u) * RAD * (c.both && u < 0.5 ? -1 : 1), y = mix(c.from[1], c.to[1], v)
      const r = s.row(a, y), { p, n: nor } = s.at(a, Math.min(r, 136))
      if (s.over(a, y) < 0) continue
      const mess = (): V3 => [(rnd() - 0.5) * c.mess, (rnd() - 0.5) * c.mess, (rnd() - 0.5) * c.mess]
      const comb = add([c.comb[0] + (c.part ?? 0) * Math.sign(a), c.comb[1], c.comb[2]], mess()), n2 = unit(add(nor, mess(), 0.5))
      // On the sides clumps lie closer, so the head keeps its round outline.
      const dir = unit(add(unit(flat(comb, nor)), n2, c.lift * mix(0.3, 1, smooth(0.1, 0.75, nor[1])))), len = mix(c.len[0], c.len[1], rnd()) * mix(0.62, 1, smooth(0.15, 0.8, nor[1] + nor[2] * 0.5))
      clump(add(p, nor, -2.5), dir, c.bend, nor, len, c.wide * 1.25 / FINE * mix(0.7, 1.25, rnd()), c.sway ?? 0.35, c.dim, c.peak)
    }
  }
  for (const c of h.clumps) grow(c)

  if (h.bun) {
    const first = b.count, from = b.index.length, n = 14, m = 10, r = h.bun.r, at = h.bun.at
    for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) {
      const q = i / n * Math.PI * 2, t = j / m * Math.PI, swirl = q * 2 + t * 3
      const k = r * (1 + 0.10 * Math.sin(swirl * 2) + 0.05 * Math.sin(q * 5)), d: V3 = [Math.sin(t) * Math.cos(q), Math.cos(t) * 0.86, Math.sin(t) * Math.sin(q)]
      b.put(add(at, d, k), unit([-d[2], 0.5, d[0]]), [0.3, 0, swirl * 6, 0.8])
    }
    b.grid(first, n, m + 1, true)
    b.shade(from, first)
    for (let i = 0; i < h.bun.wisps; i++) {
      const d = unit([rnd() - 0.5, rnd() * 0.9 - 0.25, rnd() - 0.75]), t = unit(flat([rnd() - 0.5, rnd() - 0.2, rnd() - 0.8], d))
      clump(add(at, d, r * 0.8), unit(add(t, d, 0.8)), [0, -2.5, 0], d, r * mix(0.7, 1.5, rnd()), 2.6, 0.7, 0.6)
    }
  }
  if (h.tail) {
    const { at, len, r, out } = h.tail, n = 12, m = 13, first = b.count, from = b.index.length, o = unit(out)
    const path = (t: number): V3 => add(add(at, o, len * 0.36 * (1 - (1 - t) ** 2.4)), [0, -1, 0], len * 0.86 * t ** 1.6)
    const size = curve([[0, 0.5], [0.12, 0.8], [0.35, 1], [0.7, 0.8], [1, 0.12]])
    for (let j = 0; j < m; j++) {
      const t = j / (m - 1), c = path(t), way = unit(add(path(Math.min(1, t + 0.03)), path(Math.max(0, t - 0.03)), -1)), u: V3 = [1, 0, 0], v = unit(cross(way, u))
      for (let i = 0; i < n; i++) {
        const q = i / n * Math.PI * 2, k = r * size(t) * (1 + 0.13 * Math.sin(q * 4 + t * 3))
        b.put(add(add(c, u, Math.cos(q) * k), v, Math.sin(q) * k * 0.8), way, [t, 0, q * 14, mix(0.75, 1, t)])
      }
    }
    b.grid(first, n, m, true)
    b.shade(from, first)
    for (let i = 0; i < 16; i++) {
      const t = mix(0.45, 0.9, rnd()), c = path(t), way = unit(add(path(Math.min(1, t + 0.05)), c, -1)), q = rnd() * 6.28, d: V3 = [Math.cos(q), 0, Math.sin(q)]
      const start = b.count
      clump(add(c, d, r * size(t) * 0.7), unit(add(way, d, 0.12)), [0, -1, 0], d, len * 0.3, 4.5, 0, 0.8)
      for (let k = start; k < b.count; k++) b.fx[k * 4] = Math.min(1.1, t + Math.floor((k - start) / 3) * 0.1)
    }
  }
  return b.geometry()
}

// The point of the face at x and height y (as drawn, before levelling).
export function onFace(l: Loft, x: number, y: number): V3 {
  const o: V3 = [0, 0, 0]
  let lo = 0, hi = 1.4
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; l.skin(m, y, o); if (o[0] < x) lo = m; else hi = m }
  return o
}

// A ring in one colour: a hair tie or an earring.
export function ring(b: Build, paint: number[], at: V3, axis: V3, r: number, thick: number, c: THREE.Color) {
  const first = b.count, from = b.index.length, n = 16, m = 6, z = unit(axis), u = unit(cross(Math.abs(z[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], z)), v = cross(z, u)
  for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) {
    const q = i / n * Math.PI * 2, k = j / m * Math.PI * 2, d = add([u[0] * Math.cos(q), u[1] * Math.cos(q), u[2] * Math.cos(q)], v, Math.sin(q))
    b.put(add(add(at, d, r + thick * Math.cos(k)), z, thick * Math.sin(k)), [0, 0, 0], [0, 0, 0, 1]); paint.push(c.r, c.g, c.b)
  }
  b.grid(first, n, m + 1, true)
  b.shade(from, first)
}

const GOLD = new THREE.Color("#e8b84a")
// Headbands, hair ties and earrings, coloured per vertex; null when there are none.
export function clothGeometry(l: Loft, h: Hair): THREE.BufferGeometry | null {
  const b = new Build(), s = scalp(l, h), paint: number[] = []
  const tint = (c: THREE.Color, k = 1) => paint.push(c.r * k, c.g * k, c.b * k)
  if (h.band) {
    const { front, back, tall, color, stripe } = h.band, main = new THREE.Color(color), second = new THREE.Color(stripe ?? color), n = 72
    const rim = [[-1, -1.5], [-0.96, 1.8], [-0.4, 2.7], [0.4, 2.7], [0.96, 1.8], [1, -1.5]]
    for (const [v, rise] of rim) for (let i = 0; i < n; i++) {
      const a = (i / n * 2 - 1) * Math.PI, y = mix(front, back, (1 - Math.cos(a)) / 2) + v * tall / 2, { p, n: nor, t } = s.at(a, s.row(a, y))
      b.put(add(p, nor, rise - Math.min(0, t) + 0.4), [0, 0, 0], [0, 0, 0, 1])
      tint(stripe && (i + Math.round(v * 1.5)) % 3 === 0 ? second : main)
    }
    b.grid(0, n, rim.length, true)
    b.shade(0, 0)
  }
  // The loose ends of a tied headband, two ribbons that swing.
  if (h.band && h.knot) for (const s of [1, -1]) {
    const first = b.count, from = b.index.length, len = s > 0 ? 100 : 122, main = new THREE.Color(h.band.tails ?? h.band.color), mark = new THREE.Color(h.band.color)
    for (let j = 0; j < 9; j++) for (let i = 0; i < 3; i++) {
      const t = j / 8, w = mix(4, 11, smooth(0, 0.5, t)) * (1 - 0.75 * smooth(0.82, 1, t)), k = i - 1
      b.put(add(h.knot, [s * (5 + 24 * t) + k * w, -len * t ** 1.3, -20 * Math.sin(t * 2.2) - 5 * k * s]), [1, 0, 0], [0.1 + t * 0.8, 0, k * 2, 0.7])
      tint((j + i) % 4 === 0 ? mark : main)
    }
    b.grid(first, 3, 9, false)
    b.shade(from, first)
  }
  if (h.tie) ring(b, paint, h.tie.at, h.tie.axis, h.tie.r, h.tie.thick, new THREE.Color(h.tie.color))
  if (h.studs) for (const k of [1, -1]) { const p: V3 = [0, 0, 0]; l.bare(94 * RAD, 2, p); ring(b, paint, [k * (p[0] + 4 + 6 * Math.sin(l.f.earOut * RAD)), l.level(10) - 27 * l.f.ear, p[2] + 7], h.studs === "hoop" ? [1, 0, 0] : [0, 0, 1], h.studs === "hoop" ? 3.6 : 1.2, h.studs === "hoop" ? 0.8 : 1.2, GOLD) }
  if (!b.count) return null
  const g = b.geometry()
  g.setAttribute("color", new THREE.Float32BufferAttribute(paint, 3))
  return g
}
