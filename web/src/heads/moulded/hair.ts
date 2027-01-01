// Tied hair for a moulded head: a cap whose edge dissolves into single hairs, long fine
// strands combed back over it, locks that fall, and a ponytail.
import * as THREE from "three"
import type { Hair } from "../data"
import { add, cross, dot, flat, random, ring, unit } from "../hair"
import { Build, MID, RAD, clamp, curve, mix, smooth, type V3 } from "../sculpt"
import type { Skull } from "./base"
import { Fine } from "./fine"

// How far a point is over the hairline, in millimetres.
export function hairline(h: Hair) {
  const line = curve(h.line)
  // Hair does not start on a ruler: the edge wanders a little.
  return (a: number, y: number) => y - line(Math.abs(a) / RAD) - 0.6 * (Math.sin(a * 21) * 0.6 + Math.sin(a * 37 + 1) * 0.5 + Math.sin(a * 71 + 2) * 0.4)
}

function scalp(l: Skull, h: Hair) {
  const over = hairline(h)
  const spot = (a: number, y: number): V3 => { const o: V3 = [0, 0, 0]; l.bare(a, y, o); o[1] = l.level(o[1]); return o }
  const normal = (a: number, y: number): V3 => {
    if (y > 137) return [0, 1, 0]
    const e = 0.03, u = add(spot(a + e, y), spot(a - e, y), -1), v = add(spot(a, Math.min(138, y + 1)), spot(a, y - 1), -1)
    return unit(cross(u, v))
  }
  const deep = (a: number, y: number, real: number) => {
    const d = Math.abs(a) / RAD, round = d < 90 ? mix(h.cap[0], h.cap[2], smooth(20, 62, d)) : mix(h.cap[2], h.cap[3], smooth(100, 150, d))
    return mix(round, h.cap[1], smooth(MID + 4, 118, y)) * smooth(0, h.ramp, over(a, real)) + 0.3
  }
  // The point on top of the cap, its normal and how thick the hair is there.
  const at = (a: number, y: number) => { const p = spot(a, y), n = normal(a, y), t = deep(a, y, p[1]); return { p: add(p, n, t), n, t } }
  // The row whose real height is y, by false position.
  const row = (a: number, y: number) => {
    let lo = -110, hi = 138, f = spot(a, lo)[1] - y, g = spot(a, hi)[1] - y, m = y, last = 0
    if (f >= 0) return lo
    if (g <= 0) return hi
    for (let i = 0; i < 12; i++) {
      m = (lo * g - hi * f) / (g - f)
      const e = spot(a, m)[1] - y
      if (Math.abs(e) < 0.01) break
      if (e < 0) { lo = m; f = e; if (last < 0) g /= 2 } else { hi = m; g = e; if (last > 0) f /= 2 }
      last = e
    }
    return m
  }
  // The row behind a point that lies on the hair, seen from inside the head.
  const behind = (a: number, c: V3) => {
    const lift = (p: V3) => Math.atan2(p[1] - 30, Math.hypot(p[0], p[2] + 8)), to = lift(c)
    let lo = -60, hi = 138
    for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; if (lift(spot(a, m)) < to) lo = m; else hi = m }
    return (lo + hi) / 2
  }
  return { over, at, row, behind }
}

