// Turns a figure's measurements into triangles: smooth limbs, a shirt, shorts or
// a skirt, shoes and bands, each meshed from a distance field in the T-pose.
// It touches neither the page nor three.js, so a worker can run it ahead of time.
export const PART = { MODEL: 0, SKIN: 1, SHIRT: 2, SHORTS: 3, SHOE: 4, COLLAR: 5, SKIRT: 6, SOLE: 7, CHAIN: 8, BAND: 10 } as const
type P = [number, number, number]
type Field = (x: number, y: number, z: number) => number
interface Piece { part: number, field: Field, min: P, max: P, cell: number, mirror: boolean }

// Lengths are metres on a figure 1.84 m tall; the rest are factors of girth.
export interface Build { legs: number, arms: number, shoulders: number, chest: number, waist: number, seat: number, arm: number, leg: number, neck: number, bust: number }
// `sleeve` is where the sleeve ends along the arm; below 0.2 there is none. A
// `dress` joins the skirt to the shirt. Below 0.8, `wide` makes the shorts tights.
export interface Cut { sleeve: number, polo: boolean, hem: number, shorts: number, wide: number, skirt: number, dress: boolean, sock: number, chain: number }
// A wristband, tape or support: along the arm (x) or up the leg (y).
export interface Band { on: "arm" | "leg", side: "L" | "R", from: number, to: number, thick: number }
export interface Shape { build: Build, cut: Cut, bands: Band[] }

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const blend = (a: number, b: number, k: number) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h) }

// Cuts `a` with `b`, leaving a hem rounded by k: a sharp one would show the grid.
const trim = (a: number, b: number, k = 0.007) => -blend(-a, -b, k)

// A round limb through points of varying radius: [x, y, z, r].
function limb(points: number[][], k = 0.02): Field {
  return (x, y, z) => {
    let d = 9
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay, az, ar] = points[i], [bx, by, bz, br] = points[i + 1]
      const ux = bx - ax, uy = by - ay, uz = bz - az
      const t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz))
      const e = Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - (ar + (br - ar) * t)
      d = i ? blend(d, e, k) : e
    }
    return d
  }
}

// An upright trunk of oval sections: [y, half width, half depth, centre z], with a
// smooth curve through them.
function trunk(rows: number[][]): Field {
  const n = rows.length - 1, slope = rows.map((_, i) => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(n, i + 1)]; return a.map((v, k) => (b[k] - v) / (b[0] - a[0])) })
  return (x, y, z) => {
    let i = 0
    while (i < n - 1 && y > rows[i + 1][0]) i++
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0], t = clamp((y - a[0]) / h), t2 = t * t, t3 = t2 * t
    const m = (k: number) => (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * slope[i][k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * h * slope[i + 1][k]
    const rx = m(1), rz = m(2), q = (Math.abs(x / rx) ** 2.3 + Math.abs((z - m(3)) / rz) ** 2.3) ** (1 / 2.3)
    return Math.max((q - 1) * Math.min(rx, rz), rows[0][0] - y, y - rows[n][0])
  }
}

const SHOE = limb([[0.087, 0, -0.068, 0.034], [0.090, 0, 0.02, 0.0345], [0.094, 0, 0.105, 0.0455], [0.088, 0, 0.158, 0.040]], 0.02)

