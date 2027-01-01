// Marks on the floor: where to stand, when to let go, where the shot will go,
// and in practice the target to hit. Two bars at the players' feet show stamina: for the rally, and thin under it for the match.
import * as THREE from "three"
import { brim, LOW_TANK, RING, STROKES, type MatchState, type PlayerState, type Sim, type Stroke } from "./sim"
import type { Move } from "./actions"
import { nameOf } from "./words"

export const SIDE = 2.59, END = 6.7
const SHORT = 1.98   // the short service line
const FORE = 0xffe14d, BACK = 0x58b8ff, GOOD = 0x5dff9b
const ATTACKS: Stroke[] = ["smash", "kill"]
type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
type Mark = { dot: Flat, stray: Flat }

// What to press, drawn as on the cards of the display: the letter of a key, or the name of a button for a thumb.
function cap(): THREE.Sprite {
  const o = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }))
  o.renderOrder = 3; o.visible = false; return o
}
function label(o: THREE.Sprite, text: string) {
  if (o.name === text) return
  const c = document.createElement("canvas"), g = c.getContext("2d")!, font = "700 38px 'Archivo Variable', sans-serif"
  g.font = font; const w = c.width = text.length > 1 ? Math.ceil(g.measureText(text).width) + 36 : 64; c.height = 64
  g.fillStyle = "#0b1016d0"; g.beginPath(); g.roundRect(4, 4, w - 8, 56, 13); g.fill()
  g.lineWidth = 3; g.strokeStyle = "#ffffffb0"; g.stroke()
  g.fillStyle = "#fff"; g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, 34)
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
  o.material.map?.dispose(); o.material.map = map; o.material.needsUpdate = true; o.name = text
  o.scale.set(0.36 * w / 64, 0.36, 1)
}

/** How far from the good spot a block still works at this speed: `lunge` times `reach` in main.blood. */
const lunge = (p: PlayerState) => (0.35 + 0.22 * Math.hypot(p.vx, p.vz)) * (1 + 0.3 * (p.height - 1.78) + 0.024 * (p.defence - 5))

// From this near a raised racket takes the feet of someone who only stood there to the good spot, as in main.blood.
const SHUFFLE = 0.5

export class Marks {
  readonly target: Flat
  readonly landed: Flat
  readonly spot: Flat
  private best: Flat
  private rim: Flat
  readonly closing: Flat
  private aim: Mark
  private serves: (Mark & { stroke: "serveShort" | "serveHigh", move: Move, key: THREE.Sprite })[]
  private shown = false

