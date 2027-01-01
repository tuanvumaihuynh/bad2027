// The hall: one lit court, and around it everything sinks into the dark. The light falls off in the
// painted textures and the officials are merged, so the whole hall costs a few dozen draw calls.
import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import type { Athlete } from "./athlete"

const LINE = 0.04, W = 6.1, L = 13.4
const SIDE = 6.6, BACK = -10.2, NEXT = 13.4   // the boards beside and behind the court, and the middle of the next court
const FONT = "'Archivo Variable', sans-serif"

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement("canvas"); el.width = w; el.height = h
  draw(el.getContext("2d")!)
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

type C2 = CanvasRenderingContext2D
type P3 = [number, number, number]

// Every line of a court, as x, z, width and length.
const LINES: [number, number, number, number][] = [1, -1].flatMap(s => [
  [s * (W / 2 - LINE / 2), 0, LINE, L], [s * (2.59 - LINE / 2), 0, LINE, L],
  [0, s * (L / 2 - LINE / 2), W, LINE], [0, s * (L / 2 - 0.76 - LINE / 2), W, LINE], [0, s * (1.98 + LINE / 2), W, LINE],
  [0, s * (1.98 + (L / 2 - 1.98) / 2), LINE, L / 2 - 1.98],
] as [number, number, number, number][])

// Darkens a picture away from its middle: the stops are parts of `r`, `tall` stretches it along the court.
function falloff(c: C2, x: number, y: number, r: number, tall: number, stops: [number, number][]) {
  c.save(); c.translate(x, y); c.scale(1, tall)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  for (const [at, dark] of stops) g.addColorStop(at, `rgba(0,0,0,${dark})`)
  c.fillStyle = g; c.fillRect(-4096, -4096, 8192, 8192); c.restore()
}
// Fine noise, which also keeps the dark gradients from showing steps.
function speckle(c: C2, w: number, h: number, n: number, a: number) {
  for (let i = 0; i < n; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${a})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2) }
}

// The boards: invented sponsors, each with its own colours and a plain mark.
const SPONSORS: [string, string, string, (c: C2) => void][] = [
  ["BAD2027", "#0e2f7a", "#ffffff", c => { for (let i = 0; i < 3; i++) { c.moveTo(-26 + i * 20, 26); c.lineTo(-12 + i * 20, -26); c.lineTo(-1 + i * 20, -26); c.lineTo(-15 + i * 20, 26) } }],
  ["NIVARO", "#0a6e63", "#e9fff7", c => { c.arc(0, 0, 28, 0, 7); c.moveTo(12, 0); c.arc(0, 0, 12, 0, 7, true) }],
  ["FEATHER CUP", "#b3172b", "#ffffff", c => { c.moveTo(-8, 28); c.lineTo(8, 28); c.lineTo(26, -26); c.lineTo(0, -14); c.lineTo(-26, -26) }],
  ["LUMBRA", "#1d1a14", "#f0b51d", c => { c.moveTo(0, -30); c.lineTo(28, 24); c.lineTo(-28, 24) }],
  ["TOKAVO", "#4b2a9a", "#ffffff", c => { c.rect(-26, -26, 23, 23); c.rect(3, 3, 23, 23); c.rect(3, -26, 23, 23) }],
  ["QUOZA", "#0c1220", "#5ff0b4", c => { for (let i = 0; i < 3; i++) c.rect(-28, -24 + i * 19, 56 - i * 14, 11) }],
  ["PINDLE", "#a83a12", "#fff0e2", c => { c.moveTo(-28, 0); c.lineTo(0, -28); c.lineTo(28, 0); c.lineTo(0, 28) }],
  ["WORLD TOUR", "#1457c4", "#ffffff", c => { c.ellipse(0, 0, 30, 30, 0, 0, 7); c.moveTo(12, 0); c.ellipse(0, 0, 12, 30, 0, 0, 7, true) }],
]
const CARPET = "#4f0d1b"
const PANEL = 2.2, TALL = 0.72

export interface Arena { group: THREE.Group, umpire: THREE.Group, judge: THREE.Group, net: THREE.Group, update(dt: number): void, shakeNet(x: number, power: number): void, tread(who: Athlete[]): void, aim(z: number): void }