function pieces({ build: b, cut, bands }: Shape): Piece[] {
  const A = b.arm, L = b.leg, bare = cut.sleeve < 0.2
  const arm = limb([[0.13, 1.450, -0.055, 0.050 * A], [0.205, 1.443, -0.064, 0.057 * A], [0.275, 1.441, -0.064, 0.047 * A], [0.36, 1.442, -0.066, 0.046 * A], [0.45, 1.441, -0.069, 0.037 * A], [0.525, 1.441, -0.071, 0.041 * A], [0.66, 1.441, -0.067, 0.029 * A], [0.765, 1.438, -0.066, 0.026]])
  const leg0 = limb([[0.088, 0.86, 0.004, 0.084 * L], [0.090, 0.70, 0.008, 0.074 * L], [0.089, 0.565, 0.004, 0.052 * L], [0.089, 0.51, 0.003, 0.048 * L], [0.089, 0.46, -0.010, 0.046 * L], [0.092, 0.37, -0.028, 0.054 * L], [0.089, 0.20, -0.036, 0.035 * L], [0.089, 0.075, -0.036, 0.034]], 0.03)
  // The sock is a little thicker than the leg.
  const leg: Field = (x, y, z) => leg0(x, y, z) - 0.0035 * smooth(cut.sock + 0.004, cut.sock - 0.004, y)
  // It meets the neck of the modelled heads, 54 mm round at y 1.56, and ends inside it.
  const n = b.neck, top = n < 0.9 ? 0.90 : 1, neck = limb([[0, 1.36, -0.045, 0.074 * n], [0, 1.45, -0.032, 0.063 * n], [0, 1.52, -0.022, 0.0555 * top], [0, 1.545, -0.017, 0.0538 * top], [0, 1.58, -0.012, 0.038 * top]], 0.01)
  const c = b.chest, w = b.waist, s = b.seat, f = b.bust
  const chest = trunk([[0.80, 0.196 * s, 0.158 * s, -0.004], [0.95, 0.178 * s, 0.138 * s, -0.002], [1.07, 0.158 * w, 0.120 * w, 0.002], [1.17, 0.158 * (w + c) / 2, 0.119 * (w + c) / 2 + f * 0.25, 0.002 + f * 0.4], [1.285, 0.174 * c, 0.124 * c + f * 0.6, -0.004 + f * 0.8], [1.36, 0.172 * c, 0.116 * c + f * 0.2, -0.012 + f * 0.3], [1.43, 0.150 * c, 0.100 * c, -0.022], [1.53, 0.074, 0.074, -0.026]])
  const sleeve = bare
    ? limb([[0.04, 1.470, -0.036, 0.062], [0.10, 1.462, -0.048, 0.062 * A], [0.185, 1.445, -0.063, 0.062 * A]], 0.03)
    : limb([[0.05, 1.472, -0.036, 0.062], [0.185, 1.440, -0.062, 0.073 * A], [0.30, 1.434, -0.064, 0.071 * A], [0.46, 1.428, -0.066, 0.076 * A]], 0.03)
  // Without sleeves the armhole narrows towards the top of the shoulder.
  const cuff: Field = bare ? (x, y) => Math.abs(x) - (0.163 + 0.03 * smooth(1.40, 1.30, y)) : x => Math.abs(x) - cut.sleeve
  const seat = trunk([[0.70, 0.146 * s, 0.122 * s, -0.004], [0.86, 0.156 * s, 0.126 * s, -0.008], [0.99, 0.146 * s, 0.112 * s, 0]])
  const W = cut.wide * s, short: Field = cut.wide < 0.8 ? (x, y, z) => leg0(x, y, z) - 0.006 : limb([[0.080, 0.88, 0, 0.078 * s], [0.090, 0.74, 0.007, 0.091 * W], [0.095, 0.50, 0.008, 0.095 * W]], 0.03)
  const ring = (x: number, z: number) => Math.hypot(x, z + 0.028), level = (y: number, z: number) => y + (z + 0.03) * 0.34
  // The neck opening dips at the front and leaves the tops of the shoulders round.
  const neckline: Field = (x, y, z) => (level(y, z) - 1.514 - 1.1 * Math.max(0, ring(x, z) - 0.066)) * 0.7
  const list: Piece[] = [
    { part: PART.SKIN, field: arm, min: [0.06, 1.36, -0.15], max: [0.80, 1.52, 0.02], cell: 0.0105, mirror: true },
    { part: PART.SKIN, field: (x, y, z) => Math.max(leg(x, y, z), y - cut.shorts - 0.08), min: [-0.02, 0.03, -0.11], max: [0.20, 0.95, 0.10], cell: 0.0115, mirror: true },
    { part: PART.SKIN, field: neck, min: [-0.09, 1.33, -0.14], max: [0.09, 1.67, 0.07], cell: 0.0105, mirror: false },
    { part: PART.SHIRT, field: (x, y, z) => trim(Math.max(blend(chest(x, y, z), sleeve(Math.abs(x), y, z), bare ? 0.035 : 0.055), neckline(x, y, z)), Math.max(cuff(x, y, z), cut.hem - y)), min: [-0.42, 0.79, -0.21], max: [0.42, 1.57, 0.21], cell: 0.0120, mirror: false },
    { part: PART.SHORTS, field: (x, y, z) => { const a = Math.abs(x); return trim(blend(Math.max(seat(a, y, z), 0.80 - y), Math.max(short(a, y, z), 0.004 - a * 0.9), 0.02), Math.max(cut.shorts - y, cut.dress ? y - 0.80 : -1)) }, min: [-0.26, cut.shorts - 0.04, -0.18], max: [0.26, 1.02, 0.18], cell: 0.0125, mirror: false },
    // The upper leans in towards the laces; the opening rises behind the ankle.
    { part: PART.SHOE, field: (x, y, z) => { const top = 0.118 - 0.070 * smooth(0.025, 0.150, z) - 0.012 * smooth(0.0, -0.05, z) + 0.010 * smooth(-0.07, -0.10, z); return -blend(-(SHOE(x, 0, z) + 0.002 + Math.max(0, y - 0.03) * 0.16), -(y - top), 0.028) }, min: [0.02, -0.01, -0.13], max: [0.16, 0.15, 0.225], cell: 0.0085, mirror: true },
    { part: PART.SOLE, field: (x, y, z) => { const top = 0.026 + 0.008 * smooth(0.0, -0.08, z) + 0.006 * smooth(0.14, 0.19, z); return -blend(-(SHOE(x, 0, z) - 0.0045 + 0.004 * smooth(0.012, 0, y)), -Math.max(y - top, 0.001 - y), 0.006) }, min: [0.015, -0.015, -0.13], max: [0.165, 0.05, 0.225], cell: 0.0075, mirror: true },
  ]
  if (cut.polo) list.push({
    part: PART.COLLAR, field: (x, y, z) => {
      const h = level(y, z), point = 0.022 * smooth(0, 0.07, z)
      return Math.max(Math.abs(ring(x, z) - 0.066 - (1.546 - h) * 0.52) - 0.0055, h - 1.546, 1.500 - point - h, z > 0 ? 0.010 + (1.546 - h) * 0.55 - Math.abs(x) : -1)
    }, min: [-0.115, 1.42, -0.145], max: [0.115, 1.60, 0.10], cell: 0.0068, mirror: false,
  })
  if (cut.chain) list.push({ part: PART.CHAIN, field: (x, y, z) => Math.hypot(ring(x, z) - 0.066, level(y, z) - 1.516) - cut.chain, min: [-0.09, 1.45, -0.12], max: [0.09, 1.57, 0.07], cell: 0.0055, mirror: false })
  if (cut.skirt) {
    const S = trunk(cut.dress
      ? [[cut.skirt - 0.02, 0.222 * s, 0.186 * s, 0], [0.80, 0.203 * s, 0.165 * s, -0.004], [0.90, 0.189 * s, 0.150 * s, -0.003], [0.965, 0.178 * s, 0.137 * s, -0.001]]
      : [[cut.skirt - 0.02, 0.216 * s, 0.182 * s, 0], [0.80, 0.184 * s, 0.150 * s, -0.004], [0.99, 0.150 * s, 0.115 * s, 0]])
    // Pleats, or for a dress a plain skirt whose hem dips at the sides.
    const pleat = cut.dress ? 0.0015 : 0.006, hem = (x: number) => cut.skirt + (cut.dress ? 0.024 * smooth(0.19, 0.07, Math.abs(x)) : 0)
    list.push({
      part: PART.SKIRT, field: (x, y, z) => trim(S(x, y, z) - pleat * smooth(0.88, cut.skirt, y) * Math.sin(Math.atan2(z, x) * 14), hem(x) - y),
      min: [-0.26, cut.skirt - 0.04, -0.22], max: [0.26, 1.02, 0.22], cell: 0.0115, mirror: false,
    })
  }
  bands.forEach((d, i) => {
    const side = d.side === "L" ? 1 : -1, on = d.on === "arm" ? arm : leg0
    const field: Field = (x, y, z) => { const at = d.on === "arm" ? x * side : y; return -blend(-(on(x * side, y, z) - d.thick), -Math.max(d.from - at, at - d.to), 0.006) }
    const lo: P = d.on === "arm" ? [d.from - 0.02, 1.36, -0.15] : [0.01, d.from - 0.02, -0.12], hi: P = d.on === "arm" ? [d.to + 0.02, 1.52, 0.02] : [0.18, d.to + 0.02, 0.10]
    list.push({ part: PART.BAND + i, field, min: side > 0 ? lo : [-hi[0], lo[1], lo[2]], max: side > 0 ? hi : [-lo[0], hi[1], hi[2]], cell: 0.0085, mirror: false })
  })
  return list
}

