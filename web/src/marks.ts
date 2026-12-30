// Marks on the floor: where to stand, when to let go, where the shot will go,
// and in practice the target to hit. Bars beside the players show stamina and power.
import * as THREE from "three"
import { STROKES, type MatchState, type PlayerState, type Stroke } from "./sim"

export const SIDE = 2.59, END = 6.7
const SPOT = 0.24, FORE = 0xffe14d, BACK = 0x58b8ff, GOOD = 0x5dff9b
const ATTACKS: Stroke[] = ["smash", "kill"]
type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

export class Marks {
  readonly target: Flat
  readonly landed: Flat
  private spot: Flat
  private rim: Flat
  private closing: Flat
  private dot: Flat
  private stray: Flat
  private shown = false
  private flash = 0

  constructor(scene: THREE.Object3D) {
    const flat = (geo: THREE.BufferGeometry, color: number, opacity: number): Flat => {
      const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }))
      o.rotation.x = -Math.PI / 2; o.position.y = 0.014; o.renderOrder = 3; o.visible = false; scene.add(o); return o
    }
    this.target = flat(new THREE.CircleGeometry(0.8, 64), 0xff9a3d, 0.55)
    this.landed = flat(new THREE.CircleGeometry(0.12, 24), 0xff3b30, 0.95)
    this.spot = flat(new THREE.CircleGeometry(SPOT, 48), FORE, 0.3)
    this.rim = flat(new THREE.RingGeometry(SPOT - 0.03, SPOT, 64), FORE, 0.95)
    this.closing = flat(new THREE.RingGeometry(0.94, 1, 72), 0xffffff, 0.9)
    this.dot = flat(new THREE.CircleGeometry(0.13, 28), 0xffffff, 0.95)
    this.stray = flat(new THREE.RingGeometry(0.88, 1, 64), 0xffffff, 0.95)
  }

  hide() { this.spot.visible = this.rim.visible = this.closing.visible = this.dot.visible = this.stray.visible = this.shown = false }

  update(dt: number, m: MatchState, me: PlayerState, live: boolean) {
    // The good spot: yellow for a forehand, blue for a backhand, green once the player stands in it.
    const show = live && (m.hitter === 1 || m.tell > 0.5) && m.cue < 8 && (me.stroke === 0 || me.hit === 1)
    this.spot.visible = this.rim.visible = this.closing.visible = show
    if (show) {
      // Under attack there is half a second to get there: the ring is larger and flashes.
      const rush = m.tell > 0.5 || ATTACKS.includes(STROKES[m.last_stroke]) || m.counter > 0.5, size = rush ? 1.6 : 1
      this.flash = rush ? this.flash + dt : 0
      const p = this.spot.position, color = m.fit > 0.9 ? GOOD : m.side < 0 ? BACK : FORE, k = this.shown ? 1 - Math.exp(-22 * dt) : 1
      p.x += (m.spot_x - p.x) * k; p.z += (m.spot_z - p.z) * k
      this.rim.position.copy(p); this.closing.position.copy(p)
      this.spot.material.color.set(color); this.rim.material.color.set(color)
      const now = Math.abs(m.cue) < 0.05
      this.spot.scale.setScalar(size); this.rim.scale.setScalar(size)
      this.spot.material.opacity = now ? 0.75 : rush ? 0.55 + 0.25 * Math.cos(this.flash * 38) : 0.28
      this.closing.scale.setScalar(SPOT * size + Math.min(0.9, Math.max(0, m.cue)) * 0.95); this.closing.material.color.set(now ? GOOD : 0xffffff)
    }
    this.shown = show
    const aiming = live && m.lock > 0.5 && (me.hold > 0 || me.stroke > 0 && me.hit === 0 || me.buffer > 0)
    this.dot.visible = this.stray.visible = aiming
    if (!aiming) return
    this.dot.position.set(m.mark_x, 0.016, m.mark_z); this.stray.position.copy(this.dot.position)
    // The ring is the real scatter of a well-timed shot. Red means the aim itself is out.
    const x = Math.abs(m.mark_x), z = -m.mark_z, c = x > SIDE || z > END ? 0xff4b3d : x + m.stray > SIDE || z + m.stray > END ? 0xffb03a : 0xffffff
    this.dot.material.color.set(c); this.stray.material.color.set(c)
    this.stray.scale.setScalar(Math.max(0.17, m.stray))
  }
}