export function hairGeometry(l: Skull, h: Hair, seed: number): THREE.BufferGeometry {
  const b = new Fine(), s = scalp(l, h), rnd = random(seed), line = curve(h.line), heart: V3 = [0, 22, -6]
  const axis = unit(add(h.pull!, heart, -1)), up = unit(cross([1, 0, 0], axis)), side = cross(axis, up), { at: root, len, r, out } = h.tail!
  const strand = (p: V3) => {
    const d = add(p, heart, -1)
    return Math.atan2(dot(d, side), dot(d, up)) * 26
  }
  // Along the meridians that meet at the tie.
  const back = (p: V3, n: V3) => unit(cross(n, cross(axis, add(p, heart, -1))))
  // Cap. Its edge dissolves into single hairs, so it notes how far each point is inside.
  const cols = 46, rows = 13
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = (i / cols * 2 - 1) * Math.PI, y0 = s.row(a, line(Math.abs(a) / RAD) - 1), low = Math.max(0, MID - y0)
    // A high hairline starts part of the way up the dome.
    const from = Math.asin(clamp((y0 - MID) / 76)) / Math.PI * 2, dome = 115 * (1 - from), far = (j / (rows - 1)) ** 1.15 * (low + dome)
    const y = far < low ? y0 + far : MID + 76 * Math.sin((from + (1 - from) * clamp((far - low) / dome)) * Math.PI / 2)
    const { p, n } = s.at(a, y)
    b.put(p, back(p, n), [0, 0, strand(p), mix(0.7, 0.95, smooth(0, 3, j))], [0, 0, 0, Math.min(far, 99)])
  }
  b.grid(0, cols, rows, true)
  b.shade(0, 0)

  // Lay a ridged blade over points that stand in threes, with one at its tip after `K` steps.
  // Its underside is left open, as it is never seen.
  const blade = (first: number, K: number) => {
    for (let k = 0; k + 1 < K; k++) for (let i = 0; i < 2; i++) { const p = first + k * 3 + i; b.index.push(p, p + 3, p + 1, p + 1, p + 3, p + 4) }
    const end = first + (K - 1) * 3
    b.index.push(end, end + 3, end + 1, end + 1, end + 3, end + 2)
  }
  // A loose lock falls under its own weight and lies on the face: at each step it
  // turns further down and keeps close to the skin without sinking in.
  const fall = (root: V3, dir: V3, len: number, wide: number, sway: number, dim: number, out: number, weight: number) => {
    const K = 7, first = b.count, tag = rnd() * 60
    let c = root, way = dir
    for (let k = 0; k <= K; k++) {
      const t = k / K
      if (k) {
        way = unit(add(way, [0, -1, 0], weight * mix(0.6, 1.4, t)))
        c = add(c, way, len / K)
        const a = l.angle(c[0], c[2]), q = s.at(a, c[1] > 0 ? s.behind(a, c) : s.row(a, c[1])), gap = dot(add(c, q.p, -1), q.n) - out - 5 * t * (1 - t)
        const pull = gap < 0 || !weight ? 1 : 0.55 * smooth(-60, -20, c[1]) // it clings to the head, and hangs free below the jaw
        const to = add(c, q.n, -gap * pull)
        way = unit(add(add(to, c, -1), way, len / K)); c = to
      }
      const a = l.angle(c[0], c[2]), n: V3 = unit([Math.sin(a), 0.25, Math.cos(a)]), side = unit(cross(way, n)), w = wide * (1 - t ** 3) * mix(0.3, 1, smooth(0, 0.35, t))
      for (const [u, v] of k < K ? [[1, -0.25], [0, 0.35], [-1, -0.25]] : [[0, 0]]) {
        b.put(add(add(c, side, u * w), n, v * w), way, [sway * t * smooth(0.1, 0.5, t), 0, tag + u * wide * 1.4, mix(dim, 1, t ** 0.5) * (u ? 0.9 : 1)], [0, 0, 0, 99])
        b.nor.push(...unit(add(n, side, u * 0.6)))
      }
    }
    blade(first, K)
  }
  for (const c of h.clumps) for (let i = 0; i < c.n; i++) {
    // An even spread over the zone, with a little disorder.
    const u = (i * 0.7549 + rnd() * 0.12) % 1, v = (i + 0.5) / c.n
    const a = mix(c.from[0], c.to[0], Math.abs(u * 2 - 1)) * RAD * (u < 0.5 ? -1 : 1), y = mix(c.from[1], c.to[1], v)
    const { p, n } = s.at(a, Math.min(s.row(a, y), 136))
    if (s.over(a, y) < (c.back ? -1.5 : 0)) continue
    const mess = (): V3 => [(rnd() - 0.5) * c.mess, (rnd() - 0.5) * c.mess, (rnd() - 0.5) * c.mess]
    const comb = add(c.comb, mess()), out = unit(add(n, mess(), 0.5))
    rnd() // one number is passed over: with it every lock lies where the picture that was chosen has it
    // On the sides locks lie closer, so the head keeps its round outline.
    if (c.back) fall(add(p, n, 0.2), unit(add(back(p, n), mess())), mix(c.len[0], c.len[1], rnd()), c.wide * mix(0.5, 1.2, rnd()), 0, c.dim!, c.drape!, 0)
    else fall(add(p, n, -1.5), unit(add(unit(flat(comb, n)), out, c.lift * mix(0.3, 1, smooth(0.1, 0.75, n[1])))), mix(c.len[0], c.len[1], rnd()), c.wide * mix(0.6, 1.2, rnd()), c.sway!, 0.8, c.drape!, -c.bend[1] / 10)
  }
  // The ponytail, and the thin ends that stand off it.
  const o = unit(out), first = b.count, from = b.index.length, n = 12, m = 13
  const path = (t: number): V3 => add(add(root, o, len * 0.36 * (1 - (1 - t) ** 2.4)), [0, -1, 0], len * 0.86 * t ** 1.6)
  const size = curve([[0, 0.5], [0.12, 0.8], [0.35, 1], [0.7, 0.8], [1, 0.12]])
  for (let j = 0; j < m; j++) {
    const t = j / (m - 1), c = path(t), way = unit(add(path(Math.min(1, t + 0.03)), path(Math.max(0, t - 0.03)), -1)), u: V3 = [1, 0, 0], v = unit(cross(way, u))
    for (let i = 0; i < n; i++) {
      const q = i / n * Math.PI * 2, k = r * size(t) * (1 + 0.13 * Math.sin(q * 4 + t * 3))
      b.put(add(add(c, u, Math.cos(q) * k), v, Math.sin(q) * k * 0.8), way, [t, 0, q * 14, mix(0.75, 1, t)], [0, 0, 0, 99])
    }
  }
  b.grid(first, n, m, true)
  b.shade(from, first)
  for (let i = 0; i < 16; i++) {
    const at = mix(0.45, 0.9, rnd()), c = path(at), q = rnd() * 6.28, d: V3 = [Math.cos(q), 0, Math.sin(q)], K = 5, long = len * 0.3, wide = 4.5
    const dir = unit(add(unit(add(path(Math.min(1, at + 0.05)), c, -1)), d, 0.12)), side = unit(cross(dir, d)), start = b.count, tag = rnd() * 60
    for (let k = 0; k <= K; k++) {
      const t = k / K, p = add(add(add(c, d, r * size(at) * 0.7), dir, long * t), [0, -1, 0], long * t * t / 10), way = unit(add(dir, [0, -1, 0], t / 5)), top = unit(cross(side, way)), w = wide * (1 - t ** 2.2) * (0.85 + 0.3 * t)
      for (const [u, v] of k < K ? [[1, -0.3], [0, 0.45], [-1, -0.3]] : [[0, 0]]) {
        b.put(add(add(p, side, u * w), top, v * w), way, [Math.min(1.1, at + k * 0.06), 0, tag + u * wide * 0.9, mix(0.8, 1, t ** 0.8) * (u ? 0.86 : 1)], [0, 0, 0, 99])
        b.nor.push(...unit(add(add([side[0] * u, side[1] * u, side[2] * u], top, 1.1), d, 0.7)))
      }
    }
    blade(start, K)
  }
  return b.geometry()
}

