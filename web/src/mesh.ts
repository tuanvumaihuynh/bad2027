// Turns a figure's measurements into triangles: one skin from fingertips to neck,
// legs, and cloth cut open at the neck, cuffs and hems, all in the T-pose. Each is
// meshed from a distance field, and edges are cut along exact lines afterwards.
// It touches neither the page nor three.js, so a worker can run it ahead of time.
export const PART = { MODEL: 0, SKIN: 1, SHIRT: 2, SHORTS: 3, SHOE: 4, COLLAR: 5, SKIRT: 6, SOLE: 7, CHAIN: 8, BAND: 10 } as const
type P = [number, number, number]
type Field = (x: number, y: number, z: number) => number
// A surface is kept where `at` is positive. A cut with a `hem` turns the cloth
// inwards there, that thick, and `tuck` far back inside.
interface Edge { at: Field, hem?: number, tuck?: number }
interface Piece { part: number, field: Field, min: P, max: P, cell: number, mirror?: boolean, edges?: Edge[] }

// Lengths are metres on a figure 1.84 m tall; the rest are factors of girth, but for
// `neck`, the half width of the head's own neck. `cut` ends the skin under the collar,
// where a moulded head brings its own.
export interface Build { legs: number, arms: number, shoulders: number, chest: number, waist: number, seat: number, arm: number, leg: number, neck: number, bust: number, cut?: boolean }
// `sleeve` is where the sleeve ends along the arm; below 0.2 there is none. A
// `dress` joins the skirt to the shirt. Below 0.8, `wide` makes the shorts tights.
export interface Cut { sleeve: number, polo: boolean, hem: number, shorts: number, wide: number, skirt: number, dress: boolean, sock: number, chain: number }
// A wristband, tape or support: along the arm (x) or up the leg (y).
export interface Band { on: "arm" | "leg", side: "L" | "R", from: number, to: number, thick: number }
// `v` is the depth of a V-neck, or 0 for a round one.
export interface Shape { build: Build, cut: Cut, v: number, bands: Band[] }

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const blend = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h) }
const bell = (d: number, w: number) => Math.exp(-(d * d) / (w * w))

// Smooth curves through rows of [place, ...values], read from a table.
function curves(rows: number[][], step = 0.002) {
  const n = rows.length - 1, m = rows[0].length - 1, from = rows[0][0], count = Math.ceil((rows[n][0] - from) / step) + 1, table = new Float64Array(count * m)
  const slope = rows.map((_, i) => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(n, i + 1)]; return a.map((v, k) => (b[k] - v) / (b[0] - a[0])) })
  for (let c = 0, i = 0; c < count; c++) {
    const at = from + c * step
    while (i < n - 1 && at > rows[i + 1][0]) i++
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0], t = clamp((at - a[0]) / h), t2 = t * t, t3 = t2 * t
    for (let k = 1; k <= m; k++) table[c * m + k - 1] = (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * slope[i][k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * h * slope[i + 1][k]
  }
  return (at: number, out: Float64Array) => {
    const u = clamp((at - from) / step, 0, count - 1.001), i = Math.floor(u) * m, t = u - Math.floor(u)
    for (let k = 0; k < m; k++) out[k] = table[i + k] + (table[i + m + k] - table[i + k]) * t
  }
}

// A muscle or bone that swells a limb: [place, length, direction (2), height, sharpness].
type Swell = [number, number, number, number, number, number]
// A limb along x (across: y, z) or y (across: x, z). Rows are [place, centre (2), radius (2)].
// Its outline is one smooth curve, so it has no knots where measurements change.
function limb(along: "x" | "y", rows: number[][], swells: Swell[], corner = 2): Field {
  const read = curves(rows), o = new Float64Array(4), lo = rows[0][0], hi = rows[rows.length - 1][0]
  const s = swells.map(([at, w, a, b, h, k]) => { const l = Math.hypot(a, b); return [at, w, a / l, b / l, h, k] })
  return (x, y, z) => {
    const at = along === "x" ? x : y
    read(at, o)
    const a = (along === "x" ? y : x) - o[0], b = z - o[1], d = Math.hypot(a, b)
    const q = corner === 2 ? Math.hypot(a / o[2], b / o[3]) : (Math.abs(a / o[2]) ** corner + Math.abs(b / o[3]) ** corner) ** (1 / corner)
    let side = d < 1e-4 ? -Math.min(o[2], o[3]) : d - d / q
    if (Math.abs(side) < 0.05) for (const m of s) { const e = (at - m[0]) / m[1]; if (e * e < 7) side -= m[4] * Math.exp(m[5] * ((a * m[2] + b * m[3]) / (d + 1e-6) - 1) - e * e) }
    return Math.max(side, lo - at, at - hi)
  }
}

