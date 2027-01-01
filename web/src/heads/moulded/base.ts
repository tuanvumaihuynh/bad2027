// A head bent from MakeHuman's mesh (CC0), which tools/face/base.mjs bakes. `mould` bends it
// by the named amounts of a face's `bend`, then moves the features to where its numbers put them.
import * as THREE from "three"
import type { Face } from "../data"
import { MID, RAD, bell, clamp, curve, lids, mix, smooth, type V3 } from "../sculpt"
import { Fine } from "./fine"
import type { Trunk } from "./neck"

interface Table {
  points: number, middle: number, half: number, units: { base: number, rest: number }, faces: number, steps: number, eye: V3, eyeR: number
  changes: [string, number, number, number, number, number][] // name, points, unit, and how the eyeball moves
  marks: { lidUp: number[], lidLow: number[], upper: number[], lower: number[] } & Record<"inner" | "outer" | "lipUp" | "lipLow" | "corner" | "seam" | "nose" | "wing" | "chin" | "under" | "brow", number>
}
interface Change { at: Uint16Array, by: Int8Array, unit: number, eye: V3 }
interface Base { t: Table, pos: Int16Array, rest: Int16Array, tris: Uint16Array, kinds: Uint8Array, changes: Map<string, Change> }
let base: Base | null = null

