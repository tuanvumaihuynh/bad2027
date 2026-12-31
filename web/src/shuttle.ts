// The shuttle, its trail and the marker that shows where it will land.
import * as THREE from "three"
import type { Body } from "./sim"

const N = 22

// How the cork points in the server's hand, and how much larger than life the shuttle is drawn.
export const HELD = new THREE.Vector3(0.15, -1, 0.1).normalize(), SCALE = 1.45

/** The last stroke: its number in the match, the seconds since it (none when it is over, or was the machine's) and its speed. */
export interface Struck { n: number, since: number, speed: number }
// The racket sends the shuttle off feathers first. The heavy cork swings round to the front, too far, and back
// in ever smaller swings, faster the harder the hit. This is how much of the first angle is left, one at contact.
// Real ones turn within a frame or two of the screen, so these take about twice as long.
const LOOSE = 0.36
const swing = (since: number, speed: number) => {
  const w = 30 + 0.35 * speed, damp = LOOSE / Math.sqrt(1 - LOOSE * LOOSE), a = w * since * Math.sqrt(1 - LOOSE * LOOSE)
  return since < 0.5 ? Math.exp(-damp * a) * (Math.cos(a) + damp * Math.sin(a)) : 0
}

export class Shuttle {
  readonly group = new THREE.Group()
  private body = new THREE.Group()
  private trail: THREE.Mesh
  private pts: THREE.Vector3[] = Array.from({ length: N }, () => new THREE.Vector3())
  private heat = { value: 0 }
  private gold = { value: 0 }
  private ring: THREE.Mesh
  private dot: THREE.Mesh
  private shade: THREE.Mesh
  private dir = new THREE.Vector3(0, -1, 0)    // the way of the flight
  readonly cork = this.dir.clone()             // where the cork points
  private hit: number | null = null            // the stroke that is flying, and how it began:
  private turned = 0                           // the last stroke that turned it over
  private tip = 0                              // the angle between the two at contact
  private axis = new THREE.Vector3(1, 0, 0)
  private spin = 0