// Fingers from the thumb to the little one: the three joints and the tip. They lie
// where the rig has its bones, so whatever closes the hand closes these.
export const FINGERS: P[][] = [
  [[0.766, 1.418, -0.032], [0.800, 1.399, -0.014], [0.839, 1.377, 0.006], [0.866, 1.362, 0.019]],
  [[0.859, 1.439, -0.035], [0.900, 1.439, -0.035], [0.934, 1.439, -0.035], [0.959, 1.438, -0.035]],
  [[0.861, 1.441, -0.060], [0.903, 1.441, -0.062], [0.937, 1.441, -0.064], [0.964, 1.440, -0.065]],
  [[0.858, 1.441, -0.083], [0.897, 1.441, -0.084], [0.928, 1.441, -0.085], [0.955, 1.440, -0.086]],
  [[0.847, 1.439, -0.106], [0.887, 1.439, -0.109], [0.914, 1.439, -0.111], [0.938, 1.438, -0.113]],
]
const cone = (x: number, y: number, z: number, a: P, b: P, ra: number, rb: number) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], t = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz))
  return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t, z - a[2] - uz * t) - (ra + (rb - ra) * t)
}
function hand(arm: Field, slim: number): Field {
  // Radii at the joints. The middle and ring fingers lie closest; thicker ones would
  // leave less than a cell of the grid between them and grow together.
  const R = [[0.0165, 0.0120, 0.0112, 0.0090], [0.0098, 0.0094, 0.0085, 0.0074], [0.0096, 0.0087, 0.0082, 0.0074], [0.0092, 0.0083, 0.0078, 0.0070], [0.0087, 0.0081, 0.0074, 0.0065]].map(r => r.map(v => v * slim))
  const heel: P = [0.752, 1.434, -0.074], pad: P = [0.762, 1.426, -0.044], edge: P = [0.765, 1.430, -0.092]
  return (x, y, z) => {
    let palm = arm(x, y, z)
    // The palm: four bones fanning out to the knuckles, filled in between.
    for (let i = 1; i < 5; i++) palm = blend(palm, cone(x, y, z, heel, FINGERS[i][0], 0.0165 * slim, 0.0128 * slim), 0.016)
    palm = blend(palm, cone(x, y, z, pad, FINGERS[0][1], 0.0185 * slim, 0.0135 * slim), 0.012)
    palm = blend(palm, cone(x, y, z, [0.768, 1.429, -0.050], [0.822, 1.431, -0.046], 0.0145 * slim, 0.0120 * slim), 0.010)
    palm = blend(palm, cone(x, y, z, edge, [0.832, 1.433, -0.103], 0.0150 * slim, 0.0125 * slim), 0.012)
    if (palm < -0.012) return palm
    let tips = 9
    for (let i = 0; i < 5; i++) {
      const f = FINGERS[i]
      let d = 9
      for (let k = i ? 0 : 1; k < 3; k++) d = Math.min(d, cone(x, y, z, f[k], f[k + 1], R[i][k], R[i][k + 1]))
      tips = Math.min(tips, d)
    }
    return blend(palm, tips, 0.009)
  }
}

const SHOE = (() => {
  const line: number[][] = [[0.088, -0.074, 0.0375], [0.090, 0.02, 0.0365], [0.094, 0.105, 0.0455], [0.088, 0.158, 0.040]]
  return (x: number, z: number) => {
    let d = 9
    for (let i = 0; i < 3; i++) d = blend(d, cone(x, 0, z, [line[i][0], 0, line[i][1]], [line[i + 1][0], 0, line[i + 1][1]], line[i][2], line[i + 1][2]), 0.02)
    return d
  }
})()

// Heights around the neck are measured from a plane that slopes down to the front.
export const level = (y: number, z: number) => y + (z + 0.03) * 0.34
const ring = (x: number, z: number) => Math.hypot(x, z + 0.028)
// Just under a round collar the skin of a moulded head takes over, at MEET. Each skin
// ends a little way past it, sunk under the other one.
export const MEET = 1.489, sunk = (high: number) => 0.007 * smooth(MEET + 0.002, MEET + 0.011, high)
// How far a point lies inside the neck opening, which a V deepens at the front.
function opening(v: number): Field {
  const foot = 1.487 - v
  return (x, y, z) => {
    const round = (level(y, z) - 1.504 - 1.1 * Math.max(0, ring(x, z) - 0.076)) * 0.7
    if (!v || z < 0) return round
    const ax = Math.sqrt(x * x + 4e-6), vee = (y - foot - ax * (v / 0.068) - Math.max(0, 0.03 - z) * 2) / Math.hypot(1, v / 0.068)
    return -blend(-round, -vee, 0.010)
  }
}
// Where a shirt without sleeves ends: the armhole narrows towards the top of the shoulder.
const armhole = (y: number) => 0.163 + 0.03 * smooth(1.40, 1.30, y) + Math.max(0, 1.27 - y)