function readBase(all: ArrayBuffer) {
  const size = new DataView(all).getUint32(0, true), t = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, size))) as Table
  let at = 4 + size
  const take = <A>(Kind: { new(b: ArrayBuffer, o: number, n: number): A, BYTES_PER_ELEMENT: number }, n: number) => { const a = new Kind(all, at, n); at += n * Kind.BYTES_PER_ELEMENT; return a }
  const pos = take(Int16Array, t.half * 3), rest = take(Int16Array, t.half * 3), tris = take(Uint16Array, t.faces * 3), steps = take(Uint16Array, t.steps), kinds = take(Uint8Array, t.half * 3), by = take(Int8Array, t.steps * 3)
  let n = 0
  const changes = new Map(t.changes.map(([name, count, unit, ...eye]) => {
    const list = new Uint16Array(count); let last = 0
    for (let i = 0; i < count; i++) list[i] = last += steps[n + i]
    n += count
    return [name, { at: list, by: by.subarray((n - count) * 3, n * 3), unit, eye: eye as V3 }]
  }))
  base = { t, pos, rest, tris, kinds, changes }
}
export async function loadBase(file?: Response) {
  if (base) return
  const packed = file ?? await fetch("/models/head.bin")
  if (!packed.ok) throw new Error("no head")
  readBase(await new Response(packed.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())
}

// The face the skin is painted on: the player's own shape is in the mesh.
export const PAINTED = { eyeX: 31, eyeW: 14.5, slant: 1.2, lidUp: 5.5, lidLo: 3.4, mouthW: 25, upH: 5.5, loH: 7.5, noseW: 17 }

export interface Skull {
  // The head without its face and ears, at an angle around it (0 is the front) and a height.
  bare(a: number, y: number, out: V3): V3
  level(y: number): number
  // The angle around the head, as `bare` takes it, of a point.
  angle(x: number, z: number): number
  lobe: V3 // the tip of the right ear's lobe
}

export interface Mould { f: Face, pos: Float32Array, rest: Float32Array, eye: V3, eyeR: number, half: number, point(i: number): V3, lid(u: number, top: boolean): V3, open: { eyeX: number, eyeY: number, eyeW: number, slant: number, lidUp: number, lidLo: number } }

// A smooth way to carry a few points to new places that takes everything between along.
function warp(anchors: [V3, V3][]): (p: V3) => V3 {
  const n = anchors.length, N = n + 4, far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const A = Array.from({ length: N }, (_, i) => { const r = new Float64Array(N + 3); for (let j = 0; j < N; j++) r[j] = i < n ? j < n ? far(anchors[i][0], anchors[j][0]) : j === n ? 1 : anchors[i][0][j - n - 1] : j < n ? i === n ? 1 : anchors[j][0][i - n - 1] : 0; if (i < n) for (let c = 0; c < 3; c++) r[N + c] = anchors[i][1][c]; return r })
  for (let i = 0; i < N; i++) {
    let m = i
    for (let j = i + 1; j < N; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j
    const row = A[i]; A[i] = A[m]; A[m] = row
    for (let j = 0; j < N; j++) if (j !== i && A[j][i]) { const k = A[j][i] / A[i][i]; for (let c = i; c < N + 3; c++) A[j][c] -= k * A[i][c] }
  }
  const w = A.map((r, i) => [r[N] / r[i], r[N + 1] / r[i], r[N + 2] / r[i]])
  return p => {
    const o: V3 = [0, 0, 0]
    for (let i = 0; i < N; i++) { const k = i < n ? far(p, anchors[i][0]) : i === n ? 1 : p[i - n - 1]; for (let c = 0; c < 3; c++) o[c] += k * w[i][c] }
    return o
  }
}

// From the angle of the jaw to the shoulder the outline is one calm curve, however much
// the jaw was narrowed: each point moves towards the middle of its neighbours.
let round: number[][] | null = null
function calm(p: Float32Array, r: Float32Array) {
  const { t, tris, kinds } = base!, n = t.half, last = new Float32Array(n * 3)
  if (!round) {
    const sets = Array.from({ length: n }, () => new Set<number>())
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = tris[i + k], b = tris[i + (k + 1) % 3]; if (a < n && b < n) { sets[a].add(b); sets[b].add(a) } }
    round = sets.map(s => [...s])
  }
  const share = Float32Array.from({ length: n }, (_, i) => { const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2]; return kinds[i * 3 + 1] || kinds[i * 3 + 2] > 8 ? 0 : 0.6 * Math.max(smooth(-46, -58, y) * smooth(34, 44, x) * smooth(40, 20, z), smooth(-84, -104, y)) })
  for (let pass = 0; pass < 8; pass++) {
    last.set(p.subarray(0, n * 3))
    for (let i = 0; i < n; i++) if (share[i]) for (let c = i < t.middle ? 1 : 0; c < 3; c++) { let sum = 0; for (const j of round[i]) sum += last[j * 3 + c]; p[i * 3 + c] += (sum / round[i].length - last[i * 3 + c]) * share[i] }
  }
  // The nape is straight, and the throat does not fall back behind the pit below it.
  for (let i = 0; i < n; i++) { const y = p[i * 3 + 1], z = p[i * 3 + 2]; p[i * 3 + 2] += (smooth(-10, 20, z) * 6 - smooth(-20, -50, z) * 2) * Math.exp(-(((y + 116) / 20) ** 2)) * (y < -84 ? 1 : 0) }
}