  constructor(scene: THREE.Object3D) {
    const flat = (geo: THREE.BufferGeometry, color: number, opacity: number): Flat => {
      const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }))
      o.rotation.x = -Math.PI / 2; o.position.y = 0.014; o.renderOrder = 3; o.visible = false; scene.add(o); return o
    }
    this.target = flat(new THREE.CircleGeometry(0.8, 64), 0xff9a3d, 0.55)
    this.landed = flat(new THREE.CircleGeometry(0.12, 24), 0xff3b30, 0.95)
    this.spot = flat(new THREE.CircleGeometry(RING, 64), FORE, 0.08)
    this.best = flat(new THREE.CircleGeometry(SHUFFLE, 48), FORE, 0.3)
    this.rim = flat(new THREE.RingGeometry(RING - 0.035, RING, 96), FORE, 0.95)
    this.closing = flat(new THREE.RingGeometry(0.965, 1, 96), 0xffffff, 0.9)
    const mark = (): Mark => ({ dot: flat(new THREE.CircleGeometry(0.15, 28), 0xffffff, 0.95), stray: flat(new THREE.RingGeometry(0.88, 1, 64), 0xffffff, 0.95) })
    this.aim = mark()
    this.serves = ([["serveShort", "drop"], ["serveHigh", "clear"]] as const).map(([stroke, move]) => { const key = cap(); scene.add(key)
      // The rival stands right where a high serve goes, so these show through.
      const m = mark(); for (const o of [m.dot, m.stray]) { o.material.depthTest = false; o.material.opacity = 0.8 }
      return { stroke, move, key, ...m }
    })
  }

  // The ring is the real scatter of a well-timed shot. `c` says how risky that is.
  private put({ dot, stray }: Mark, x: number, z: number, by: number, c: number) {
    dot.position.set(x, 0.016, z); stray.position.copy(dot.position); stray.scale.setScalar(Math.max(0.22, by))
    dot.material.color.set(c); stray.material.color.set(c)
  }

  /** Where my serve will land: a mark for each button that serves, until one is chosen. Nobody else is shown them.
   * `held` is the one with which it is being aimed. */
  serve(sim: Sim, live: boolean, held: Move | null) {
    const on = live && sim.serving, chosen = STROKES[sim.players[0].stroke]
    for (const s of this.serves) {
      s.dot.visible = s.stray.visible = on && (chosen === s.stroke || chosen === "none" && (!held || held === s.move)); s.key.visible = on && chosen === "none" && !held
      if (s.key.visible) label(s.key, nameOf(s.move))
      if (!s.dot.visible) continue
      const { x, z, stray } = sim.serve(s.stroke), out = Math.abs(x), far = -z
      this.put(s, x, z, stray, out + stray > SIDE || out < stray || far + stray > END || far - stray < SHORT ? 0xffb03a : 0xffffff)
      s.key.position.set(x + Math.sign(x) * (0.12 + s.key.scale.x / 2 + Math.max(0.22, stray)), 0.05, z)   // beside it, clear of the net tape and of the rival
    }
  }

  hide() { this.spot.visible = this.best.visible = this.rim.visible = this.closing.visible = this.aim.dot.visible = this.aim.stray.visible = this.shown = false; for (const s of this.serves) s.dot.visible = s.stray.visible = s.key.visible = false }

  update(dt: number, m: MatchState, me: PlayerState, live: boolean) {
    // Anywhere in the ring will do: its rim is yellow for a forehand and blue for a backhand, as the
    // player stands to the shuttle now, and it fills green once they are inside.
    const show = live && (m.hitter === 1 || m.tell > 0.5) && m.cue < 8 && (me.stroke === 0 || me.hit === 1)
    this.spot.visible = this.rim.visible = this.closing.visible = show
    if (!show) this.best.visible = false
    if (show) {
      const rush = m.tell > 0.5 || ATTACKS.includes(STROKES[m.last_stroke]) || m.counter > 0.5, p = this.spot.position, k = this.shown ? 1 - Math.exp(-22 * dt) : 1
      p.x += (m.spot_x - p.x) * k; p.z += (m.spot_z - p.z) * k
      for (const o of [this.best, this.rim, this.closing]) o.position.copy(p)
      // Under attack it stays the same ring: the feet of whoever runs into it do the rest. Whoever only
      // stands there gets no further than from the disc in the middle.
      const there = rush ? Math.hypot(m.spot_x - me.x, m.spot_z - me.z) < lunge(me) : m.fit === 1
      const now = Math.abs(m.cue) < 0.05 && (there || !rush)   // no green for a block that cannot work
      this.best.visible = rush
      this.rim.material.color.set(m.side < 0 ? BACK : FORE)
      for (const o of [this.spot, this.best]) o.material.color.set(there ? GOOD : m.side < 0 ? BACK : FORE)
      this.spot.material.opacity = now ? 0.45 : there ? 0.22 : 0.08
      this.closing.scale.setScalar(RING + Math.min(0.9, Math.max(0, m.cue)) * 0.95); this.closing.material.color.set(now ? GOOD : 0xffffff)
    }
    this.shown = show
    const aiming = live && m.lock > 0.5 && (me.hold > 0 || me.stroke > 0 && me.hit === 0 || me.buffer > 0)
    this.aim.dot.visible = this.aim.stray.visible = aiming
    if (!aiming) return
    // The aim itself never leaves the court; orange means the shot still may.
    this.put(this.aim, m.mark_x, m.mark_z, m.stray, Math.abs(m.mark_x) + m.stray > SIDE || m.stray - m.mark_z > END ? 0xffb03a : 0xffffff)
  }
}

