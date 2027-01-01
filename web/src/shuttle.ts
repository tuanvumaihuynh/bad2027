// The shuttle, its trail and its shadow. In play it flies as a white dot, which the
// eye finds at once near or far; its feathers show in the hand, on the floor and in replays.
import * as THREE from "three"
import type { Body } from "./sim"

const N = 22

// How the cork points in the server's hand, and how much larger than life the shuttle is drawn.
export const HELD = new THREE.Vector3(0.15, -1, 0.1).normalize(), SCALE = 1.45
const NEAR = 2.4   // up to this distance it is drawn in that size, in metres through a lens of 90 degrees
const DOT = 0.0135   // radius of the dot, as a part of half the height of the picture, seen from across the net

/** The last stroke: its number in the match, the seconds since it (none when it is over, or not in a replay), its speed and whether it attacks. */
export interface Struck { n: number, since: number, speed: number, attack?: boolean }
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
  private feathers: THREE.MeshStandardMaterial
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private trail: THREE.Mesh
  private pts: THREE.Vector3[] = Array.from({ length: N }, () => new THREE.Vector3())
  private heat = { value: 0 }
  private gold = { value: 0 }
  readonly arrow = { value: 1 }                // 0 where nobody has to follow the shuttle over the top of the picture
  private shade: THREE.Mesh
  private dir = new THREE.Vector3(0, -1, 0)    // the way of the flight
  readonly cork = this.dir.clone()             // where the cork points
  private hit: number | null = null            // the stroke that is flying, and how it began:
  private tip = 0                              // the angle between the two at contact
  private axis = new THREE.Vector3(1, 0, 0)
  private spin = 0
  private grown = 1                            // how much larger than SCALE it is drawn
  private ball: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private round: number | null = null          // how far it is a dot rather than feathers; none after a cut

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
    this.feathers = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.22, side: THREE.DoubleSide, roughness: 0.8 })
    const feathers = new THREE.Mesh(g, this.feathers)
    // Two rows of thread hold the quills.
    const thread = new THREE.MeshStandardMaterial({ color: 0xd9dcd6, roughness: 0.9 })
    for (const [r, y] of [[0.0162, 0.002], [0.0196, -0.008]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0007, 5, 32), thread); t.rotation.x = Math.PI / 2; t.position.y = y; this.body.add(t) }
    this.body.add(cork, band, feathers)
    // A little larger than life, so it reads from the far end of the court.
    this.body.scale.setScalar(SCALE)
    // A soft dark edge parts the white feathers from white lines and the tape. It lies just behind the shuttle.
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uDark: { value: 0 } },
      vertexShader: "varying vec2 p; void main(){ p = uv * 2. - 1.; vec4 e = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); e.xy += position.xy * s; e.xyz *= 1. + .12 * s / length(e.xyz); gl_Position = projectionMatrix * e; }",
      fragmentShader: "uniform float uDark; varying vec2 p; void main(){ gl_FragColor = vec4(.01, .03, .05, uDark * smoothstep(1., .4, length(p))); }",
    }))
    this.halo.renderOrder = 4
    // The dot faces the camera and lies over the trail. Over the top of the picture it leaves a small arrow at the edge.
    this.ball = new THREE.Mesh(this.halo.geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uArrow: this.arrow },
      vertexShader: `uniform float uArrow; varying vec2 p; varying float vOver;
        void main(){
          p = uv * 2. - 1.; vec4 e = modelViewMatrix * vec4(0., 0., 0., 1.), c = projectionMatrix * e; float r = length(modelMatrix[0].xyz);
          vOver = uArrow * step(c.w, c.y); e.xy += p * r; gl_Position = projectionMatrix * e;
          if (vOver > .5) { vec2 s = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * r / c.w; gl_Position = vec4(c.x / c.w + p.x * s.x, 1. - s.y * 2. + p.y * s.y, 0., 1.); }
        }`,
      fragmentShader: `varying vec2 p; varying float vOver;
        void main(){
          float d = vOver > .5 ? max(abs(p.x) * .8 + p.y * .6, -p.y) - .55 : length(p) - .9, w = fwidth(d);
          gl_FragColor = vec4(1., 1., 1., smoothstep(w, -w, d) * (vOver > .5 ? .7 : 1.));
        }`,
    }))
    this.ball.renderOrder = 6; this.ball.frustumCulled = false
    this.group.add(this.body, this.halo); scene.add(this.ball)

    const tg = new THREE.BufferGeometry()
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3))
    tg.setAttribute("a", new THREE.Float32BufferAttribute(Array.from({ length: N * 2 }, (_, i) => 1 - (i >> 1) / (N - 1)), 1))
    tg.setAttribute("e", new THREE.Float32BufferAttribute(Array.from({ length: N * 2 }, (_, i) => i % 2 * 2 - 1), 1))
    tg.setIndex(Array.from({ length: N - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uHeat: this.heat, uGold: this.gold },
      vertexShader: "attribute float a, e; varying float vA, vE; void main(){ vA = a; vE = e; vec4 v = modelViewMatrix * vec4(position, 1.); v.xyz *= 1. + .15 / length(v.xyz); gl_Position = projectionMatrix * v; }",
      // Painted over the court, not added to it: light on green stays green. White, and for an attack a
      // white thread between vermilion edges, the one warm colour that is not on the floor. A clean hit is gold all through.
      fragmentShader: `uniform float uHeat, uGold; varying float vA, vE;
        void main(){
          float mid = smoothstep(.75, .15, abs(vE)) * vA;
          vec3 c = mix(mix(vec3(.93, .97, 1.), mix(vec3(1., .30, .08), vec3(1., .95, .86), mid), uHeat), vec3(1., .85, .3), uGold);
          gl_FragColor = vec4(c, mix(vA * vA * .34, pow(vA, 1.3) * .85, max(uHeat, uGold)));
        }`,
    }))
    this.trail.frustumCulled = false; this.trail.renderOrder = 5   // over the dark edge, and behind the shuttle also when that flies away
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(0.055, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false }))
    this.shade.rotation.x = -Math.PI / 2; this.shade.renderOrder = 2
    scene.add(this.group, this.trail, this.shade)
  }

  /** Starts the trail again. After a `cut` the stroke on the way was not seen to begin. */
  reset(b: Body, cut = false) { this.pts.forEach(p => p.set(b.x, b.y, b.z)); if (cut) this.hit = this.round = null }
  /** A clean hit leaves a golden trail, up to the next hit. */
  shine(on: boolean) { this.gold.value = Number(on) }

  /** `held` is the way the cork points in a hand. `dot` is off where the feathers are to be seen in flight too. */
  update(dt: number, b: Body, ahead: number, live: boolean, held: THREE.Vector3 | null, cam: THREE.Camera, dot: boolean, struck: Struck) {
    const p = this.group.position.set(b.x + b.vx * ahead, Math.max(0.03, b.y + b.vy * ahead), b.z + b.vz * ahead)
    const speed = Math.hypot(b.vx, b.vy, b.vz)
    if (held) { this.cork.copy(held); this.hit = struck.n }
    else if (live && speed > 0.5) {
      const v = new THREE.Vector3(b.vx, b.vy, b.vz).divideScalar(speed)
      if (struck.n !== this.hit) {
        this.tip = this.hit === null || struck.since === Infinity ? 0 : v.angleTo(this.cork)
        if (this.tip) this.reset(b)   // a trail tells of one stroke, in a replay too
        this.hit = struck.n; this.dir.copy(v)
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
    // Far away it is drawn larger than it would be, though never as large as near, so that it still comes
    // closer to the eye. An attack is a little larger and brighter again. In the hand it keeps its size.
    this.heat.value += (Number(!!struck.attack && live) - this.heat.value) * Math.min(1, dt * 30)
    const view = cam.projectionMatrix.elements[5], far = Math.max(1, cam.position.distanceTo(p) / view / NEAR) ** 0.55 * (1 + 0.15 * this.heat.value)
    this.grown += ((held ? 1 : far) - this.grown) * Math.min(1, dt * 20)
    this.group.scale.setScalar(this.grown)
    // The feathers shrink into the dot within a few frames of the serve, and open again on the floor.
    const to = Number(dot && live), k = this.round = this.round === null ? to : to + (this.round - to) * Math.exp(-30 * dt)
    // The dot is nearly as large on the screen near as far, only a hint larger near.
    const away = cam.position.distanceTo(p), r = DOT * away / view * (5.5 * view / away) ** 0.2 * (1 + 0.15 * this.heat.value), { lerp } = THREE.MathUtils
    this.ball.position.copy(p); this.ball.scale.setScalar(r * Math.sqrt(k)); this.ball.visible = k > 0.01
    this.body.scale.setScalar(SCALE * (1 - k)); this.body.visible = k < 0.99
    const lit = Math.min(1, this.grown - 1)
    this.feathers.emissiveIntensity = 0.22 + 0.6 * lit; this.halo.material.uniforms.uDark.value = lerp(0.62 * lit, 0.5, k); this.halo.scale.setScalar(lerp(1, r * 23 / this.grown, k))

    for (let i = N - 1; i > 0; i--) this.pts[i].lerp(this.pts[i - 1], Math.min(1, dt * 85))
    this.pts[0].copy(p)
    const arr = this.trail.geometry.getAttribute("position") as THREE.BufferAttribute, side = new THREE.Vector3(), eye = new THREE.Vector3()
    for (let i = 0; i < N; i++) {
      const a = this.pts[Math.max(0, i - 1)], c = this.pts[Math.min(N - 1, i + 1)]
      side.subVectors(a, c).cross(eye.subVectors(cam.position, this.pts[i])).normalize().multiplyScalar(lerp((0.032 + 0.006 * this.heat.value) * this.grown, r * 0.85, k) * (1 - i / N))
      arr.setXYZ(i * 2, this.pts[i].x + side.x, this.pts[i].y + side.y, this.pts[i].z + side.z)
      arr.setXYZ(i * 2 + 1, this.pts[i].x - side.x, this.pts[i].y - side.y, this.pts[i].z - side.z)
    }
    arr.needsUpdate = true
    this.trail.visible = live && speed > 4
    this.shade.position.set(p.x, 0.011, p.z)
    // The one shadow of the shuttle lies right below it and is drawn out along a fast flight, to show the line it takes.
    const wide = this.grown * (1 + p.y * 0.08), along = Math.hypot(b.vx, b.vz)
    this.shade.scale.set(wide, wide * (1 + (live ? 0.05 * along : 0)), 1); this.shade.rotation.z = Math.atan2(-b.vx, -b.vz);
    (this.shade.material as THREE.MeshBasicMaterial).opacity = 0.6 / (1 + p.y * 0.3)
  }
}
