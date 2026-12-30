// The rackets. The hand is at the origin, +Y runs to the head and Z is the
// normal of the strings. Shapes are built in millimetres, the paint is drawn on
// a canvas: the top half wraps the frame, the bottom half the shaft.
import * as THREE from "three"
import { RACKETS, type RacketId } from "./roster"

export const SWEET = 0.455
const { PI, sin, cos, abs, sign, max, min } = Math
const TAU = PI * 2, CENTRE = SWEET * 1000, TOTAL = 675
// The handle, for the hand that holds it: its end below the origin, and its radius
// at a height. A round 27 mm grip, then the cone that narrows to the shaft.
export const BUTT = -0.105
const GRIP = 13.4, CONE = 74
export const handleRadius = (y: number) => (GRIP - 8 * max(0, min(1, (y * 1000 - CONE) / 30))) / 1000
const TW = 4096, TH = 512, BED = 1024

type Ctx = CanvasRenderingContext2D
interface Finish {
  width: number, height: number   // outside of the head
  face: number, deep: number      // the frame seen from the front, and from the side
  edge: number                    // 2 is round, higher is boxier
  shaft: number                   // diameter
  base: string, neck: string, cone: string, grip: number, string: string, ink: string
  gloss: number, metal: number
  paint(p: Paint): void
  mark(c: Ctx): void              // stencil on the strings, in a box from -1 to 1
}

// Draws on both faces at once. Angles are degrees from the crown, clockwise;
// `v` runs from the inner edge (-1) over the face to the outer edge (1).
class Paint {
  constructor(readonly c: Ctx) {}
  private each(draw: (y: (v: number) => number) => void) {
    draw(v => TH / 2 * (0.25 - v * 0.23)); draw(v => TH / 2 * (0.75 + v * 0.23))
  }
  // A long blade of paint that comes to a point at both ends.
  blade(from: number, to: number, color: string, v0: number, v1: number, w: number, belly = 0.35) {
    this.each(y => {
      for (const turn of [-360, 0, 360]) {
        const x = (d: number) => (d + turn) / 360 * TW, a = x(from), b = x(to), m = a + (b - a) * belly, vm = v0 + (v1 - v0) * belly
        this.c.fillStyle = color; this.c.beginPath(); this.c.moveTo(a, y(v0))
        this.c.quadraticCurveTo(a + (m - a) * 0.7, y(vm - w), m, y(vm - w)); this.c.lineTo(b, y(v1)); this.c.lineTo(m, y(vm + w)); this.c.quadraticCurveTo(a + (m - a) * 0.6, y(vm + w), a, y(v0)); this.c.fill()
      }
    })
  }
  // Paint over the whole section, cut off at a slant.
  wrap(from: number, to: number, color: string, slant = 5) {
    this.each(y => {
      for (const turn of [-360, 0, 360]) {
        const x = (d: number) => (d + turn) / 360 * TW
        this.c.fillStyle = color; this.c.beginPath()
        this.c.moveTo(x(from), y(-1.1)); this.c.lineTo(x(from - slant), y(1.1)); this.c.lineTo(x(to + slant), y(1.1)); this.c.lineTo(x(to), y(-1.1)); this.c.fill()
      }
    })
  }
  // A set of thin parallel slashes that lean along the frame.
  slashes(from: number, to: number, n: number, colors: string[], w = 0.1, lean = 11) {
    for (let i = 0; i < n; i++) { const a = from + (to - from) * i / n; this.blade(a, a + lean, colors[i % colors.length], -0.95, 0.95, w * (1 + 0.5 * sin(i * 2.4)), 0.45) }
  }
  text(at: number, s: string, color: string, size = 40) {
    this.c.fillStyle = color; this.c.font = `italic 800 ${size}px "Archivo Variable", Arial, sans-serif`; this.c.textAlign = "center"; this.c.textBaseline = "middle"
    for (const y of [0.25, 0.75]) this.c.fillText(s, at / 360 * TW, TH / 2 * y)
  }
  // On the shaft `t` runs from the cone (0) to the throat (1).
  band(from: number, to: number, color: string) { this.c.fillStyle = color; this.c.fillRect(from * TW, TH / 2, (to - from) * TW, TH / 2) }
  sliver(from: number, to: number, color: string, around: number, w: number) {
    for (const o of [0, 0.5]) for (const turn of [-1, 0, 1]) {
      const y = (a: number) => TH / 2 * (1 + around + o + turn + a), a = from * TW, b = to * TW
      this.c.fillStyle = color; this.c.save(); this.c.beginPath(); this.c.rect(0, TH / 2, TW, TH / 2); this.c.clip()
      this.c.beginPath(); this.c.moveTo(a, y(-w)); this.c.lineTo(a + (b - a) * 0.3, y(w)); this.c.lineTo(b, y(w * 0.6)); this.c.lineTo(a + (b - a) * 0.4, y(-w)); this.c.fill(); this.c.restore()
    }
  }
}