const PALE = new THREE.Color("#dcc48c"), GOLD = new THREE.Color("#e8b84a")
// The hair tie, slides and ear studs, coloured per vertex.
export function clothGeometry(l: Skull, h: Hair): THREE.BufferGeometry {
  const b = new Build(), s = scalp(l, h), paint: number[] = [], tie = h.tie!
  ring(b, paint, tie.at, tie.axis, tie.r, tie.thick, new THREE.Color(tie.color))
  // Slides are thin gold bars that lie on the hair.
  for (const [deg, y, tilt] of h.pins!) {
    const first = b.count, from = b.index.length, n = 9
    for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) {
      const t = i / (n - 1) * 2 - 1, a = deg * RAD + t * 0.12 * Math.cos(tilt), { p, n: nor } = s.at(a, s.row(a, y + t * 11 * Math.sin(tilt) * Math.sign(deg) * Math.sign(tilt)))
      b.put(add(add(p, nor, [-0.5, 1.9, 1.9, -0.5][j]), [0, [-1, -0.7, 0.7, 1][j], 0]), [0, 0, 0], [0, 0, 0, 1]); paint.push(PALE.r, PALE.g, PALE.b)
    }
    b.grid(first, n, 4, false)
    b.shade(from, first)
  }
  for (const k of [1, -1]) ring(b, paint, [k * l.lobe[0], l.lobe[1], l.lobe[2]], [0, 0, 1], 1.2, 1.2, GOLD)
  return b.geometry().setAttribute("color", new THREE.Float32BufferAttribute(paint, 3))
}