// The front and side silhouettes that a player's numbers describe, which the head is
// bent to fit.
function outline(f: Face): Pick<Skull, "bare" | "level"> {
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

// Height of the upper and the lower lip at x.
function lips(f: Face, x: number): [number, number] {
  const k = Math.max(0, 1 - (x / f.mouthW) ** 2)
  return [f.upH * (k ** 0.75 * 0.9 + k * (0.13 * bell(x - 4.5, 4) - 0.1 * bell(x, 2.6))), f.loH * k ** 0.62]
}

export function mould(f: Face): Mould {
  const { t, pos, rest, changes, kinds } = base!, n = t.half, p = new Float32Array(t.points * 3), r = new Float32Array(t.points * 3), eye: V3 = [...t.eye], m = t.marks
  for (let i = 0; i < n * 3; i++) { p[i] = pos[i] * t.units.base; r[i] = rest[i] * t.units.rest }
  for (const [name, amount] of Object.entries(f.bend!)) {
    const c = changes.get(name + (amount < 0 ? "-" : "+")), k = Math.abs(amount)
    if (!c) { if (amount) throw new Error(`no change is called ${name}`); continue }
    for (let i = 0; i < c.at.length; i++) { const v = c.at[i] * 3; for (let a = 0; a < 3; a++) p[v + a] += c.by[i * 3 + a] * c.unit * k }
    for (let a = 0; a < 3; a++) eye[a] += c.eye[a] * k
  }
  const point = (i: number): V3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], ball = (r: number, x: number, y: number) => Math.sqrt(Math.max(9, r * r - x * x - y * y))
  // The features go where the player's own numbers put them.
  const anchors: [V3, V3][] = [], pin = (i: number, x: number | null, y: number | null, z: number | null = null) => {
    const q = point(i), d: V3 = [x === null ? 0 : x - q[0], y === null ? 0 : y - q[1], z === null ? 0 : z - q[2]]
    anchors.push([q, d]); if (q[0] > 0.1) anchors.push([[-q[0], q[1], q[2]], [-d[0], d[1], d[2]]])
  }
  const inner = point(m.inner), outer = point(m.outer), share = (i: number) => (p[i * 3] - inner[0]) / (outer[0] - inner[0]) * 2 - 1, up22 = f.eyeY - 22
  // A wide eye needs a larger ball behind it, whose front stays where it was.
  const was: V3 = [...eye], big = t.eyeR * Math.max(1, f.eyeW / 12.4), ahead = (x: number, y: number, i: number) => p[i * 3 + 2] + ball(big, f.eyeX - x, f.eyeY - y) - big - ball(t.eyeR, was[0] - p[i * 3], was[1] - p[i * 3 + 1]) + t.eyeR
  const lidAt = (i: number, side: 0 | 1) => { const x = f.eyeX + f.eyeW * share(i), y = lids(f, x)[side] + up22; pin(i, x, y, ahead(x, y, i)) }
  { const a = f.eyeX - f.eyeW, b = f.eyeX + f.eyeW; pin(m.inner, a, f.eyeY - f.slant, ahead(a, f.eyeY, m.inner)); pin(m.outer, b, f.eyeY + f.slant, ahead(b, f.eyeY, m.outer)) }
  for (const k of [2, 4, 6]) lidAt(m.lidUp[k], 0)
  for (const k of [1, 3, 5]) lidAt(m.lidLow[k], 1)
  eye[0] = f.eyeX - 0.8; eye[1] = f.eyeY + 0.3; eye[2] -= big - t.eyeR
  pin(m.nose, 0, f.noseY + 8.5 + f.tipUp); pin(m.under, 0, f.noseY); pin(m.wing, f.noseW, f.noseY + 6)
  pin(m.seam, 0, f.mouthY); pin(m.corner, f.mouthW, f.mouthY + f.smile); pin(m.lipUp, 0, f.mouthY + lips(f, 0)[0]); pin(m.lipLow, 0, f.mouthY - lips(f, 0)[1])
  for (const i of m.upper) { const x = p[i * 3] / p[m.corner * 3] * f.mouthW; pin(i, x, f.mouthY + lips(f, x)[0] + f.smile * (x / f.mouthW) ** 2) }
  for (const i of m.lower) { const x = p[i * 3] / p[m.corner * 3] * f.mouthW; pin(i, x, f.mouthY - lips(f, x)[1] + f.smile * (x / f.mouthW) ** 2) }
  pin(m.chin, 0, f.chinY + 3)
  // The outline from the temple to the jaw, where it is widest in front of the ear.
  const { bare, level } = outline(f), side = new Map<number, number>(), q: V3 = [0, 0, 0]
  for (let y = -72; y < 60; y += 1) for (let a = 20; a < 95; a += 3) { bare(a * RAD, y, q); const h = Math.round(level(q[1]) / 2); side.set(h, Math.max(side.get(h) ?? 0, q[0])) }
  for (const at of [42, 24, 4, -18, -38, -56, -67]) {
    let best = -1
    for (let i = t.middle; i < n; i++) if (kinds[i * 3] > 60 && kinds[i * 3 + 2] < 8 && !kinds[i * 3 + 1] && Math.abs(r[i * 3 + 1] - at) < 5 && p[i * 3 + 2] > -12 && (best < 0 || p[i * 3] > p[best * 3])) best = i
    if (best >= 0) { const y = at < 0 ? level(at) : p[best * 3 + 1]; pin(best, side.get(Math.round(y / 2)) ?? null, y) }
  }
  { let top = 0, back = 0; for (let i = 0; i < t.middle; i++) { if (p[i * 3 + 1] > p[top * 3 + 1]) top = i; if (p[i * 3 + 2] < p[back * 3 + 2]) back = i } pin(top, 0, f.top); pin(back, 0, null, f.backZ); pin(m.brow, 0, null) }
  const move = warp(anchors)
  for (let i = 0; i < n; i++) {
    const q = point(i), d = move(q), low = smooth(-130, -95, q[1]) // the neck keeps its place
    for (let c = 0; c < 3; c++) p[i * 3 + c] += d[c] * low
    if (i < t.middle) p[i * 3] = 0
  }
  calm(p, r)
  // Lips that are stretched come apart, so the edge of the lower one is tucked up behind the upper.
  { const open = changes.get("open+")!; open.at.forEach((v, i) => { const y = r[v * 3 + 1] + 36; if (kinds[v * 3 + 1] < 2 && open.by[i * 3 + 1] * open.unit < -25 && r[v * 3 + 2] > 50) p[v * 3 + 1] += (0.5 + 0.1 * f.upH) * smooth(-4, -0.5, y) * smooth(1, 0, y) }) }
  // The teeth meet a little below the line between the lips, whatever the warp did to them.
  { let bite = 99; for (let i = 0; i < t.middle; i++) if (kinds[i * 3 + 1] === 2) bite = Math.min(bite, p[i * 3 + 1]); for (let i = 0; i < n; i++) if (kinds[i * 3 + 1] > 1) p[i * 3 + 1] += f.mouthY - 2.4 - bite + (kinds[i * 3 + 1] > 2 ? 1.1 : 0) }
  const right = n - t.middle
  for (let i = t.middle; i < n; i++) for (const q of [p, r]) { const a = i * 3, b = a + right * 3; q[b] = -q[a]; q[b + 1] = q[a + 1]; q[b + 2] = q[a + 2] }
  const a = point(m.inner), b = point(m.outer), edge = (ids: number[]) => { const q = [m.inner, ...ids, m.outer].map(point); return [1, 2].map(c => curve(q.map(v => [(v[0] - a[0]) / (b[0] - a[0]) * 2 - 1, v[c]]))) }
  const up = edge(m.lidUp), low = edge(m.lidLow), lid = (u: number, top: boolean): V3 => [mix(a[0], b[0], (u + 1) / 2), ...(top ? up : low).map(c => c(u))] as V3, line = (a[1] + b[1]) / 2
  return { f, pos: p, rest: r, eye, eyeR: big, half: n, point, lid, open: { eyeX: (a[0] + b[0]) / 2, eyeY: line, eyeW: (b[0] - a[0]) / 2, slant: (b[1] - a[1]) / 2, lidUp: lid(-0.1, true)[1] - line, lidLo: line - lid(0.15, false)[1] } }
}