const poly = (c: Ctx, ...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill() }

const FINISH: Record<RacketId, Finish> = {
  // Dark aubergine, a storm of red and white cuts on one shoulder, one cold blade opposite.
  astrax: { width: 181, height: 233, face: 6.6, deep: 10.6, edge: 2.7, shaft: 6.9, base: "#17131f", neck: "#17131f", cone: "#17131f", grip: 0x17171a, string: "#eef0f4", ink: "#e8323c", gloss: 0.2, metal: 0.35,
    paint: p => { p.blade(222, 332, "#7c1230", -0.5, 0.5, 0.7); p.slashes(228, 318, 11, ["#f3f1f4", "#d81f3d", "#f3f1f4", "#8d1838"], 0.13, 15); p.blade(152, 92, "#27c4d6", -0.75, 0.6, 0.42, 0.3); p.blade(150, 104, "#d8fbff", -0.9, 0.1, 0.07); p.blade(30, 62, "#5a2342", 0.7, -0.4, 0.12)
      p.sliver(0.62, 0.99, "#f3f1f4", 0.1, 0.05); p.sliver(0.55, 0.93, "#d81f3d", 0.22, 0.05); p.sliver(0.04, 0.2, "#27c4d6", 0.1, 0.05) },
    mark: c => { poly(c, -0.1, -0.95, 0.42, 0.95, 0.08, 0.95, -0.25, -0.3, -0.62, 0.95, -0.95, 0.95, -0.4, -0.95); poly(c, 0.3, -0.95, 0.95, 0.95, 0.66, 0.95, 0.08, -0.95) } },
  // Graphite with electric edges.
  voltrix: { width: 177, height: 230, face: 7.4, deep: 11.4, edge: 3.6, shaft: 6.6, base: "#1a1d23", neck: "#1a1d23", cone: "#1a1d23", grip: 0x1b1d21, string: "#eef0f4", ink: "#19a7e6", gloss: 0.32, metal: 0.5,
    paint: p => { for (const s of [1, -1]) { p.blade(s * 8, s * 70, "#0f6fc4", 0.95, -0.2, 0.3, 0.5); p.blade(s * 14, s * 62, "#4fe0f2", 1, 0.3, 0.09, 0.5); p.blade(s * 172, s * 108, "#0f6fc4", -0.9, 0.7, 0.36, 0.35); p.blade(s * 168, s * 120, "#4fe0f2", -0.95, 0.2, 0.1, 0.35); p.blade(s * 78, s * 100, "#59616e", 0.5, 0.5, 0.05) }
      p.sliver(0.72, 1, "#19a7e6", 0.12, 0.06); p.sliver(0.03, 0.22, "#19a7e6", 0.12, 0.04); p.sliver(0.06, 0.18, "#4fe0f2", 0.2, 0.02) },
    mark: c => poly(c, -0.7, -0.95, 0.8, -0.95, 0, -0.1, 0.75, -0.1, -0.55, 0.95, -0.05, 0.18, -0.75, 0.18, 0.1, -0.62, -0.7, -0.62) },
  // White pearl, red blades and a black crown, strung in red.
  ninety: { width: 186, height: 236, face: 7, deep: 10.2, edge: 2.3, shaft: 7.2, base: "#eceae6", neck: "#1a1a1d", cone: "#e9e7e3", grip: 0xf1efe9, string: "#e2605c", ink: "#8e0f14", gloss: 0.22, metal: 0.12,
    paint: p => { p.blade(-32, 76, "#17171b", -0.6, 0.9, 0.8, 0.4); p.blade(-70, 22, "#cf1a22", 0.8, -0.5, 0.62, 0.55); p.blade(-60, 10, "#e9b765", 1, 0.2, 0.06, 0.5); for (const s of [1, -1]) { p.blade(s * 176, s * 104, "#cf1a22", -0.8, 0.8, 0.5, 0.3); p.blade(s * 166, s * 118, "#17171b", -1, 0.1, 0.13, 0.3) } p.text(262, "N-NINETY", "#cf1a22", 34)
      p.band(0.84, 1, "#eceae6"); p.sliver(0.7, 0.95, "#cf1a22", 0.1, 0.1); p.sliver(0.02, 0.2, "#cf1a22", 0.1, 0.07) },
    mark: c => { c.lineWidth = 0.3; for (const y of [-0.5, 0.5]) { c.beginPath(); c.ellipse(0, y, 0.52, 0.32, 0, 0, TAU); c.stroke() } } },
  // Black dragon: violet fire at the throat, white claw marks.
  ryuka: { width: 183, height: 233, face: 7.2, deep: 11, edge: 3, shaft: 6.8, base: "#121116", neck: "#121116", cone: "#121116", grip: 0x151517, string: "#eef0f4", ink: "#26262c", gloss: 0.26, metal: 0.45,
    paint: p => { for (const s of [1, -1]) { p.blade(s * 180, s * 100, "#6a22c9", -0.5, 0.5, 0.85, 0.25); p.blade(s * 178, s * 122, "#d23cc4", -0.8, 0.4, 0.3, 0.3); for (let i = 0; i < 4; i++) p.blade(s * (176 - i * 9), s * (160 - i * 11), "#f4f1fa", i % 2 ? 0.8 : -0.8, i % 2 ? -0.6 : 0.7, 0.1, 0.4); p.blade(s * 20, s * 66, "#5a1fae", 0.9, -0.3, 0.26, 0.4); p.blade(s * 72, s * 94, "#8a8794", 0.6, 0.2, 0.05) }
      p.sliver(0.66, 1, "#6a22c9", 0.1, 0.1); p.sliver(0.78, 1, "#f4f1fa", 0.2, 0.03); p.sliver(0.03, 0.2, "#6a22c9", 0.1, 0.05) },
    mark: c => { for (const x of [-0.62, 0, 0.62]) poly(c, x - 0.12, -0.9 + abs(x) * 0.4, x + 0.24, -0.5 + abs(x) * 0.4, x + 0.02, 0.95 - abs(x) * 0.5, x - 0.16, 0.2) } },
  // Black hoop between a yellow crown and a yellow throat.
  nanoflash: { width: 182, height: 235, face: 6.2, deep: 9.4, edge: 2.2, shaft: 6.7, base: "#16171b", neck: "#f6da12", cone: "#f6da12", grip: 0xf4dd1c, string: "#eef0f4", ink: "#e8323c", gloss: 0.18, metal: 0.15,
    paint: p => { p.wrap(-25, 25, "#f6da12", 6); p.wrap(161, 199, "#f6da12", 5); for (const s of [1, -1]) { p.wrap(s > 0 ? 28 : -31, s > 0 ? 31 : -28, "#f6da12", 0); p.blade(s * 26, s * 62, "#f6da12", 0.7, 0.9, 0.08, 0.2); p.blade(s * 60, s * 128, "#5c626e", 0.2, 0.2, 0.05, 0.5); p.blade(s * 14, s * 24, "#16171b", -0.8, 0.8, 0.12) } p.text(90, "NANOFLASH", "#aab0bb", 30)
      p.sliver(0.5, 0.95, "#16171b", 0.12, 0.05); p.sliver(0.03, 0.3, "#16171b", 0.12, 0.06); p.sliver(0.3, 0.5, "#16171b", 0.2, 0.02) },
    mark: c => poly(c, 0.35, -0.95, -0.65, 0.12, -0.05, 0.12, -0.35, 0.95, 0.65, -0.2, 0.05, -0.2) },
  // Gunmetal that runs into red along the sides, and again down the shaft.
  arcsabre: { width: 185, height: 235, face: 6.9, deep: 10, edge: 2.4, shaft: 7, base: "#6d717b", neck: "#6d717b", cone: "#b3182a", grip: 0x17171a, string: "#eef0f4", ink: "#f0887c", gloss: 0.24, metal: 0.5,
    paint: p => { for (const s of [1, -1]) { p.blade(s * 26, s * 158, "#c01a2c", 0.2, -0.2, 1, 0.5); p.blade(s * 40, s * 146, "#c01a2c", 0, 0, 1.2, 0.5); for (let i = 0; i < 5; i++) p.blade(s * (44 + i * 21), s * (62 + i * 21), i % 2 ? "#25272d" : "#e9eaee", 0.95, -0.5, 0.16, 0.4); p.blade(s * 14, s * 30, "#25272d", 0.8, -0.6, 0.12) }
      const g = p.c.createLinearGradient(0, 0, TW, 0); g.addColorStop(0, "#c01a2c"); g.addColorStop(0.34, "#c01a2c"); g.addColorStop(0.62, "#6d717b"); p.c.fillStyle = g; p.c.fillRect(0, TH / 2, TW, TH / 2); p.sliver(0.3, 0.6, "#25272d", 0.12, 0.05) },
    mark: c => { c.lineWidth = 0.26; for (const r of [0.35, 0.8]) { c.beginPath(); c.arc(-0.35, 0.5, r, -PI * 0.55, PI * 0.1); c.stroke() } c.beginPath(); c.arc(-0.35, 0.5, 0.14, 0, TAU); c.fill() } },
  // Clean white with fresh mint quills.
  feather: { width: 188, height: 237, face: 6.4, deep: 9.2, edge: 2.1, shaft: 6.8, base: "#f3f6f4", neck: "#f3f6f4", cone: "#2fc6a2", grip: 0xf2f5f2, string: "#eef4f1", ink: "#2fc6a2", gloss: 0.2, metal: 0.08,
    paint: p => { for (const s of [1, -1]) { p.blade(s * 4, s * 84, "#2fc6a2", 0.9, -0.4, 0.45, 0.35); p.blade(s * 16, s * 78, "#0c6b62", 1, 0, 0.08, 0.4); p.blade(s * 178, s * 112, "#2fc6a2", -0.8, 0.8, 0.42, 0.3); for (let i = 0; i < 4; i++) p.blade(s * (124 - i * 6), s * (112 - i * 6), "#0c6b62", -0.3, 0.9, 0.07, 0.5) } p.text(270, "FEATHER", "#0c6b62", 32)
      p.sliver(0.6, 0.98, "#2fc6a2", 0.12, 0.08); p.sliver(0.03, 0.25, "#0c6b62", 0.12, 0.03) },
    mark: c => { c.beginPath(); c.moveTo(-0.5, 0.95); c.quadraticCurveTo(-0.9, -0.5, 0.6, -0.95); c.quadraticCurveTo(0.8, 0.3, -0.3, 0.6); c.closePath(); c.fill() } },
  // Laminated wood under old varnish, bound in cream thread, with a leather grip.
  bamboo: { width: 178, height: 232, face: 9, deep: 9.6, edge: 2.6, shaft: 8.2, base: "#a8672f", neck: "#8a4f23", cone: "#5b2d16", grip: 0x7a4423, string: "#efdfb4", ink: "#a5402a", gloss: 0.3, metal: 0,
    paint: p => {
      const c = p.c
      // Layers of veneer, then fine grain along the bend.
      for (let y = 0; y < TH; y += 3) { const s = 0.5 + 0.5 * sin(y * 0.33) + 0.25 * sin(y * 1.7); c.fillStyle = `rgba(${s > 0.7 ? "236,183,112" : "74,34,12"},${0.10 + 0.16 * abs(s - 0.6)})`; c.fillRect(0, y, TW, 2) }
      for (let i = 0; i < 900; i++) { const x = (i * 977) % TW, y = (i * 353) % TH; c.fillStyle = i % 3 ? "rgba(60,26,8,.22)" : "rgba(248,205,140,.16)"; c.fillRect(x, y, 40 + (i * 37) % 160, 1.5) }
      const bind = (d: number) => { p.wrap(d - 4.6, d + 4.6, "#e8d6ab", 0); for (let i = -4; i <= 4; i++) p.wrap(d + i - 0.12, d + i + 0.12, "#9b8254", 0) }
      for (const d of [58, 302, 122, 238, 166, 194]) bind(d)
      for (const s of [1, -1]) { p.blade(s * 6, s * 50, "#7a1f16", 0, 0, 0.34, 0.5); p.blade(s * 68, s * 112, "#7a1f16", 0, 0, 0.2, 0.5) }
      p.band(0.9, 0.98, "#e8d6ab"); p.band(0.02, 0.1, "#e8d6ab"); p.band(0.12, 0.13, "#7a1f16"); p.band(0.87, 0.88, "#7a1f16")
    },
    mark: () => {} },
}