interface Figure { pieces: Piece[], skin: Field, hollow: Field, shirt: Field }
function figure({ build: b, cut, v, bands }: Shape): Figure {
  const A = b.arm, L = b.leg, bare = cut.sleeve < 0.2, woman = b.bust > 0, tone = woman ? 0.6 : 1, slim = woman ? 0.90 : 1
  // The wrist changes less from one person to the next than the upper arm.
  const W = 0.45 * A + 0.55 * slim, E = 0.75 * A + 0.25 * slim
  const arm = limb("x", [
    [0.03, 1.462, -0.044, 0.010, 0.012], [0.11, 1.452, -0.056, 0.043 * A, 0.045 * A], [0.17, 1.446, -0.061, 0.051 * A, 0.050 * A], [0.21, 1.443, -0.063, 0.0525 * A, 0.051 * A], [0.27, 1.441, -0.063, 0.0490 * A, 0.0480 * A], [0.33, 1.441, -0.064, 0.0450 * A, 0.0455 * A],
    [0.40, 1.441, -0.067, 0.0405 * A, 0.0415 * A], [0.45, 1.441, -0.069, 0.0375 * E, 0.0385 * E], [0.49, 1.441, -0.069, 0.0385 * E, 0.0395 * E], [0.54, 1.441, -0.067, 0.0385 * E, 0.0395 * E], [0.60, 1.441, -0.074, 0.0335 * E, 0.0355 * E],
    [0.66, 1.441, -0.074, 0.0270 * W, 0.0305 * W], [0.71, 1.440, -0.074, 0.0222 * W, 0.0282 * W], [0.75, 1.438, -0.074, 0.0205 * W, 0.0285 * W], [0.79, 1.436, -0.074, 0.017 * W, 0.028 * W]], [
    [0.225, 0.065, 1, 0.15, 0.0055 * tone, 1.4], [0.335, 0.062, 0.1, 1, 0.0080 * tone, 2.2], [0.300, 0.075, -0.35, -1, 0.0075 * tone, 1.8],
    [0.545, 0.060, 0.55, 1, 0.0045 * tone, 1.6], [0.535, 0.060, -0.7, -0.6, 0.0050 * tone, 1.6], [0.470, 0.020, 0, -1, 0.0055, 5], [0.712, 0.013, 0.7, -1, 0.0030, 6]])
  const leg0 = limb("y", [
    [0.035, 0.089, -0.030, 0.026, 0.034], [0.075, 0.089, -0.034, 0.0250, 0.0335], [0.11, 0.089, -0.036, 0.0265 * (L + 1) / 2, 0.0325], [0.16, 0.089, -0.036, 0.0290 * L, 0.0330 * L], [0.22, 0.0895, -0.032, 0.0345 * L, 0.0370 * L],
    [0.29, 0.090, -0.027, 0.0425 * L, 0.0440 * L], [0.36, 0.090, -0.022, 0.0480 * L, 0.0495 * L], [0.43, 0.0895, -0.015, 0.0480 * L, 0.0495 * L], [0.49, 0.089, -0.006, 0.0460 * L, 0.0485 * L], [0.54, 0.0885, 0.001, 0.0490 * L, 0.0520 * L],
    [0.60, 0.0885, 0.004, 0.0565 * L, 0.0590 * L], [0.68, 0.089, 0.006, 0.0670 * L, 0.0700 * L], [0.77, 0.090, 0.005, 0.0760 * L, 0.0790 * L], [0.87, 0.090, 0.002, 0.0815 * L, 0.0850 * L], [0.94, 0.088, 0, 0.081 * L, 0.086 * L], [1.02, 0.074, 0, 0.056 * L, 0.074 * L], [1.10, 0.060, 0, 0.030, 0.036]], [
    [0.72, 0.10, 1, 0.5, 0.0070 * tone, 1.8], [0.600, 0.040, -0.75, 0.7, 0.0085 * tone, 2.6], [0.625, 0.045, 0.8, 0.6, 0.0050 * tone, 2.6], [0.73, 0.10, 0, -1, 0.0060 * tone, 1.8], [0.533, 0.026, 0, 1, 0.0060, 4],
    [0.400, 0.058, -0.65, -0.8, 0.0105 * (0.4 + 0.6 * tone), 2.4], [0.418, 0.050, 0.65, -0.8, 0.0085 * (0.4 + 0.6 * tone), 2.4], [0.34, 0.09, 0.6, 0.7, 0.0030, 2.5], [0.122, 0.013, -1, 0.15, 0.0040, 5], [0.115, 0.013, 1, -0.1, 0.0040, 5]])
  // The sock is a little thicker than the leg.
  const leg: Field = (x, y, z) => leg0(x, y, z) - 0.0030 * smooth(cut.sock + 0.003, cut.sock - 0.003, y)
  // The modelled heads bring a neck of their own, down to `end`. This one goes round
  // it and up behind the jaw, so its lower edge never shows when the head tips.
  const n = b.neck, base = woman ? 0.049 : 0.0585, end = woman ? 1.502 : 1.520
  const neck = limb("y", [[1.34, 0, -0.052, base * 0.9, base * 0.8], [1.43, 0, -0.038, base, base * 0.95], [1.475, 0, -0.026, base * 1.02, base * 1.04], [end, 0, -0.0170, n * 1.25, n * 1.27], [end + 0.040, 0, -0.0145, n * 1.07, n * 1.26], [1.62, 0, -0.0145, n * 1.05, n * 1.24]], [])
  const c = b.chest, w = b.waist, s = b.seat, f = b.bust, mid = (w + c) / 2
  // What gives a chest its planes: the breast, the blades and the hollow of the spine.
  const relief = (x: number, y: number, z: number) => z > 0
    ? smooth(0, 0.05, z) * (woman ? f * 1.55 * (bell(x - 0.070, 0.056) + bell(x + 0.070, 0.056)) * bell(y - 1.262 - 0.012 * smooth(1.26, 1.33, y), 0.074) : 0.0075 * (bell(x - 0.078, 0.062) + bell(x + 0.078, 0.062)) * bell(y - 1.325, 0.055))
    : smooth(0, -0.05, z) * (0.0070 * tone * (bell(x - 0.085, 0.05) + bell(x + 0.085, 0.05)) * bell(y - 1.35, 0.075) - 0.0050 * bell(x, 0.028) * smooth(0.96, 1.08, y) * smooth(1.44, 1.32, y))
  const trunk = limb("y", [[1.10, 0, 0, 0.150 * w, 0.106 * w], [1.20, 0, -0.002, 0.153 * mid, 0.106 * mid], [1.30, 0, -0.008, 0.163 * c, 0.107 * c], [1.38, 0, -0.018, 0.157 * c, 0.098 * c], [1.44, 0, -0.028, 0.132 * c, 0.080 * c], [1.485, 0, -0.034, 0.090, 0.058], [1.52, 0, -0.032, 0.048, 0.040], [1.56, 0, -0.026, 0.018, 0.018]], [], 2.3)
  const skin: Field = (x, y, z) => {
    const a = Math.abs(x)
    let d = trunk(x, y, z)
    if (d < 0.05) d -= relief(x, y, z) * 0.9
    if (a > 0.03) d = blend(d, arm(a, y, z), 0.050)
    return y > 1.34 ? blend(d, neck(x, y, z), 0.036) : d
  }
  // The pit between the collar bones, which the throat of a moulded head runs into.
  const hollow: Field = (x, y, z) => skin(x, y, z) + (z > -0.01 && y > 1.35 ? 0.009 * smooth(-0.01, 0.04, z) * bell(x, 0.070) * bell(y - 1.480, 0.045) : 0)
  // The shirt hangs from the chest and the blades instead of following the waist in.
  const dress = cut.dress, hang = woman ? 0.55 : 0.8, wl = w + (c - w) * hang * 0.6
  const cloth = limb("y", [...(dress ? [[cut.skirt - 0.03, 0, 0, 0.226 * s, 0.190 * s], [0.80, 0, -0.004, 0.203 * s, 0.165 * s], [0.90, 0, -0.004, 0.186 * s, 0.147 * s], [0.98, 0, -0.002, 0.168 * s, 0.128 * s]]
    : [[0.78, 0, -0.006, 0.187 * s, 0.148 * s], [0.88, 0, -0.006, 0.182 * s, 0.139 * s], [0.97, 0, -0.003, 0.173 * (s + wl) / 2, 0.128 * (s + wl) / 2]]),
    [1.08, 0, 0.001, 0.164 * wl, 0.118 * wl], [1.18, 0, 0.001, 0.166 * (wl + c) / 2, 0.114 * (wl + c) / 2], [1.28, 0, -0.005, 0.171 * c, 0.114 * c], [1.36, 0, -0.014, 0.167 * c, 0.108 * c], [1.43, 0, -0.026, 0.142 * c, 0.090 * c], [1.49, 0, -0.033, 0.096, 0.064], [1.53, 0, -0.033, 0.058, 0.046], [1.58, 0, -0.028, 0.020, 0.020]], [], 2.35)
  const sleeve = limb("x", [[0.03, 1.462, -0.044, 0.012, 0.014], [0.10, 1.450, -0.058, 0.048 * A, 0.050 * A], [0.17, 1.441, -0.062, 0.057 * A + 0.003, 0.058 * A + 0.003], [0.23, 1.436, -0.063, 0.060 * A + 0.003, 0.060 * A + 0.003], [0.31, 1.432, -0.064, 0.061 * A + 0.004, 0.062 * A + 0.004], [0.46, 1.426, -0.074, 0.067 * A + 0.005, 0.068 * A + 0.005]], [])
  // Loose cloth hangs in soft flutes that grow towards the hem.
  const flutes = (x: number, y: number, z: number, from: number, to: number) => { const q = Math.atan2(x, z); return smooth(from, to, y) * (Math.sin(q * 7 + 1.4 * Math.sin(q * 2 + 0.6) + y * 5) + 0.6 * Math.sin(q * 12 + 2 - y * 8)) }
  const G = cut.wide * s, seat = limb("y", [[0.74, 0, -0.004, 0.150 * s, 0.120 * s], [0.86, 0, -0.008, 0.160 * s, 0.124 * s], [0.95, 0, -0.005, 0.158 * s, 0.119 * s], [1.03, 0, -0.002, 0.140 * s, 0.100 * s], [1.14, 0, 0, 0.100 * s, 0.070 * s]], [], 2.3)
  const tights = cut.wide < 0.8, tube = limb("y", [[0.50, 0.099, 0.004, 0.098 * G, 0.104 * G], [0.62, 0.097, 0.003, 0.095 * G, 0.102 * G], [0.74, 0.093, 0.001, 0.090 * G, 0.098 * G], [0.84, 0.086, -0.003, 0.084 * s, 0.098 * s], [0.93, 0.081, -0.005, 0.077 * s, 0.093 * s], [1.02, 0.068, -0.003, 0.054 * s, 0.068 * s], [1.10, 0.056, 0, 0.028, 0.036]], [])
  const shorts: Field = (x, y, z) => {
    const a = Math.abs(x)
    const one = tights ? leg0(a, y, z) - 0.005 : blend(tube(a, y, z) - 0.0030 * flutes(a - 0.095, y, z, 0.82, cut.shorts), leg0(a, y, z) - 0.004, 0.012)
    // Each leg stops short of the other, by more than a cell of the grid so that they
    // come apart; the seat bridges them, lower under a skirt, where a lunge pulls it up past the skin.
    return blend(Math.max(seat(a, y, z), (cut.skirt ? 0.760 : 0.785) - y), -blend(-one, a - 0.004 - 0.010 * smooth(0.785, 0.745, y), 0.012), 0.028)
  }
  const S = limb("y", [[cut.skirt - 0.03, 0, 0, 0.220 * s, 0.186 * s], [0.80, 0, -0.004, 0.188 * s, 0.153 * s], [0.90, 0, -0.005, 0.168 * s, 0.131 * s], [0.99, 0, -0.002, 0.150 * s, 0.112 * s], [1.14, 0, 0, 0.100 * s, 0.070 * s]], [], 2.2)
  // Pleats: folds with a sharper outer edge than a sine has.
  const skirt: Field = (x, y, z) => { const q = Math.atan2(z, x) * 14; return blend(S(x, y, z) - 0.0065 * smooth(0.90, cut.skirt, y) * Math.sin(q + 0.6 * Math.sin(q)), shorts(x, y, z) - 0.0090, 0.010) }
  const shirt: Field = (x, y, z) => {
    const a = Math.abs(x)
    let d = cloth(x, y, z)
    if (d < 0.05) d -= relief(x, y, z) + (dress ? 0.0035 * flutes(x, y, z, 0.90, cut.skirt) : 0.0026 * (woman ? 0.7 : 1) * flutes(x, y, z, 1.16, cut.hem))
    if (!bare && a > 0.03) d = blend(d, sleeve(a, y, z) - 0.0012 * Math.sin(a * 95 + z * 40 + (x > 0 ? 0 : 2)) * smooth(0.22, 0.32, a), 0.060)
    // Whatever is worn or lies beneath stays beneath.
    if (y < 1.13) d = blend(d, cut.skirt && !dress ? skirt(x, y, z) - 0.008 : shorts(x, y, z) - (dress ? 0.013 : 0.008), 0.014)
    return y > 1.12 ? blend(d, skin(x, y, z) - 0.0060 - 0.0030 * smooth(1.40, 1.46, y), 0.014) : d
  }
  const open = opening(v), cuff: Field = (x, y) => (bare ? armhole(y) : cut.sleeve) - Math.abs(x)
  const skirtHem = (x: number) => cut.skirt + (dress ? 0.024 * smooth(0.19, 0.07, Math.abs(x)) : 0)
  const pieces: Piece[] = [
    // Skin well under the cloth is never seen, and could only push through it.
    { part: PART.SKIN, field: b.cut ? (x, y, z) => hollow(x, y, z) + sunk(level(y, z)) : skin, min: [-0.30, 1.29, -0.17], max: [0.30, b.cut ? 1.55 : 1.62, 0.10], cell: 0.0100, edges: [...(b.cut ? [{ at: (_: number, y: number, z: number) => MEET + 0.011 - level(y, z) }] : []), { at: (x, y, z) => Math.max(open(x, y, z) + 0.055, (Math.abs(x) - (bare ? armhole(y) : cut.sleeve)) + 0.05) }] },
    { part: PART.SKIN, field: arm, min: [Math.max(0.28, bare ? 0 : cut.sleeve - 0.08), 1.36, -0.14], max: [0.726, 1.51, 0.01], cell: 0.0100, mirror: true },
    { part: PART.SKIN, field: hand(arm, slim), min: [0.712, 1.34, -0.135], max: [0.985, 1.47, 0.045], cell: 0.0042, mirror: true },
    { part: PART.SKIN, field: leg, min: [0.01, 0.03, -0.11], max: [0.20, cut.shorts + 0.10, 0.11], cell: 0.0105, mirror: true },
    { part: PART.SHIRT, field: shirt, min: [-Math.max(0.27, bare ? 0 : cut.sleeve + 0.025), (dress ? cut.skirt : cut.hem) - 0.025, -0.23], max: [Math.max(0.27, bare ? 0 : cut.sleeve + 0.025), 1.58, 0.23], cell: 0.0115, edges: [
      { at: (x, y, z) => -open(x, y, z), hem: 0.0035 }, { at: cuff, hem: 0.0030 }, { at: (x, y) => y - (dress ? skirtHem(x) : cut.hem), hem: 0.0030 }] },
    { part: PART.SHORTS, field: shorts, min: [-0.26, cut.shorts - 0.025, -0.18], max: [0.26, 0.955, 0.18], cell: 0.0115, edges: [{ at: (_, y) => y - cut.shorts, hem: 0.0030 }] },
    // The upper leans in towards the laces, and is open around the ankle.
    { part: PART.SHOE, field: (x, y, z) => { const top = 0.128 - 0.080 * smooth(0.025, 0.150, z); return -blend(-(SHOE(x, z) + 0.002 + Math.max(0, y - 0.03) * (0.03 + 0.13 * smooth(-0.03, 0.05, z))), -(y - top), 0.012) }, min: [0.02, -0.01, -0.13], max: [0.16, 0.15, 0.225], cell: 0.0080, mirror: true, edges: [{ at: (_, y, z) => 0.106 + 0.012 * smooth(-0.06, -0.10, z) + 0.06 * smooth(0.0, 0.035, z) - y, hem: 0.0045 }] },
    { part: PART.SOLE, field: (x, y, z) => { const top = 0.026 + 0.008 * smooth(0.0, -0.08, z) + 0.006 * smooth(0.14, 0.19, z); return -blend(-(SHOE(x, z) - 0.0045 + 0.004 * smooth(0.012, 0, y)), -Math.max(y - top, 0.001 - y), 0.006) }, min: [0.015, -0.015, -0.13], max: [0.165, 0.05, 0.225], cell: 0.0075, mirror: true },
  ]
  if (cut.skirt && !dress) pieces.push({ part: PART.SKIRT, field: skirt, min: [-0.26, cut.skirt - 0.025, -0.23], max: [0.26, 0.95, 0.23], cell: 0.0110, edges: [{ at: (x, y) => y - skirtHem(x), hem: 0.0025 }] })
  bands.forEach((d, i) => {
    const side = d.side === "L" ? 1 : -1, on = d.on === "arm" ? arm : leg0, place = (x: number, y: number) => d.on === "arm" ? x * side : y
    const lo: P = d.on === "arm" ? [d.from - 0.02, 1.36, -0.15] : [0.01, d.from - 0.02, -0.12], hi: P = d.on === "arm" ? [d.to + 0.02, 1.52, 0.02] : [0.18, d.to + 0.02, 0.10]
    const hem = d.thick, tuck = Math.min(d.thick * 3, (d.to - d.from) * 0.4)
    // Elastic grips a little tighter at its ends.
    const field: Field = (x, y, z) => { const at = place(x, y); return on(x * side, y, z) - d.thick * (0.75 + 0.25 * smooth(0, 0.006, Math.min(at - d.from, d.to - at))) }
    pieces.push({ part: PART.BAND + i, field, min: side > 0 ? lo : [-hi[0], lo[1], lo[2]], max: side > 0 ? hi : [-lo[0], hi[1], hi[2]], cell: Math.min(0.0080, (d.to - d.from) / 3), edges: [{ at: (x, y) => place(x, y) - d.from, hem, tuck }, { at: (x, y) => d.to - place(x, y), hem, tuck }] })
  })
  return { pieces, skin, hollow, shirt }
}