export interface Made { pos: number[], nor: number[], part: number[], index: number[] }

// Naive surface nets, then two Newton steps to put each point on the surface.
function mesh(p: Piece, out: Made) {
  const n = [0, 1, 2].map(i => Math.ceil((p.max[i] - p.min[i]) / p.cell) + 1), at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k)
  const v = new Float32Array(n[0] * n[1] * n[2]), id = new Int32Array(v.length).fill(-1), f = p.field, c = p.cell
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f(p.min[0] + i * c, p.min[1] + j * c, p.min[2] + k * c)
  const first = out.pos.length / 3
  const grad = (x: number, y: number, z: number): P => {
    const e = 0.0025, g: P = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]
    const l = Math.hypot(...g) || 1
    return [g[0] / l, g[1] / l, g[2] / l]
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let cnt = 0, sx = 0, sy = 0, sz = 0
    for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) {
      const o = [0, 0, 0]; o[(a + 1) % 3] = b & 1; o[(a + 2) % 3] = b >> 1
      const q = [...o]; q[a] = 1
      const va = v[at(i + o[0], j + o[1], k + o[2])], vb = v[at(i + q[0], j + q[1], k + q[2])]
      if (va < 0 === vb < 0) continue
      const t = va / (va - vb); cnt++
      sx += o[0] + (q[0] - o[0]) * t; sy += o[1] + (q[1] - o[1]) * t; sz += o[2] + (q[2] - o[2]) * t
    }
    if (!cnt) continue
    let x = p.min[0] + (i + sx / cnt) * c, y = p.min[1] + (j + sy / cnt) * c, z = p.min[2] + (k + sz / cnt) * c
    for (let r = 0; r < 2; r++) { const g = grad(x, y, z), d = clamp(f(x, y, z), -c / 3, c / 3); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d }
    id[at(i, j, k)] = out.pos.length / 3
    out.pos.push(x, y, z); out.nor.push(...grad(x, y, z)); out.part.push(p.part)
  }
  const s = [1, n[0], n[0] * n[1]], from = out.index.length
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) for (let a = 0; a < 3; a++) {
    const o = at(i, j, k), inside = v[o] < 0
    if (inside === v[o + s[a]] < 0) continue
    const u = s[(a + 1) % 3], w = s[(a + 2) % 3], A = id[o], B = id[o - u], C = id[o - u - w], D = id[o - w]
    if (inside) out.index.push(A, B, C, A, C, D); else out.index.push(A, C, B, A, D, C)
  }
  if (!p.mirror) return
  const count = out.pos.length / 3 - first, tris = out.index.length
  for (let i = first; i < first + count; i++) {
    out.pos.push(-out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]); out.nor.push(-out.nor[i * 3], out.nor[i * 3 + 1], out.nor[i * 3 + 2]); out.part.push(p.part)
  }
  for (let i = from; i < tris; i += 3) out.index.push(out.index[i] + count, out.index[i + 2] + count, out.index[i + 1] + count)
}

const cache = new Map<string, Made>()
export function shape(of: Shape): Made {
  const key = JSON.stringify(of), old = cache.get(key)
  if (old) return old
  const out: Made = { pos: [], nor: [], part: [], index: [] }
  for (const p of pieces(of)) mesh(p, out)
  cache.set(key, out)
  return out
}

// Takes a mesh made elsewhere, so the next body of this shape is ready at once.
export function stock(of: Shape, made: Made) { cache.set(JSON.stringify(of), made) }