class Mesh3 {
  p: number[] = []; c: number[] = []; uv: number[] = []; grow: number[] = []; index: number[] = []
  // One ring of points; it joins the ring before it unless `start` is set.
  ring(points: { p: number[], uv: number[], g?: number[] }[], start: boolean, color?: THREE.Color) {
    const n = points.length, first = this.p.length / 3
    for (const q of points) { this.p.push(q.p[0] / 1000, q.p[1] / 1000, q.p[2] / 1000); this.uv.push(...q.uv); this.grow.push(...(q.g ?? [0, 0, 0])); if (color) this.c.push(color.r, color.g, color.b) }
    if (!start) for (let i = 0; i < n - 1; i++) { const a = first - n + i, b = first + i; this.index.push(a, a + 1, b, a + 1, b + 1, b) }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("grow", new THREE.Float32BufferAttribute(this.grow, 3))
    if (this.c.length) g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.index); g.computeVertexNormals()
    return g
  }
}

const canvas = (w: number, h: number, draw: (c: Ctx) => void): THREE.CanvasTexture | null => {
  if (typeof document === "undefined") return null // The motion checks run without a page.
  const el = document.createElement("canvas"); el.width = w; el.height = h
  draw(el.getContext("2d", { willReadFrequently: w === BED })!)
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
// From the far end of the court a frame is thinner than a pixel. It swells a
// little with distance, so it stays a line instead of breaking into dots.
const swell = <M extends THREE.Material>(m: M): M => {
  m.onBeforeCompile = s => { s.vertexShader = "attribute vec3 grow;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat away = -(modelViewMatrix * vec4(position, 1.)).z / projectionMatrix[1][1];\ntransformed += grow * .0032 * smoothstep(1.2, 4.8, away);") }
  return m
}
const signed = (x: number, e: number) => sign(x) * abs(x) ** e