// Bars of a fixed size on the screen: stamina at each player's feet, and an upright
// one beside the near player that fills while a shot is held.
const PAD = 2, STAM = [74, 8], POWER = [9, 74]   // pixels
const VERT = `uniform vec3 uShuttle; uniform vec2 uSize, uShift, uView; varying vec2 vPx, vGap;
vec2 screen(vec4 p) { return (p.xy / p.w * .5 + .5) * uView; }
void main() {
  vPx = uv * uSize;
  // Drawn as if a little nearer the camera than the feet, clear of the floor.
  vec4 e = modelViewMatrix * vec4(0., 0., 0., 1.), d = projectionMatrix * vec4(e.xy, e.z + .9, 1.);
  vec2 at = screen(projectionMatrix * e) + uShift;
  // At the back of the court the feet are at the edge of the picture: stay inside it.
  at = clamp(floor(at), uSize * .5 + 6., uView - uSize * .5 - 6.) + position.xy * uSize;
  vGap = at - screen(projectionMatrix * viewMatrix * vec4(uShuttle, 1.));
  gl_Position = vec4(at / uView * 2. - 1., d.z / d.w, 1.);
}`
const FRAG = `uniform vec2 uSize; uniform float uFill, uCap; uniform vec3 uColor; varying vec2 vPx, vGap;
void main() {
  if (dot(vGap, vGap) < 144.) discard;   // the shuttle always shows through
  vec2 in0 = vPx - ${PAD}., in1 = uSize - ${PAD}. - vPx, box = uSize - ${2 * PAD}.;
  bool rim = min(min(in0.x, in0.y), min(in1.x, in1.y)) < 0.;
  float k = box.x > box.y ? in0.x / box.x : in0.y / box.y;
  vec4 c = rim ? vec4(.03, .04, .06, .9) : k < uFill ? vec4(uColor, 1.) : k < uCap ? vec4(.62, .68, .7, .55) : vec4(.03, .04, .06, .8);
  gl_FragColor = c;
}`
type Bar = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
const srgb = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace)   // the shader writes screen colours
const FRESH = srgb(0x5dff9b), TIRED = srgb(0xffb03a), SPENT = srgb(0xff5a45), LOAD = srgb(0xffe14d), FULL = srgb(0xffffff)

export class Bars {
  private view = new THREE.Vector2()
  private shuttle = new THREE.Vector3()
  private stam: Bar[]
  private power: Bar

  constructor(scene: THREE.Object3D) {
    const bar = ([w, h]: number[], y: number): Bar => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        uniforms: { uSize: { value: new THREE.Vector2(w, h) }, uShift: { value: new THREE.Vector2(0, y) }, uView: { value: this.view }, uShuttle: { value: this.shuttle }, uFill: { value: 1 }, uCap: { value: 1 }, uColor: { value: FRESH } },
      }))
      // Under the floor marks, which must stay readable.
      o.frustumCulled = false; o.renderOrder = 2; o.visible = false; scene.add(o); return o
    }
    this.stam = [bar(STAM, this.shift(0)), bar(STAM, this.shift(1))]
    this.power = bar(POWER, 0)
  }

  /** Pixels from the feet up to the stamina bar. */
  shift(i: 0 | 1) { return i ? -12 : -30 }

  update(players: readonly PlayerState[], shuttle: THREE.Vector3, count: number, on: boolean) {
    this.view.set(innerWidth, innerHeight); this.shuttle.copy(shuttle)
    this.stam.forEach((b, i) => {
      b.visible = on && i < count
      if (!b.visible) return
      const p = players[i], u = b.material.uniforms
      b.position.set(p.x, 0, p.z)
      u.uFill.value = p.stam; u.uCap.value = p.cap
      u.uColor.value = p.stam > 0.5 ? FRESH : p.stam > 0.25 ? TIRED : SPENT
    })
    const me = players[0], u = this.power.material.uniforms
    this.power.visible = on && (me.hold > 0 || me.buffer > 0 || me.stroke > 0 && me.hit === 0) && me.charge > 0
    if (!this.power.visible) return
    // On the side away from the racket, clear of the swing.
    this.power.position.set(me.x - 0.62 * (1 - 2 * me.left), me.y + 1, me.z)
    u.uFill.value = me.charge; u.uColor.value = me.charge >= 1 ? FULL : LOAD
  }
}