// The head without ears as distances from its axis, which is how hair finds the scalp.
const ACROSS = 72, ALONG = 100, AXIS = -8, STEP_A = 3 * RAD, STEP_Y = 2, LOW = -130, COLS = 61
const turn = (x: number, z: number) => Math.atan2(Math.abs(x) / ACROSS, (z - AXIS) / ALONG)
export function skull(m: Mould): Skull {
  const { t, tris, kinds } = base!, P = m.pos
  let top = 0
  for (let i = 1; i < t.half * 3; i += 3) top = Math.max(top, P[i])
  const rows = Math.ceil((top - LOW) / STEP_Y) + 1, far = new Float32Array(COLS * rows)
  for (let i = 0; i < tris.length; i += 3) {
    const v = [tris[i], tris[i + 1], tris[i + 2]]
    if (v.some(k => k >= t.half || kinds[k * 3 + 1] > 1 || kinds[k * 3 + 2] > 8)) continue
    const [A, B, C] = v.map(k => { const z = P[k * 3 + 2]; return [turn(P[k * 3], z) / STEP_A, (P[k * 3 + 1] - LOW) / STEP_Y, Math.hypot(P[k * 3] / ACROSS, (z - AXIS) / ALONG)] })
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
    if (Math.abs(area) < 1e-6) continue
    for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(rows - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.02)); x <= Math.min(COLS - 1, Math.max(A[0], B[0], C[0]) + 0.02); x++) {
      const s = ((B[0] - x) * (C[1] - y) - (B[1] - y) * (C[0] - x)) / area, q = ((C[0] - x) * (A[1] - y) - (C[1] - y) * (A[0] - x)) / area
      if (s < -0.03 || q < -0.03 || s + q > 1.03) continue
      const k = y * COLS + x; far[k] = Math.max(far[k], s * A[2] + q * B[2] + (1 - s - q) * C[2])
    }
  }
  // Where an ear was, and below the cut, take what lies on both sides or above.
  for (let y = rows - 2; y >= 0; y--) for (let x = 0; x < COLS; x++) if (!far[y * COLS + x]) {
    let a = x, b = x
    while (a >= 0 && !far[y * COLS + a]) a--
    while (b < COLS && !far[y * COLS + b]) b++
    const below = far[(y + 1) * COLS + x]
    far[y * COLS + x] = a >= 0 && b < COLS ? mix(far[y * COLS + a], far[y * COLS + b], smooth(a, b, x)) : below
  }
  const level = (y: number) => y > MID ? MID + (y - MID) * (top - MID) / (138 - MID) : y
  const bare = (a: number, y: number, o: V3): V3 => {
    const u = Math.min(COLS - 1.001, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / STEP_A), v = clamp((level(y) - LOW) / STEP_Y, 0, rows - 1.001), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j
    // Squares, as the top is round: there the square of the distance falls evenly.
    const at = (x: number, w: number) => far[w * COLS + x] ** 2, last = j + 2 === rows, end = last ? (top - LOW) / STEP_Y - j : 1
    const r = Math.sqrt(Math.max(0, last ? mix(mix(at(i, j), at(i + 1, j), fu), 0, Math.min(1, fv / end)) : mix(mix(at(i, j), at(i + 1, j), fu), mix(at(i, j + 1), at(i + 1, j + 1), fu), fv)))
    o[0] = Math.sin(a) * ACROSS * r; o[1] = y; o[2] = AXIS + Math.cos(a) * ALONG * r
    return o
  }
  let low = 0
  for (let i = t.middle; i < t.half; i++) if (kinds[i * 3 + 2] > 90 && (!low || P[i * 3 + 1] < P[low * 3 + 1])) low = i
  return { lobe: [P[low * 3] + 2.5, P[low * 3 + 1] + 4, P[low * 3 + 2] + 2], bare, level, angle: (x, z) => Math.atan2(x / ACROSS, (z - AXIS) / ALONG) }
}