function build(id: RacketId, f: Finish): THREE.Group {
  const group = new THREE.Group(), wood = id === "bamboo"
  const hw = (f.width - f.face) / 2, hh = (f.height - f.face) / 2, crown = CENTRE + f.height / 2, throat = CENTRE - f.height / 2, butt = crown - TOTAL
  // Fuller at the top, slightly square at the shoulders, drawn in at the throat.
  const at = (a: number): [number, number] => { const e = 2 / (wood ? 2 : 2.16), s = sin(a), c = cos(a); return [hw * signed(s, e) * (1 + 0.05 * c - 0.02 * c * c), CENTRE + hh * signed(c, e)] }
  const out = (a: number): [number, number] => { const p = at(a - 0.004), q = at(a + 0.004), l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] }

  // ---- Frame ----
  const painted = new Mesh3(), AROUND = 14, ALONG = 144
  for (let i = 0; i <= ALONG; i++) {
    const a = i / ALONG * TAU, [x, y] = at(a), [nx, ny] = out(a), side = sin(a) ** 2
    painted.ring(Array.from({ length: AROUND + 1 }, (_, j) => {
      // Starts on the outside, passes over the front face, then inside and the back.
      const t = j / AROUND * TAU, e = 2 / f.edge
      let r = signed(cos(t), e) * f.face / 2 * (1 + 0.08 * side)
      const z = signed(sin(t), e) * f.deep / 2 * (1 - 0.06 * side)
      if (!wood && (j === 0 || j === AROUND)) r -= 1.1 // the channel the strings lie in
      return { p: [x + nx * r, y + ny * r, z], uv: [i / ALONG, 1 - 0.5 * j / AROUND], g: [nx * cos(t), ny * cos(t), sin(t)] }
    }), i === 0)
  }

  // ---- Throat, shaft and cone: ovals along the axis ----
  const low = CONE, r0 = f.shaft / 2, span = throat + 3 - low
  const ovals: [number, number, number][] = [[low - 4, 13.2, 13.2], [low, 13.4, 13.4], [low + 3, 12.9, 12.9], [low + 12, 10.2, 10.2], [low + 26, 6.9, 6.9], [low + 38, 5.1, 5.1], [low + 42, 4.9, 4.9], [low + 42.5, r0 + 0.1, r0 + 0.1],
    ...Array.from({ length: 6 }, (_, i): [number, number, number] => [low + 46 + (throat - 30 - low - 46) * i / 5, r0, r0]), ...Array.from({ length: 10 }, (_, i): [number, number, number] => { const u = i / 9, k = u * u * u; return [throat - 26 + 29 * u, r0 + 13.5 * k + 0.8 * u, r0 + (f.deep / 2 - 1.2 - r0) * u] })]
  ovals.forEach(([y, rx, rz], i) => painted.ring(Array.from({ length: 17 }, (_, j) => {
    const t = j / 16 * TAU, thin = y > low + 40 ? 1 : 0
    return { p: [rx * sin(t), y, rz * cos(t)], uv: [Math.min(1, max(0, (y - low) / span)), 0.5 - 0.5 * j / 16], g: [sin(t) * thin, 0, cos(t) * thin] }
  }), i === 0))

  // ---- Grip, cap and grommets ----
  const soft = new Mesh3(), leather = new THREE.Color(f.grip), seam = leather.clone().multiplyScalar(0.55), black = new THREE.Color(wood ? 0x4a2413 : 0x101114)
  const from = butt + 7, to = low - 3, TURNS = wood ? 9 : 7.5, ROWS = 88
  for (let i = 0; i <= ROWS; i++) {
    const y = from + (to - from) * i / ROWS
    soft.ring(Array.from({ length: 17 }, (_, j) => {
      const t = j / 16 * TAU, turn = ((y - from) / (to - from) * TURNS + j / 16) % 1
      // The tape overlaps itself: each turn rises, then drops at the seam.
      const lap = 0.55 * min(1, turn * 9) - 0.75 * max(0, 1 - turn * 11), flare = 2.1 * max(0, 1 - (y - from) / 26) ** 2, facet = 0.35 * cos(8 * t)
      const r = GRIP + flare + lap + facet - 0.6 * (i / ROWS)
      return { p: [r * sin(t) * 0.96, y, r * cos(t) * 1.03], uv: [0, 0] }
    }), i === 0, leather)
    for (let j = 0; j <= 16; j++) { const turn = (i / ROWS * TURNS + j / 16) % 1; if (turn < 0.09) { const n = soft.c.length - (17 - j) * 3; soft.c[n] = seam.r; soft.c[n + 1] = seam.g; soft.c[n + 2] = seam.b } }
  }
  const lathe = (rows: number[][], color: THREE.Color) => rows.forEach(([y, r], i) => soft.ring(Array.from({ length: 17 }, (_, j) => ({ p: [r * sin(j / 16 * TAU), y, r * cos(j / 16 * TAU)], uv: [0, 0] })), i === 0, color))
  lathe([[butt, 0], [butt, 13], [butt + 1.2, 15.4], [butt + 7, 16], [butt + 8.5, 15.2]], black)
  lathe([[low - 9, 13.4], [low - 8.5, 13.9], [low - 1, 13.9], [low - 0.5, 13.2]], black)
  const gap = wood ? 9.4 : 7.7, spots: [number, number, boolean][] = []
  for (let k = -11; k <= 11; k++) { const x = (k + 0.5) * gap, y = k * gap * 1.12; if (abs(x) < hw - 14) spots.push([x, 0, true]); if (abs(y) < hh - 12) spots.push([y, 0, false]) }
  if (!wood) for (const [v, , main] of spots) for (const s of [1, -1]) {
    // Walk the curve to where this string meets the frame.
    let lo = 0, hi = PI / 2
    const a = (t: number) => main ? (s > 0 ? t : PI - t) * sign(v || 1) : s * (PI / 2 - t * sign(v || 1))
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2, [px, py] = at(a(mid)); if (abs(main ? px : py - CENTRE) < abs(v)) lo = mid; else hi = mid }
    const [x, y] = at(a(lo)), [nx, ny] = out(a(lo))
    for (const [d, r] of [[-f.face / 2 + 0.5, 1.5], [-f.face / 2 - 1.5, 1.15], [-f.face / 2 - 1.6, 0.4]]) soft.ring(Array.from({ length: 6 }, (_, j) => { const t = j / 5 * TAU, u = r * cos(t); return { p: [x + nx * d - ny * u, y + ny * d + nx * u, r * sin(t)], uv: [0, 0] } }), d === -f.face / 2 + 0.5, black)
  }

  // ---- Strings: 22 mains and 21 crosses, woven, with the stencil on them ----
  const wide = f.width, tall = f.height, bed = new THREE.Shape(Array.from({ length: 72 }, (_, i) => { const a = i / 72 * TAU, [x, y] = at(a), [nx, ny] = out(a); return new THREE.Vector2((x - nx * (f.face / 2 - 1.5)) / 1000, (y - ny * (f.face / 2 - 1.5)) / 1000) }))
  const plane = new THREE.ShapeGeometry(bed), uv = plane.getAttribute("uv")
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1000 / wide + 0.5, (uv.getY(i) * 1000 - CENTRE) / tall + 0.5)
  const weave = canvas(BED, BED, c => {
    const px = BED / wide, py = BED / tall, w = 1.0
    const line = (main: boolean, k: number, cut?: number) => {
      const v = main ? (k + 0.5) * gap : k * gap * 1.12, at0 = BED / 2 + v * (main ? px : py), t = w * (main ? px : py)
      const g = main ? c.createLinearGradient(at0 - t / 2, 0, at0 + t / 2, 0) : c.createLinearGradient(0, at0 - t / 2, 0, at0 + t / 2)
      g.addColorStop(0, "#8b8f98"); g.addColorStop(0.45, "#ffffff"); g.addColorStop(1, "#777b85"); c.fillStyle = g
      if (cut === undefined) { if (main) c.fillRect(at0 - t / 2, 0, t, BED); else c.fillRect(0, at0 - t / 2, BED, t) }
      else { const m = BED / 2 + cut * (main ? py : px), l = gap * 0.36 * (main ? py : px); if (main) c.fillRect(at0 - t / 2, m - l, t, 2 * l); else c.fillRect(m - l, at0 - t / 2, 2 * l, t) }
    }
    for (let k = -12; k <= 12; k++) { line(true, k); line(false, k) }
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) if ((i + j) % 2 === 0) line(true, i, j * gap * 1.12)
    c.globalCompositeOperation = "source-atop"
    c.globalAlpha = 1; c.globalCompositeOperation = "multiply"; c.fillStyle = f.string; const keep = c.getImageData(0, 0, BED, BED); c.fillRect(0, 0, BED, BED)
    c.save(); c.translate(BED / 2, BED / 2); c.scale(BED * 0.27, BED * 0.25); c.fillStyle = c.strokeStyle = f.ink; f.mark(c); c.restore()
    // Multiply fills the gaps as well: put the gaps back.
    const now = c.getImageData(0, 0, BED, BED); for (let i = 3; i < keep.data.length; i += 4) now.data[i] = keep.data[i]
    c.globalCompositeOperation = "source-over"; c.putImageData(now, 0, 0)
  })

  const art = canvas(TW, TH, c => {
    c.fillStyle = f.base; c.fillRect(0, 0, TW, TH / 2); c.fillStyle = f.neck; c.fillRect(0, TH / 2, TW, TH / 2)
    c.save(); f.paint(new Paint(c)); c.restore()
    const cone = 40 / span
    if (!wood) {
      // The cone has its own colour, a parting line, and the name runs up the shaft.
      c.fillStyle = f.cone; c.fillRect(0, TH / 2, TW * cone, TH / 2)
      const dark = new THREE.Color(f.neck).getHSL({ h: 0, s: 0, l: 0 }).l < 0.35
      c.fillStyle = dark ? "#f2f2f4" : "#17171b"; c.font = '800 italic 62px "Archivo Variable", Arial, sans-serif'; c.textBaseline = "middle"; c.textAlign = "left"
      for (const v of [0.625, 0.875]) c.fillText(RACKETS[id].name, TW * 0.3, TH * (v - 0.0))
      c.font = '600 26px "Archivo Variable", Arial, sans-serif'
      for (const v of [0.75, 1]) c.fillText(`${RACKETS[id].grams} g   balance ${RACKETS[id].balance} mm`, TW * 0.56, TH * v - 8)
    }
  })
  const lacquer = swell(new THREE.MeshPhysicalMaterial({ map: art, color: art ? 0xffffff : f.base, roughness: f.gloss + 0.16, metalness: f.metal * 0.6, clearcoat: 1, clearcoatRoughness: 0.12 }))
  const tape = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })
  const gut = new THREE.MeshStandardMaterial({ map: weave, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.45, emissive: 0xffffff, emissiveMap: weave, emissiveIntensity: 0.18 })
  gut.forceSinglePass = true
  const add = (name: string, g: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => { const o = new THREE.Mesh(g, mat); o.name = name; o.castShadow = shadow; group.add(o) }
  add("hoop", painted.geometry(), lacquer, true); add("grip", soft.geometry(), tape, true); add("strings", plane, gut, false)
  return group
}

const cache = new Map<string, THREE.Group>()
export function makeRacket(id: RacketId): THREE.Group
export function makeRacket(frameColor: number, gripColor?: number): THREE.Group
export function makeRacket(id: RacketId | number, grip = 0xf2f2ee): THREE.Group {
  const key = typeof id === "number" ? id + "/" + grip : id
  let model = cache.get(key)
  if (!model) {
    const css = typeof id === "number" ? "#" + new THREE.Color(id).getHexString() : ""
    cache.set(key, model = typeof id === "number" ? build("voltrix", { ...FINISH.voltrix, base: css, neck: css, cone: css, grip }) : build(id, FINISH[id]))
  }
  return model.clone()
}