export interface Made { pos: number[], nor: number[], part: number[], index: number[] }

// Surface nets, with each point then moved onto the surface.
function mesh(p: Piece, out: Made) {
  const f = p.field, c = p.cell, n = [0, 1, 2].map(i => Math.ceil((p.max[i] - p.min[i]) / c) + 1), at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k)
  const v = new Float32Array(n[0] * n[1] * n[2]), id = new Int32Array(v.length).fill(-1)
  // Whole blocks far from the surface need only one look.
  const B = 5, far = B * c * 0.9 * 1.45
  for (let k0 = 0; k0 < n[2]; k0 += B) for (let j0 = 0; j0 < n[1]; j0 += B) for (let i0 = 0; i0 < n[0]; i0 += B) {
    const m = f(p.min[0] + (i0 + 2) * c, p.min[1] + (j0 + 2) * c, p.min[2] + (k0 + 2) * c), skip = Math.abs(m) > far
    for (let k = k0; k < Math.min(n[2], k0 + B); k++) for (let j = j0; j < Math.min(n[1], j0 + B); j++) for (let i = i0; i < Math.min(n[0], i0 + B); i++)
      v[at(i, j, k)] = skip ? m : f(p.min[0] + i * c, p.min[1] + j * c, p.min[2] + k * c)
  }
  const g: P = [0, 0, 0]
  const slope = (of: Field, x: number, y: number, z: number, e: number) => {
    const a = of(x + e, y - e, z - e), b = of(x - e, y - e, z + e), d = of(x - e, y + e, z - e), h = of(x + e, y + e, z + e)
    g[0] = a - b - d + h; g[1] = -a - b + d + h; g[2] = -a + b - d + h
    const l = Math.hypot(g[0], g[1], g[2]) || 1
    g[0] /= l; g[1] /= l; g[2] /= l
    return l / (4 * e)
  }
  const pos: number[] = [], nor: number[] = [], add = (x: number, y: number, z: number) => {
    for (let r = 0; r < 2; r++) { const l = slope(f, x, y, z, 0.0015), d = clamp(f(x, y, z) / Math.max(l, 0.3), -c / 2, c / 2); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d }
    slope(f, x, y, z, 0.0025)
    pos.push(x, y, z); nor.push(g[0], g[1], g[2])
    return pos.length / 3 - 1
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const base = at(i, j, k), X = 1, Y = n[0], Z = n[0] * n[1]
    let cnt = 0, sx = 0, sy = 0, sz = 0
    const inside = v[base] < 0
    if (inside === v[base + X] < 0 && inside === v[base + Y] < 0 && inside === v[base + Z] < 0 && inside === v[base + X + Y] < 0 && inside === v[base + X + Z] < 0 && inside === v[base + Y + Z] < 0 && inside === v[base + X + Y + Z] < 0) continue
    for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) {
      const o = [0, 0, 0]; o[(a + 1) % 3] = b & 1; o[(a + 2) % 3] = b >> 1
      const q = [...o]; q[a] = 1
      const va = v[base + o[0] + o[1] * Y + o[2] * Z], vb = v[base + q[0] + q[1] * Y + q[2] * Z]
      if (va < 0 === vb < 0) continue
      const t = va / (va - vb); cnt++
      sx += o[0] + (q[0] - o[0]) * t; sy += o[1] + (q[1] - o[1]) * t; sz += o[2] + (q[2] - o[2]) * t
    }
    id[base] = add(p.min[0] + (i + sx / cnt) * c, p.min[1] + (j + sy / cnt) * c, p.min[2] + (k + sz / cnt) * c)
  }
  let index: number[] = []
  const s = [1, n[0], n[0] * n[1]], gap = (a: number, b: number) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) for (let a = 0; a < 3; a++) {
    const o = at(i, j, k), inside = v[o] < 0
    if (inside === v[o + s[a]] < 0) continue
    const u = s[(a + 1) % 3], w = s[(a + 2) % 3], q = [id[o], id[o - u], id[o - u - w], id[o - w]]
    if (!inside) q.reverse()
    if (gap(q[0], q[2]) <= gap(q[1], q[3])) index.push(q[0], q[1], q[2], q[0], q[2], q[3]); else index.push(q[1], q[2], q[3], q[1], q[3], q[0])
  }
  for (const e of p.edges ?? []) index = trim(e, index)

  // Cuts along the line where `at` is zero. Points close to the line move onto it
  // first, which leaves no slivers and no trace of the grid.
  function trim({ at: cut, hem, tuck }: Edge, old: number[]): number[] {
    const d = new Float32Array(pos.length / 3), used = new Uint8Array(d.length)
    for (const i of old) if (!used[i]) {
      used[i] = 1; const k = i * 3
      d[i] = cut(pos[k], pos[k + 1], pos[k + 2])
      if (Math.abs(d[i]) > c * 1.5) continue
      for (let r = 0; r < 3; r++) {
        const l = slope(cut, pos[k], pos[k + 1], pos[k + 2], 0.0008), h = cut(pos[k], pos[k + 1], pos[k + 2]), a = g[0] * nor[k] + g[1] * nor[k + 1] + g[2] * nor[k + 2], tx = g[0] - a * nor[k], ty = g[1] - a * nor[k + 1], tz = g[2] - a * nor[k + 2], tt = tx * tx + ty * ty + tz * tz
        if (!r && Math.abs(h) > c * 0.32 * l * Math.sqrt(tt)) break
        const m = clamp(h / l / Math.max(tt, 0.1), -c, c)
        pos[k] -= tx * m; pos[k + 1] -= ty * m; pos[k + 2] -= tz * m; d[i] = 0
      }
      if (!d[i]) { const x = pos[k], y = pos[k + 1], z = pos[k + 2], l = slope(f, x, y, z, 0.0025), h = f(x, y, z) / Math.max(l, 0.3); pos[k] -= g[0] * h; pos[k + 1] -= g[1] * h; pos[k + 2] -= g[2] * h; nor[k] = g[0]; nor[k + 1] = g[1]; nor[k + 2] = g[2] }
    }
    const made = new Map<number, number>(), next: number[] = [], on = (i: number) => i >= d.length || d[i] === 0
    const cross = (a: number, b: number) => {
      const key = Math.min(a, b) * 1048576 + Math.max(a, b)
      let m = made.get(key)
      if (m === undefined) {
        let lo = d[a] > 0 ? a : b, hi = d[a] > 0 ? b : a, t0 = 0, t1 = 1, x = 0, y = 0, z = 0
        for (let r = 0; r < 12; r++) { const t = (t0 + t1) / 2; x = pos[lo * 3] + (pos[hi * 3] - pos[lo * 3]) * t; y = pos[lo * 3 + 1] + (pos[hi * 3 + 1] - pos[lo * 3 + 1]) * t; z = pos[lo * 3 + 2] + (pos[hi * 3 + 2] - pos[lo * 3 + 2]) * t; if (cut(x, y, z) > 0) t0 = t; else t1 = t }
        made.set(key, m = add(x, y, z))
      }
      return m
    }
    for (let t = 0; t < old.length; t += 3) {
      const tri = [old[t], old[t + 1], old[t + 2]], poly: number[] = []
      if (tri.every(i => d[i] <= 0)) continue
      for (let i = 0; i < 3; i++) { const a = tri[i], b = tri[(i + 1) % 3]; if (d[a] >= 0) poly.push(a); if (d[a] * d[b] < 0) poly.push(cross(a, b)) }
      for (let i = 1; i + 1 < poly.length; i++) next.push(poly[0], poly[i], poly[i + 1])
    }
    if (hem) turn(next, cut, hem, tuck ?? hem * 3, on)
    return next
  }

  // Rolls the cut edge over and a little way back inside.
  function turn(index: number[], cut: Field, thick: number, tuck: number, on: (i: number) => boolean) {
    const seen = new Set<number>(), rim: [number, number][] = []
    for (let t = 0; t < index.length; t += 3) for (let i = 0; i < 3; i++) { const a = index[t + i], b = index[t + (i + 1) % 3]; if (on(a) && on(b)) seen.add(a * 1048576 + b) }
    for (const k of seen) { const a = Math.floor(k / 1048576), b = k % 1048576; if (!seen.has(b * 1048576 + a)) rim.push([a, b]) }
    const rolled = new Map<number, number>(), roll = (i: number) => {
      let r = rolled.get(i)
      if (r === undefined) {
        const k = i * 3, x = pos[k], y = pos[k + 1], z = pos[k + 2], nx = nor[k], ny = nor[k + 1], nz = nor[k + 2]
        slope(cut, x, y, z, 0.0008)
        const a = g[0] * nx + g[1] * ny + g[2] * nz, tx = a * nx - g[0], ty = a * ny - g[1], tz = a * nz - g[2], l = Math.hypot(tx, ty, tz) || 1, X = tx / l, Y = ty / l, Z = tz / l
        rolled.set(i, r = pos.length / 3)
        for (const [o, m, no, nm] of [[0.35, -0.15, 0.7, 0.7], [0.5, -0.5, 1, 0], [0.35, -0.85, 0.7, -0.7], [-tuck / thick, -1, 0, -1]]) { pos.push(x + (X * o + nx * m) * thick, y + (Y * o + ny * m) * thick, z + (Z * o + nz * m) * thick); nor.push(X * no + nx * nm, Y * no + ny * nm, Z * no + nz * nm) }
      }
      return r
    }
    for (const [a, b] of rim) {
      const A = roll(a), B = roll(b)
      index.push(b, a, A, b, A, B)
      for (let r = 0; r < 3; r++) index.push(B + r, A + r, A + r + 1, B + r, A + r + 1, B + r + 1)
    }
  }

  const map = new Int32Array(pos.length / 3).fill(-1), first = out.part.length, from = out.index.length
  for (const i of index) {
    if (map[i] < 0) { map[i] = out.part.length; out.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); out.nor.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); out.part.push(p.part) }
    out.index.push(map[i])
  }
  if (!p.mirror) return
  const count = out.part.length - first, end = out.index.length
  for (let i = first; i < first + count; i++) { out.pos.push(-out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]); out.nor.push(-out.nor[i * 3], out.nor[i * 3 + 1], out.nor[i * 3 + 2]); out.part.push(p.part) }
  for (let i = from; i < end; i += 3) out.index.push(out.index[i] + count, out.index[i + 2] + count, out.index[i + 1] + count)
}