export function skinGeometry(m: Mould, over: (a: number, y: number) => number, on: Trunk): THREE.BufferGeometry {
  const { t, tris, kinds, changes } = base!, b = new Fine(), f = m.f, n = t.half, right = n - t.middle, P = m.pos, R = m.rest
  const shut = new Float32Array(n * 2), s = changes.get("shut+")!
  s.at.forEach((v, i) => { shut[v * 2] = s.by[i * 3 + 1] * s.unit })
  // What follows the jaw, as a share of how far the lower lip goes.
  const jaw = new Float32Array(n), opens = changes.get("open+")!
  opens.at.forEach((v, i) => { jaw[v] = opens.by[i * 3 + 1] })
  const lip = -jaw[t.marks.lipLow]
  // The closing shape shuts the eye it was made for. Scale it to the gap of this one.
  const P0 = PAINTED, along = (x: number) => clamp((x - P0.eyeX) / P0.eyeW, -1, 1), need = curve(t.marks.lidUp.map(v => [along(R[v * 3]), shut[v * 2]]).sort((a, b) => a[0] - b[0]))
  const ball = (x: number, y: number) => { const d = m.eyeR ** 2 - (x - m.eye[0]) ** 2 - (y - m.eye[1]) ** 2; return Math.sqrt(Math.max(4, d)) }
  const nor: V3 = [0, 0, 0], slopes: number[][] = []
  for (let i = 0; i < t.points; i++) {
    const h = i < n ? i : i - right, side = i < n ? 1 : -1, x = P[h * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], rx = R[h * 3], ry = R[i * 3 + 1], rz = R[i * 3 + 2], a = turn(x, z), ao = kinds[h * 3] / 255, part = kinds[h * 3 + 1], ear = kinds[h * 3 + 2] > 20
    const at: V3 = [x, y, z], front = smooth(0, 40, rz)
    const low = y < -60 ? on.settle(at, nor) : 0
    if (low) slopes.push([i, low, side * nor[0], nor[1], nor[2]])
    let kind = 0, dy = 0, roll = 0, rise = 0
    const u = along(rx), k = 1 - u * u, slant = 22 + P0.slant * u, up = slant + P0.lidUp * (1 - Math.abs(u + 0.12 * k) ** 2.3), under = slant - P0.lidLo * (1 - Math.abs(u - 0.15 * k) ** 2.2), near = Math.abs(rx - P0.eyeX) < P0.eyeW + 1
    if (near && ry < up - 0.25 && ry > under + 0.25) kind = 1
    if (shut[h * 2] < 0) {
      const w = clamp((x - m.lid(-1, true)[0]) / (2 * m.open.eyeW)) * 2 - 1, gap = m.lid(w, true)[1] - m.lid(w, false)[1], share = Math.min(1.1, shut[h * 2] / Math.min(-1, need(u)))
      dy = -share * (gap + 0.3); roll = share * (ball(x, y + dy) - ball(x, y))
    } else if (shut[h * 2] > 0) rise = Math.min(1, shut[h * 2]) * 0.8
    const talk = jaw[h] / lip * (part === 3 ? 0 : 1) // teeth stay clenched while the lips part
    if (part > 1) kind = part === 2 ? 2.45 : 2.95
    else if (!kind && ao < 0.12 && ry < -18 && rz > (ry > -62 ? 0 : 50) && rx < P0.mouthW) kind = 1
    const brow = front * Math.exp(-(((ry - f.browY) / 9) ** 2)) * smooth(52, 30, rx) * smooth(28, 36, ry), line = ear || ry < -60 && rz > 0 ? -99 : over(a, y)
    b.put([side * at[0], at[1], at[2]], [side * rx, ear ? 200 : ry, rz], [talk, brow, line, part > 1 ? 0.85 : Math.max(0.2, Math.min(1, ao * 1.15))], [dy, roll, rise, kind])
  }
  b.index.push(...tris)
  // From the cut a few rows more follow the skin below, down under the collar.
  const cut = (i: number) => kinds[(i < n ? i : i - right) * 3 + 1] === 1, edges = new Map<number, [number, number]>()
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const u = tris[i + k], v = tris[i + (k + 1) % 3]
    if (!cut(u) || !cut(v)) continue
    const key = Math.min(u, v) * 65536 + Math.max(u, v)
    if (edges.has(key)) edges.delete(key); else edges.set(key, [u, v])
  }
  const ROWS = 4, hems = new Map<number, number>(), hem = (i: number) => {
    let first = hems.get(i)
    if (first === undefined) {
      const at = b.at(i), far = on.left(at); first = b.count; hems.set(i, first)
      for (let j = 0; j < ROWS; j++) { on.down(at, far / ROWS); const s = on.settle(at, nor); b.put(at, [at[0], at[1], at[2]], [0, 0, -99, 1]); slopes.push([b.count - 1, s, ...nor]) }
    }
    return first
  }
  for (const [u, v] of edges.values()) for (let j = 0, c = hem(u), d = hem(v); j < ROWS; j++) { const a = j ? c + j - 1 : u, e = j ? d + j - 1 : v; b.index.push(e, a, c + j, e, c + j, d + j) }
  b.shade(0, 0)
  // Where the two skins meet they are lit alike.
  for (const [i, s, ...to] of slopes) for (let c = 0; c < 3; c++) b.nor[i * 3 + c] = mix(b.nor[i * 3 + c], to[c], s)
  const coarse = b.count
  b.refine(y => y < -84 ? 0.011 : 0.0078)
  // A point between two others is only a guess of where the skin below is.
  for (let i = coarse; i < b.count; i++) { const at = b.at(i); if (at[1] < -60 && on.settle(at, nor) > 0.99) { b.move(i, at); for (let c = 0; c < 3; c++) b.nor[i * 3 + c] = nor[c] } }
  const lash = b.index.length
  for (const side of [1, -1]) lashes(b, m, side)
  const g = b.geometry(), hang = new Float32Array(b.count * 3)
  for (let i = 0; i < b.count; i++) { const at = b.at(i); if (at[1] < -60) hang.set(on.hang(at), i * 3) }
  g.userData.lashes = lash // the face check looks at the head without hair, so it stops drawing here
  return g.setAttribute("hang", new THREE.BufferAttribute(hang, 3))
}