// The dark under a shoe that the shadow of the lamps leaves out: a soft spot under the heel and one under the
// ball of each foot, so a raised heel lets go of the floor first. All of them are one draw call.
const FEET = 2 * 2 * 2, CLEAR = 0.16   // this far off the floor, in metres, nothing is left of a spot
function treads(scene: THREE.Object3D): Arena["tread"] {
  const g = new THREE.InstancedBufferGeometry(), spot = new THREE.InstancedBufferAttribute(new Float32Array(FEET * 4), 4), p = new THREE.Vector3()
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("spot", spot)
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: "attribute vec4 spot; varying vec3 v; void main(){ v = vec3(position.xz, spot.w); gl_Position = projectionMatrix * viewMatrix * vec4(position.x * spot.z + spot.x, .007, position.z * spot.z + spot.y, 1.); }",
    fragmentShader: "varying vec3 v; void main(){ float d = max(0., 1. - dot(v.xy, v.xy)); gl_FragColor = vec4(0., 0., 0., v.z * d * d); }",
  }))
  m.frustumCulled = false; m.renderOrder = 1; scene.add(m)
  return who => {
    let n = 0
    for (const a of who) for (const S of ["L", "R"]) for (const part of ["foot", "toe"]) {
      const j = a.g(part + S), lift = j.p.y - j.restPos.y
      a.root.localToWorld(p.copy(j.p))
      const near = 1 - THREE.MathUtils.clamp((a.root.position.y + lift * a.root.scale.y) / CLEAR, 0, 1)
      spot.setXYZW(n++, p.x, p.z, 0.15 - 0.03 * near, 0.7 * near * near)
    }
    g.instanceCount = n; spot.needsUpdate = true
  }
}