  constructor(scene: THREE.Object3D) {
    // Cork at the origin side, feathers behind; the cork leads the flight (+Y).
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfaf6ea, roughness: 0.6 }))
    cork.position.y = 0.024; cork.scale.y = 1.15
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0142, 0.0142, 0.006, 16), new THREE.MeshStandardMaterial({ color: 0x1f8a4c })); band.position.y = 0.016
    // Sixteen feathers: a thin quill, then a vane with a rounded tip that overlaps the next.
    const pos: number[] = [], tint: number[] = []
    const rows = [[0.0125, 0.014, 0.05], [0.0205, -0.010, 0.045], [0.0225, -0.016, 0.17], [0.0290, -0.036, 0.215], [0.0335, -0.050, 0.17], [0.0345, -0.0545, 0.06]]
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2
      const p = ([r, y, w]: number[], s: number) => { const rr = r * (1 + s * 0.035), o = a + s * w; return [Math.cos(o) * rr, y, Math.sin(o) * rr] }
      for (let k = 0; k + 1 < rows.length; k++) for (const s of [-1, 1]) {
        const u = rows[k], v = rows[k + 1], q = [p(u, 0), p(u, s), p(v, s), p(u, 0), p(v, s), p(v, 0)]
        // The vane is darker at the quill and at its lower edge.
        const c = [0.80, s > 0 ? 1 : 0.82, s > 0 ? 1 : 0.82, 0.80, s > 0 ? 1 : 0.82, 0.80]
        q.forEach((e, n) => { pos.push(...e); tint.push(c[n], c[n], c[n]) })
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3)); g.computeVertexNormals()
    const feathers = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.22, side: THREE.DoubleSide, roughness: 0.8 }))
    // Two rows of thread hold the quills.
    const thread = new THREE.MeshStandardMaterial({ color: 0xd9dcd6, roughness: 0.9 })
    for (const [r, y] of [[0.0162, 0.002], [0.0196, -0.008]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0007, 5, 32), thread); t.rotation.x = Math.PI / 2; t.position.y = y; this.body.add(t) }
    this.body.add(cork, band, feathers)
    // A little larger than life, so it reads from the far end of the court.
    this.body.scale.setScalar(SCALE)
    this.body.traverse(o => { o.castShadow = true })
    this.group.add(this.body)

    const tg = new THREE.BufferGeometry()
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3))
    tg.setAttribute("a", new THREE.Float32BufferAttribute(Array.from({ length: N * 2 }, (_, i) => 1 - (i >> 1) / (N - 1)), 1))
    tg.setIndex(Array.from({ length: N - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uHeat: this.heat, uGold: this.gold },
      vertexShader: "attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform float uHeat, uGold; varying float vA; void main(){ vec3 c = mix(mix(vec3(.55,.75,1.), vec3(1.,.55,.18), uHeat), vec3(1.,.85,.3), uGold * .8); gl_FragColor = vec4(c, vA * vA * mix(mix(.16, .75, uHeat), .8, uGold * .6)); }",
    }))
    this.trail.frustumCulled = false
    const flat = (m: THREE.Mesh) => { m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = 2; scene.add(m); return m }
    const glow = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    this.ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), glow(0xffe14d, 0.9)))
    this.dot = flat(new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), glow(0xffe14d, 0.75)))
    this.shade = flat(new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), glow(0x000000, 0.45)))
    scene.add(this.group, this.trail)
  }

  /** Starts the trail again. After a `cut` the stroke on the way was not seen to begin. */
  reset(b: Body, cut = false) { this.pts.forEach(p => p.set(b.x, b.y, b.z)); if (cut) { this.hit = null; this.turned = 0 } }
  /** A clean hit leaves a golden trail, up to the next hit. */
  shine(on: boolean) { this.gold.value = Number(on); (this.trail.material as THREE.Material).blending = on ? THREE.NormalBlending : THREE.AdditiveBlending }

  update(dt: number, b: Body, ahead: number, live: boolean, held: boolean, cam: THREE.Camera, mark: { x: number, z: number, t: number, ok: boolean } | null, struck: Struck) {
    const p = this.group.position.set(b.x + b.vx * ahead, Math.max(0.03, b.y + b.vy * ahead), b.z + b.vz * ahead)
    const speed = Math.hypot(b.vx, b.vy, b.vz)
    if (held) { this.cork.copy(HELD); this.hit = struck.n }
    else if (live && speed > 0.5) {
      const v = new THREE.Vector3(b.vx, b.vy, b.vz).divideScalar(speed)
      if (struck.n !== this.hit) {
        // Online a late key can undo a stroke for a moment. When it comes again it has had its turn.
        this.tip = this.hit === null || struck.n <= this.turned ? 0 : v.angleTo(this.cork)
        this.hit = struck.n; this.turned = Math.max(this.turned, struck.n); this.dir.copy(v)
        if (this.axis.crossVectors(v, this.cork).lengthSq() < 1e-6) this.axis.set(v.z, 0, -v.x)
        this.axis.normalize()
      }
      // The net turns it too, only softly.
      this.dir.lerp(v, 1 - Math.exp(-28 * dt)).normalize()
      // The swing hangs on the time since the stroke alone, so stepping a replay or playing a match again gives the same picture.
      this.cork.copy(this.dir).applyAxisAngle(this.axis, this.tip * swing(struck.since, struck.speed))
    } else if (!live) this.cork.lerp(new THREE.Vector3(0.95, -0.3, 0.1), 1 - Math.exp(-9 * dt)).normalize()
    this.spin += dt * speed * 1.4
    this.body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.cork)
    this.body.rotateY(this.spin)

    for (let i = N - 1; i > 0; i--) this.pts[i].lerp(this.pts[i - 1], Math.min(1, dt * 85))
    this.pts[0].copy(p)
    this.heat.value += (THREE.MathUtils.clamp((speed - 18) / 26, 0, 1) - this.heat.value) * Math.min(1, dt * 14)
    const arr = this.trail.geometry.getAttribute("position") as THREE.BufferAttribute, side = new THREE.Vector3(), eye = new THREE.Vector3()
    for (let i = 0; i < N; i++) {
      const a = this.pts[Math.max(0, i - 1)], c = this.pts[Math.min(N - 1, i + 1)]
      side.subVectors(a, c).cross(eye.subVectors(cam.position, this.pts[i])).normalize().multiplyScalar((0.034 + 0.014 * this.heat.value) * (1 - i / N))
      arr.setXYZ(i * 2, this.pts[i].x + side.x, this.pts[i].y + side.y, this.pts[i].z + side.z)
      arr.setXYZ(i * 2 + 1, this.pts[i].x - side.x, this.pts[i].y - side.y, this.pts[i].z - side.z)
    }
    arr.needsUpdate = true
    this.trail.visible = live && speed > 4
    this.shade.position.set(p.x, 0.011, p.z)
    this.shade.scale.setScalar(1 + p.y * 0.12);
    (this.shade.material as THREE.MeshBasicMaterial).opacity = 0.5 / (1 + p.y * 0.5)
    this.ring.visible = this.dot.visible = !!mark
    if (mark) {
      this.ring.position.set(mark.x, 0.012, mark.z); this.dot.position.set(mark.x, 0.012, mark.z)
      this.ring.scale.setScalar(0.13 + Math.min(1.4, mark.t) * 0.55)
      const c = mark.ok ? 0xffe14d : 0xff5a4a
      for (const m of [this.ring, this.dot]) (m.material as THREE.MeshBasicMaterial).color.set(c)
    }
  }
}