// The lashes of the upper lid, each a thin triangle that curls up.
function lashes(b: Fine, m: Mould, s: number) {
  const f = m.f, n = 26
  for (let i = 0; i < n; i++) {
    const first = b.count, u = mix(-0.8, 1, i / (n - 1)), [x, top, z] = m.lid(u, true), low = m.lid(u, false)[1], fan = u * 0.5 + 0.12 * Math.sin(i * 2.4)
    const len = (1.2 + f.lash * 2.1) * mix(0.45, 1, smooth(-0.9, 0.7, u)) * (0.88 + 0.12 * Math.sin(i * 5.1))
    for (const [w, k] of [[-0.16, 0], [0.16, 0], [0.09, 0.6], [0, 1]]) {
      b.put([s * (x + w + fan * len * k), top + len * (0.5 * k * k - 0.12 * k), z + len * 0.8 * k], [s * x, top, z], [0, 0, -99, 1], [low - 0.3 - top - len * 0.6 * k, 0, 0, 4])
      b.nor.push(0, 0, 1)
    }
    b.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
}

// The front of each eyeball, with the height of the open eye at 22 as it is painted.
export function eyeGeometry(m: Mould): THREE.BufferGeometry {
  const b = new Fine(), n = 19, rows = 15, [cx, cy, cz] = m.eye, r = m.eyeR - 0.25
  for (const s of [1, -1]) {
    const first = b.count, from = b.index.length
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) * 2 - 1) * 1.35, e = (j / (rows - 1) * 2 - 1) * 1.05, x = cx + r * Math.sin(a) * Math.cos(e), y = cy + r * Math.sin(e)
      b.put([s * x, y, cz + r * Math.cos(a) * Math.cos(e)], [s * x, y - m.open.eyeY + 22, 0], [0, 0, 0, 1])
    }
    b.grid(first, n, rows, false, s < 0)
    b.shade(from, first)
  }
  return b.geometry()
}