/** `shadows` is the size of the map that holds them, in pixels. */
export function buildArena(scene: THREE.Scene, shadows: number): Arena {
  const group = new THREE.Group()
  scene.add(group)
  scene.background = new THREE.Color(0x000001)
  scene.fog = new THREE.Fog(0x000001, 24, 52)
  const flat = (w: number, l: number, m: THREE.Material, x: number, y: number, z: number) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, l), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = true; group.add(p); return p }

  // The floor: carpet up to the boards, then the next courts, out of the light.
  const SPAN = 48, F = 2048, px = F / SPAN
  const ground = canvas(F, F, c => {
    c.fillStyle = "#0b0e15"; c.fillRect(0, 0, F, F)
    c.save(); c.translate(F / 2, F / 2); c.scale(px, px)
    for (const s of [1, -1]) {
      c.fillStyle = "#0b2f27"; c.fillRect(s * NEXT - 4.25, -8.2, 8.5, 16.4)
      c.fillStyle = "#4d6a64"; for (const [x, z, w, l] of LINES) c.fillRect(s * NEXT + x - w / 2, z - l / 2, w, l)
    }
    c.fillStyle = CARPET; c.fillRect(-SIDE, BACK, 2 * SIDE, 34)
    c.restore()
    speckle(c, F, F, 90000, 0.012)
    falloff(c, F / 2, F / 2, px * 20, 1.25, [[0, 0], [0.24, 0], [0.42, 0.42], [1, 0.88]])
    // The boards shine on the carpet at their feet.
    c.globalCompositeOperation = "lighter"
    for (const s of [1, -1]) { const x = F / 2 + s * SIDE * px, g = c.createLinearGradient(x, 0, x - s * 1.5 * px, 0); g.addColorStop(0, "rgba(120,70,90,.16)"); g.addColorStop(1, "rgba(120,70,90,0)"); c.fillStyle = g; c.fillRect(Math.min(x, x - s * 1.5 * px), F / 2 + BACK * px, 1.5 * px, 24 * px) }
  })
  flat(SPAN, SPAN, new THREE.MeshLambertMaterial({ map: ground }), 0, -0.012, 0)

  // The mat, brightest where the lamps meet.
  const grain = canvas(512, 512, c => { c.fillStyle = "#808080"; c.fillRect(0, 0, 512, 512); speckle(c, 512, 512, 26000, 0.12) })
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(8, 14); grain.colorSpace = THREE.NoColorSpace
  const MW = W + 2.4, ML = L + 3
  const green = canvas(1024, 2048, c => {
    c.fillStyle = "#054c34"; c.fillRect(0, 0, 1024, 2048)
    c.fillStyle = "#077150"; c.fillRect(512 - W / 2 / MW * 1024, 1024 - L / 2 / ML * 2048, W / MW * 1024, L / ML * 2048)
    speckle(c, 1024, 2048, 60000, 0.022)
    falloff(c, 512, 1024, 760, 1.95, [[0, 0], [0.3, 0.02], [0.65, 0.2], [1, 0.52]])
  })
  flat(MW, ML, new THREE.MeshStandardMaterial({ map: green, roughness: 0.9, envMapIntensity: 0.35, bumpMap: grain, bumpScale: 0.45 }), 0, 0, 0)
  // Printed behind both baselines, both to be read from the camera.
  const print = canvas(2048, 160, c => {
    c.fillStyle = "#fff"; c.textBaseline = "middle"; c.textAlign = "center"
    c.font = `italic 900 150px ${FONT}`; c.fillText("BAD2027", 1024, 88)
    c.font = `700 62px ${FONT}`; c.globalAlpha = 0.75; c.fillText("FEATHER CUP", 300, 88); c.fillText("WORLD TOUR", 1748, 88)
  })
  const ink = new THREE.MeshStandardMaterial({ map: print, transparent: true, roughness: 0.9, opacity: 0.85, depthWrite: false })
  for (const s of [1, -1]) flat(W, W * 160 / 2048, ink, 0, 0.003, s * 7.42)

  const quads: number[] = []
  for (const [x, z, w, l] of LINES) { const a = x - w / 2, b = x + w / 2, c = z - l / 2, d = z + l / 2; quads.push(a, 0, d, b, 0, d, b, 0, c, a, 0, d, b, 0, c, a, 0, c) }
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(quads, 3)); lg.computeVertexNormals()
  const lines = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: 0xf6f8f5, roughness: 0.7 })); lines.position.y = 0.004; lines.receiveShadow = true
  group.add(lines)

  // Net.
  const netting = new THREE.Group(); group.add(netting)
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c2027, roughness: 0.4, metalness: 0.7 })
  for (const s of [1, -1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.55, 14), steel); post.position.set(s * 3.07, 0.775, 0)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.5), steel); foot.position.set(s * 3.22, 0.035, 0)
    post.castShadow = foot.castShadow = true; netting.add(post, foot)
  }
  const mesh = canvas(64, 64, c => { c.clearRect(0, 0, 64, 64); c.strokeStyle = "rgba(235,238,240,.85)"; c.lineWidth = 7; c.strokeRect(0, 0, 64, 64) })
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping; mesh.repeat.set(6.1 / 0.045, 0.72 / 0.045)
  const sag = { t: { value: 9 }, x: { value: 0 }, p: { value: 0 } }
  const bend = (m: THREE.Material) => {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uT: sag.t, uX: sag.x, uP: sag.p })
      sh.vertexShader = "uniform float uT, uX, uP;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
        vec3 transformed = position; vec4 w = modelMatrix * vec4(position, 1.);
        float e = 1. - pow(abs(w.x) / 3.05, 2.);
        transformed.y -= .026 * e;
        transformed.z += e * uP * exp(-uT * 4.) * sin(uT * 24. - abs(w.x - uX) * 3.) * exp(-abs(w.x - uX)) ;`)
    }
    return m
  }
  const net = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.72, 40, 4), bend(new THREE.MeshStandardMaterial({ map: mesh, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })))
  net.position.y = 1.155
  const tape = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.075, 0.012, 40, 1, 1), bend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })))
  tape.position.y = 1.5125; tape.castShadow = true
  netting.add(net, tape)

  // Boards around the court: lit panels, dimmer towards the far corners so they never outshine it.
  const ads = canvas(2048, 340, c => SPONSORS.forEach(([name, back, front, mark], i) => {
    c.save(); c.translate(i % 4 * 512, (i >> 2) * 170); c.beginPath(); c.rect(0, 0, 512, 170); c.clip()
    c.fillStyle = back; c.fillRect(0, 0, 512, 170)
    c.fillStyle = front; c.textBaseline = "middle"; c.font = `800 62px ${FONT}`
    const w = Math.min(c.measureText(name).width, 360), x = 256 - (w + 84) / 2
    c.fillText(name, x + 84, 90, 360); c.translate(x + 32, 85); c.beginPath(); mark(c); c.fill()
    c.restore()
  }))
  const panels: THREE.BufferGeometry[] = [], backs: THREE.BufferGeometry[] = []
  const row = (n: number, x: number, z: number, ry: number, first: number) => {
    for (let i = 0; i < n; i++) {
      const k = (first + i * 3) % SPONSORS.length, g = new THREE.PlaneGeometry(PANEL - 0.02, TALL), uv = g.attributes.uv, p = g.attributes.position, tint: number[] = []
      for (let v = 0; v < uv.count; v++) uv.setXY(v, (k % 4 + uv.getX(v)) / 4, (1 - (k >> 2) + uv.getY(v)) / 2)
      g.rotateX(-0.12); g.translate((i - (n - 1) / 2) * PANEL, TALL / 2 + 0.05, 0.05)
      const b = new THREE.BoxGeometry(PANEL, TALL + 0.06, 0.05); b.rotateX(-0.12); b.translate((i - (n - 1) / 2) * PANEL, TALL / 2 + 0.04, 0)
      for (const q of [g, b]) { q.rotateY(ry); q.translate(x, 0, z) }
      for (let v = 0; v < p.count; v++) { const d = Math.max(0.18, 0.5 - 0.0018 * (p.getX(v) ** 2 + p.getZ(v) ** 2)); tint.push(d, d, d) }
      g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3)); panels.push(g); backs.push(b)
    }
  }
  row(6, 0, BACK, 0, 0); row(10, -SIDE, 0.8, Math.PI / 2, 1); row(10, SIDE, 0.8, -Math.PI / 2, 4)
  group.add(new THREE.Mesh(mergeGeometries(panels), new THREE.MeshBasicMaterial({ map: ads, vertexColors: true })), new THREE.Mesh(mergeGeometries(backs), new THREE.MeshLambertMaterial({ color: 0x0a0d14 })))

  // Behind the far end: the banner of the tournament between strips of light.
  const banner = canvas(2048, 164, c => {
    c.fillStyle = "#04060b"; c.fillRect(0, 0, 2048, 164)
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) { const x = 1024 + s * (430 + i * 78), g = c.createLinearGradient(x - 26, 0, x + 26, 0); g.addColorStop(0, "rgba(70,120,230,0)"); g.addColorStop(0.5, `rgba(70,120,230,${0.3 - i * 0.035})`); g.addColorStop(1, "rgba(70,120,230,0)"); c.fillStyle = g; c.fillRect(x - 26, 0, 52, 164); c.fillStyle = `rgba(190,212,255,${0.62 - i * 0.08})`; c.fillRect(x - 2, 10, 4, 144) }
    const g = c.createLinearGradient(0, 0, 0, 164); g.addColorStop(0, "#0b2560"); g.addColorStop(1, "#071538"); c.fillStyle = g; c.fillRect(1024 - 380, 0, 760, 164)
    c.fillStyle = "#c9d3ea"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `italic 900 88px ${FONT}`; c.fillText("BAD2027", 1024, 66)
    c.fillStyle = "#c9a227"; c.font = `700 32px ${FONT}`; c.fillText("FEATHER CUP", 1024, 130)
  })
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(22, 1.76), new THREE.MeshBasicMaterial({ map: banner })); wall.position.set(0, 1.5, -13.6); group.add(wall)
  // Empty seats and far lamps, for the low camera of a replay.
  const far = canvas(2048, 512, c => {
    const g = c.createLinearGradient(0, 512, 0, 0); g.addColorStop(0, "#04060b"); g.addColorStop(0.35, "#080e1a"); g.addColorStop(0.7, "#04060d"); g.addColorStop(1, "#000001"); c.fillStyle = g; c.fillRect(0, 0, 2048, 512)
    for (let r = 0; r < 9; r++) for (let x = (r % 2) * 9; x < 2048; x += 18) if (x % 340 > 30) { c.fillStyle = `rgba(52,76,140,${0.30 - r * 0.028})`; c.beginPath(); c.roundRect(x, 420 - r * 21, 14, 13, 4); c.fill() }
    for (let i = 0; i < 16; i++) { const x = 64 + i * 128, o = c.createRadialGradient(x, 120, 0, x, 120, 34); o.addColorStop(0, "rgba(200,220,255,.75)"); o.addColorStop(0.2, "rgba(150,185,255,.30)"); o.addColorStop(1, "rgba(120,160,255,0)"); c.fillStyle = o; c.fillRect(x - 34, 86, 68, 68) }
  })
  const seats = new THREE.MeshBasicMaterial({ map: far, fog: false, toneMapped: false })
  for (const [x, z, ry] of [[0, -21, 0], [-21, 0, Math.PI / 2], [21, 0, -Math.PI / 2], [0, 21, Math.PI]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(42, 10.5), seats); w.position.set(x, 5.2, z); w.rotation.y = ry; group.add(w) }

  // Officials and furniture: each is one mesh of coloured parts.
  const paint = (g: THREE.BufferGeometry, hex: number) => { const c = new THREE.Color(hex), n = g.attributes.position.count; g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); return g }
  const UP = new THREE.Vector3(0, 1, 0)
  const limb = (a: P3, b: P3, r: number, hex: number, r2 = r) => {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length(), turn = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())
    const parts = [new THREE.CylinderGeometry(r2, r, l, 12, 1, true).translate(0, l / 2, 0), new THREE.SphereGeometry(r, 12, 8), new THREE.SphereGeometry(r2, 12, 8).translate(0, l, 0)]
    return paint(mergeGeometries(parts).applyQuaternion(turn).translate(...a), hex)
  }
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
  // Sits on a seat at height y, facing +z.
  const sitting = (y: number, skin: number, hair: number) => {
    const suit = 0x16233f, parts = [
      limb([0, y + 0.13, 0], [0, y + 0.42, 0.01], 0.135, suit, 0.155), limb([-0.1, y + 0.47, 0], [0.1, y + 0.47, 0], 0.085, suit),
      limb([0, y + 0.5, 0], [0, y + 0.62, 0.02], 0.05, skin), paint(new THREE.SphereGeometry(0.1, 18, 14).scale(0.9, 1.2, 1).translate(0, y + 0.72, 0.03), skin),
      paint(new THREE.SphereGeometry(0.108, 18, 10, 0, 7, 0, 1.75).scale(0.94, 1.12, 1.06).rotateX(-0.95).translate(0, y + 0.74, 0.016), hair),
      limb([0, y + 0.725, 0.125], [0, y + 0.695, 0.138], 0.012, skin), limb([-0.028, y + 0.655, 0.119], [0.028, y + 0.655, 0.119], 0.006, 0x6b3f33),
    ]
    for (const s of [1, -1]) parts.push(
      paint(new THREE.SphereGeometry(0.012, 8, 6).translate(s * 0.034, y + 0.74, 0.119), 0x120d0b), limb([s * 0.02, y + 0.77, 0.118], [s * 0.052, y + 0.77, 0.108], 0.006, hair),
      limb([s * 0.09, y + 0.09, 0.02], [s * 0.11, y + 0.08, 0.42], 0.082, 0x0e1526, 0.062), limb([s * 0.11, y + 0.08, 0.42], [s * 0.11, y - 0.33, 0.44], 0.06, 0x0e1526, 0.045), limb([s * 0.11, y - 0.39, 0.42], [s * 0.12, y - 0.4, 0.56], 0.042, 0x06080d),
      limb([s * 0.2, y + 0.46, 0], [s * 0.23, y + 0.22, 0.06], 0.052, suit, 0.044), limb([s * 0.23, y + 0.22, 0.06], [s * 0.12, y + 0.18, 0.27], 0.04, suit, 0.034), paint(new THREE.SphereGeometry(0.042, 10, 8).translate(s * 0.115, y + 0.18, 0.31), skin))
    return parts
  }
  const FRAME = 0x1c4fae
  const stool = (y: number) => [block(0.46, 0.05, 0.44, 0, y - 0.02, 0.1, FRAME), block(0.46, 0.4, 0.04, 0, y + 0.34, -0.15, FRAME), ...[-0.19, 0.19].flatMap(x => [-0.08, 0.28].map(z => limb([x, 0, z], [x, y - 0.03, z], 0.016, 0x12161f)))]
  const furniture = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.6 })
  const stand = (x: number, z: number, ry: number, parts: THREE.BufferGeometry[]) => { const g = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(parts), furniture); m.castShadow = true; g.add(m); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g); return g }
  const basket = (x: number, z: number) => [block(0.5, 0.03, 0.36, x, 0.05, z, 0x123572), ...[-1, 1].flatMap(s => [block(0.5, 0.3, 0.025, x, 0.18, z + s * 0.18, FRAME), block(0.025, 0.3, 0.36, x + s * 0.25, 0.18, z, FRAME)]), block(0.3, 0.1, 0.24, x, 0.27, z, 0xb9c0cc)]
  const H = 1.45, high = [block(0.52, 0.05, 0.5, 0, H - 0.02, 0.1, FRAME), block(0.52, 0.46, 0.04, 0, H + 0.36, -0.16, FRAME), block(0.44, 0.03, 0.2, 0, H - 0.46, 0.52, FRAME), block(0.62, 0.42, 0.03, 0, 0.62, 0.5, 0x0e2f7a)]
  for (const x of [-1, 1]) for (const [z0, z1] of [[0.62, 0.34], [-0.42, -0.14]]) high.push(limb([x * 0.36, 0.02, z0], [x * 0.24, H - 0.04, z1], 0.022, FRAME))
  for (const s of [1, -1]) high.push(block(0.04, 0.03, 0.42, s * 0.27, H + 0.22, 0.08, FRAME))
  const umpire = stand(4.35, 0, -Math.PI / 2, [...high, ...sitting(H, 0xb98560, 0x15100d), ...basket(-1.25, -0.1), ...basket(1.25, -0.1)])
  const judge = stand(-4.55, 0, Math.PI / 2, [...stool(0.45), ...sitting(0.45, 0xd9a884, 0x1b1512), ...basket(-1.1, 0)])
  for (const s of [1, -1]) stand(s * 3.6, -9.1, 0, [...stool(0.45), ...sitting(0.45, s > 0 ? 0xc99772 : 0x9a6a49, 0x120e0c)])
  // The nets of the next courts.
  const idle: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) { for (const p of [-3.07, 3.07]) idle.push(limb([s * NEXT + p, 0, 0], [s * NEXT + p, 1.55, 0], 0.025, 0x10203f), block(0.34, 0.07, 0.5, s * NEXT + p, 0.04, 0, 0x10203f)); idle.push(block(6.1, 0.06, 0.012, s * NEXT, 1.5, 0, 0x46505f)) }
  group.add(new THREE.Mesh(mergeGeometries(idle), furniture))

  // Lights: one shadow-casting key over the court, soft fill, and a cool rim that lifts the players off the dark.
  const key = new THREE.DirectionalLight(0xfff4e4, 3.3)
  key.castShadow = true
  key.shadow.mapSize.setScalar(shadows)
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 10, bottom: -10, near: 2, far: 26 })
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 3
  const rim = new THREE.DirectionalLight(0x8fb8ff, 1.5)
  scene.add(key, rim, new THREE.HemisphereLight(0xcfe0ff, 0x27503f, 0.62))
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
  const truss = new THREE.MeshStandardMaterial({ color: 0x0c0f15, roughness: 0.8 })
  // Out of the picture of a match, also from far back in a narrow window.
  for (const z of [-9, -3, 3]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(20, 0.14, 0.4), truss); t.position.set(0, 12.1, z); group.add(t)
    for (let x = -8; x <= 8; x += 2) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.34), lamp); p.position.set(x, 12, z); group.add(p) }
  }
  // The lamps over the court, or, for players who come from the near end, over that place and in their faces.
  const aim = (z: number) => {
    key.position.set(-3.5, z ? 8 : 13, z ? z - 6.5 : 5); key.target.position.set(0, 0, z); key.target.updateMatrixWorld()
    rim.position.set(5, 7, z ? z + 6 : -10)
  }
  aim(0)
  return {
    group, aim, tread: treads(group),
    umpire, judge, net: netting,
    update(dt) { sag.t.value += dt },
    shakeNet(x, power) { sag.t.value = 0; sag.x.value = x; sag.p.value = power },
  }
}