// Bars of a fixed size on the screen: stamina at each player's feet.
const PAD = 2, STAM = [74, 8], TANK = [74, 7], ROOM = 12   // pixels: the rim and the size of a bar, and how far round the shuttle it lets it through
/** How much smaller things in pixels are on a low window, where the players are smaller too: 1 from a height of 730 up. */
export const shrunk = () => Math.min(1, innerHeight / 730)
// The width, height and rim of a bar. It gets thinner more slowly than shorter, and ends on whole pixels of the picture.
function sized([w, h]: number[], ratio: number) {
  const k = shrunk(), whole = (v: number) => Math.max(1, Math.round(v * ratio)) / ratio
  return k === 1 ? [w, h, PAD] : [whole(Math.max(36, w * k)), whole(h * Math.sqrt(k)), whole(PAD * Math.sqrt(k))]
}
const VERT = `uniform vec3 uShuttle; uniform vec2 uSize, uShift, uView; uniform float uGrid; varying vec2 vPx, vGap;
vec2 screen(vec4 p) { return (p.xy / p.w * .5 + .5) * uView; }
void main() {
  vPx = uv * uSize;
  vec2 at = screen(projectionMatrix * modelViewMatrix * vec4(0., 0., 0., 1.)) + uShift;
  // At the back of the court the feet are at the edge of the picture: stay inside it.
  at = floor((at - uSize * .5) * uGrid) / uGrid + uSize * .5;
  at = clamp(at, uSize * .5 + 6., uView - uSize * .5 - 6.) + position.xy * uSize;
  vGap = at - screen(projectionMatrix * viewMatrix * vec4(uShuttle, 1.));
  // It is as deep as the place where the eye finds it, from any height and distance: a hand over the floor, or just before the net.
  vec2 on = at / uView * 2. - 1.;
  vec3 way = (vec4(on.x / projectionMatrix[0][0], on.y / projectionMatrix[1][1], -1., 0.) * viewMatrix).xyz;
  vec4 d = projectionMatrix * vec4(0., 0., -min((.1 - cameraPosition.y) / way.y, (.05 - cameraPosition.z) / way.z), 1.);
  gl_Position = vec4(on, d.z / d.w, 1.);
}`
const FRAG = `uniform vec2 uSize; uniform float uFill, uCap, uPad, uRoom; uniform vec3 uColor; varying vec2 vPx, vGap;
void main() {
  if (dot(vGap, vGap) < uRoom * uRoom) discard;   // the shuttle always shows through
  vec2 in0 = vPx - uPad, in1 = uSize - uPad - vPx, box = uSize - 2. * uPad;
  bool rim = min(min(in0.x, in0.y), min(in1.x, in1.y)) < 0.;
  float k = in0.x / box.x;
  vec4 c = rim ? vec4(.03, .04, .06, .9) : k < uFill ? vec4(uColor, 1.) : k < uCap ? vec4(.62, .68, .7, .55) : vec4(.03, .04, .06, .8);
  gl_FragColor = c;
}`
type Bar = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
const srgb = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace)   // the shader writes screen colours
const MATCH = srgb(0xd6ecff), FRESH = srgb(0x5dff9b), TIRED = srgb(0xffb03a), SPENT = srgb(0xff5a45)

export class Bars {
  private view = new THREE.Vector2()
  private shuttle = new THREE.Vector3()
  private stam: Bar[]
  private tank: Bar[]

  constructor(scene: THREE.Object3D) {
    const bar = (): Bar => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
        uniforms: { uSize: { value: new THREE.Vector2() }, uShift: { value: new THREE.Vector2() }, uGrid: { value: 1 }, uPad: { value: PAD }, uRoom: { value: ROOM }, uView: { value: this.view }, uShuttle: { value: this.shuttle }, uFill: { value: 1 }, uCap: { value: 1 }, uColor: { value: FRESH } },
      }))
      // Under the floor marks, which must stay readable.
      o.frustumCulled = false; o.renderOrder = 2; o.visible = false; scene.add(o); return o
    }
    this.stam = [bar(), bar()]
    this.tank = [bar(), bar()]
  }

  /** Pixels from the feet up to the stamina bar. */
  shift(i: number) { return (i ? -12 : -30) * shrunk() }

  update(players: readonly PlayerState[], shuttle: THREE.Vector3, count: number, on: boolean, ratio: number) {
    this.view.set(innerWidth, innerHeight); this.shuttle.copy(shuttle)
    this.stam.forEach((b, i) => {
      const t = this.tank[i], v = t.material.uniforms
      b.visible = t.visible = on && i < count
      if (!b.visible) return
      const p = players[i], u = b.material.uniforms
      const k = shrunk(), [w, h, pad] = sized(STAM, ratio), [, thin] = sized(TANK, ratio), y = this.shift(i)
      // The thin one goes right under the other, sharing its rim.
      for (const [o, size, down] of [[b, h, 0], [t, thin, (h + thin) / 2 - pad]] as const) {
        const u = o.material.uniforms
        o.position.set(p.x, 0, p.z); u.uSize.value.set(w, size); u.uShift.value.set(0, y - down); u.uPad.value = pad; u.uRoom.value = ROOM * k; u.uGrid.value = k === 1 ? 1 : ratio
      }
      u.uFill.value = p.stam; u.uCap.value = brim(p)
      v.uFill.value = v.uCap.value = p.tank; v.uColor.value = p.tank > LOW_TANK / 2 ? MATCH : TIRED
      u.uColor.value = p.stam > 0.5 ? FRESH : p.stam > 0.25 ? TIRED : SPENT
    })
  }
}