// A sheet of rows and columns, with normals from its own shape. `wrap` closes the columns.
function sheet(out: Made, part: number, rows: number, cols: number, wrap: boolean, at: (i: number, j: number) => P) {
  const first = out.part.length, last = wrap ? cols : cols - 1
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { out.pos.push(...at(i, j)); out.nor.push(0, 0, 0); out.part.push(part) }
  const face = (a: number, b: number, c: number) => {
    const p = out.pos, u = [0, 1, 2].map(k => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map(k => p[c * 3 + k] - p[a * 3 + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) out.nor[i * 3 + k] += n[k]
    out.index.push(a, b, c)
  }
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j < last; j++) { const a = first + i * cols + j, b = first + i * cols + (j + 1) % cols; face(a, b, a + cols); face(b, b + cols, a + cols) }
  for (let i = first; i < out.part.length; i++) { const l = Math.hypot(out.nor[i * 3], out.nor[i * 3 + 1], out.nor[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) out.nor[i * 3 + k] /= l }
}

// A folded polo collar that stands on the edge of the neck and lies on the shoulders.
function collar(shirt: Field, out: Made) {
  // [away from the neck, up, share of the point at the front], round the fold and back underneath.
  const cut = [[0.003, -0.010, 0], [0.002, 0.006, 0], [0.001, 0.018, 0], [0.002, 0.0255, 0], [0.005, 0.0275, 0], [0.010, 0.0240, 0], [0.017, 0.010, 0], [0.024, -0.006, 0.4], [0.029, -0.019, 1], [0.0275, -0.0205, 1], [0.022, -0.008, 0.4], [0.012, 0.012, 0]]
  const cols = 49, open = 0.20
  sheet(out, PART.COLLAR, cut.length, cols, false, (i, j) => {
    const q = open + (Math.PI * 2 - open * 2) * j / (cols - 1), X = Math.sin(q), Z = Math.cos(q), [o, u, tip] = cut[i]
    // The seam: where the shirt meets the slope the neck is cut along.
    let r = 0.05
    const high = (r: number, z: number) => 1.504 + 1.1 * Math.max(0, r - 0.076) - (z + 0.03) * 0.34
    for (; r < 0.10; r += 0.001) { const z = -0.028 + Z * r; if (shirt(X * r, high(r, z), z) > 0) break }
    const front = smooth(0.75, 0, Math.min(q, Math.PI * 2 - q)), R = r + o + 0.007 * front * tip, z = -0.028 + Z * R
    const p: P = [X * R, high(r, -0.028 + Z * r) + u - (tip ? 0.022 * front * tip + 0.006 * tip : 0), z]
    // Keep it off the shirt it lies on.
    if (i > 5) for (let k = 0; k < 6; k++) { const d = shirt(...p), want = i < 9 ? 0.0055 : 0.0025; if (d >= want) break; p[1] += (want - d) * 0.8; p[0] += X * (want - d) * 0.5; p[2] += Z * (want - d) * 0.5 }
    return p
  })
}

// A thin chain that rests on the skin and the shirt.
function chain(on: Field, thick: number, out: Made) {
  const cols = 96, path: P[] = []
  for (let j = 0; j < cols; j++) {
    const q = Math.PI * 2 * j / cols, X = Math.sin(q), Z = Math.cos(q), dip = 0.024 * smooth(0.2, 1, Z)
    let r = 0.13, y = 0
    // From outside in, so that it lies on the outermost thing it meets.
    for (; r > 0.05; r -= 0.0005) { y = 1.506 - dip + 0.7 * Math.max(0, r - 0.076) - (Z * r - 0.028 + 0.03) * 0.34; if (on(X * r, y, Z * r - 0.028) < thick) break }
    path.push([X * r, y, Z * r - 0.028])
  }
  // Links bridge what they hang over.
  for (let k = 0; k < 12; k++) path.splice(0, cols, ...path.map((p, j): P => { const a = path[(j + cols - 1) % cols], b = path[(j + 1) % cols]; return [(a[0] + b[0]) / 4 + p[0] / 2, (a[1] + b[1]) / 4 + p[1] / 2, (a[2] + b[2]) / 4 + p[2] / 2] }))
  // A little clear of the skin, which moves with the neck while the chain does not.
  for (const p of path) for (let k = 0; k < 8; k++) { const d = thick + 0.003 - on(...p), l = Math.hypot(p[0], p[2] + 0.028); if (d <= 0) break; p[0] += p[0] / l * d * 0.7; p[1] += d * 0.7; p[2] += (p[2] + 0.028) / l * d * 0.7 }
  sheet(out, PART.CHAIN, 7, cols, true, (i, j) => { const a = -i / 6 * Math.PI * 2, [x, y, z] = path[j], l = Math.hypot(x, z + 0.028), o = Math.cos(a) * thick; return [x * (1 + o / l), y + Math.sin(a) * thick, (z + 0.028) * (1 + o / l) - 0.028] })
}

// The skin under a moulded head, as a distance from it.
export const skinOf = (of: Shape): Field => figure(of).hollow

const cache = new Map<string, Made>()
export function shape(of: Shape): Made {
  const key = JSON.stringify(of), old = cache.get(key)
  if (old) return old
  const out: Made = { pos: [], nor: [], part: [], index: [] }, { pieces, skin, shirt } = figure(of)
  for (const p of pieces) mesh(p, out)
  if (of.cut.polo) collar(shirt, out)
  if (of.cut.chain) { const open = opening(of.v); chain((x, y, z) => open(x, y, z) < 0.001 ? shirt(x, y, z) : skin(x, y, z), of.cut.chain, out) }
  cache.set(key, out)
  return out
}

// Takes a mesh made elsewhere, so the next body of this shape is ready at once.
export function stock(of: Shape, made: Made) { cache.set(JSON.stringify(of), made) }
