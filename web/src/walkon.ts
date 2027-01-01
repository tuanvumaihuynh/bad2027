// The walk-on before a match: both players come out of the tunnel, each in their own manner, while
// a caption says who they are. Feet are worked out from the time alone, so a planted shoe cannot slide.
import * as THREE from "three"
import type { Athlete, Scene, Walk } from "./athlete"
import { CODE, $ } from "./menu"
import { act, clone, mix, pumps, rise, stand, type Act, type Key } from "./poses"
import { PLAYERS, type PlayerId } from "./roster"
import { PHASE, type PlayerState } from "./sim"
import type { Stage } from "./stage"
import { t as say } from "./words"

export const LONG = 3.7          // seconds
const STILL = 1.9, HOLD = 2.6    // without motion: the moment that is shown, and for how long
const { sin, cos, max, min, PI } = Math

// ---- How each of them walks ----
interface Gait {
  speed: number   // m/s
  pace: number    // steps a second
  wide: number    // from the middle to a foot, metres
  toe: number     // how far the toes point out, radians
  lift: number    // of the swinging foot
  bob: number     // rise and fall of the hips
  sway: number    // of the hips over the standing leg
  act(t: number, s: number): Act   // `s` swings between 1, left foot and right arm forward, and -1
}
// Arms and shoulders of a walk, on which everyone puts something of their own.
const go = (s: number, arm: number, twist: number, o: Partial<Key> = {}): Key => stand({
  hip: 4 * s * twist, chest: -7 * s * twist, lean: 3,
  grip: [0.34, 0.825 + 0.06 * arm * max(0, s), 0.05 + 0.17 * s * arm], dir: [0.06, -sin(0.60 - 0.32 * s * arm), cos(0.60 - 0.32 * s * arm)],
  off: [-0.31, 0.885 + 0.07 * arm * max(0, -s), 0.04 - 0.17 * s * arm], ...o,
})
// Takes over from the walk. `out` leads the free hand round the body on its way, where a straight line would brush it.
const into = (key: Key, o: Partial<Key>, w: number, out = 0) => { const k = mix(clone(key), key, { ...key, ...o }, w); k.off[0] -= out * sin(PI * w); return k }
const between = (a: number, b: number, t: number, ease = 0.4) => rise(a, a + ease, t) * (1 - rise(b - ease, b, t))

export const GAITS: Record<PlayerId, Gait> = {
  // Quick and springy, straightening the strings, and only then up at the hall.
  wey: { speed: 1.23, pace: 2.2, wide: 0.075, toe: 0.12, lift: 0.07, bob: 0.018, sway: 0.012, act(t, s) {
    const up = rise(1.9, 2.4, t), pick = 0.012 * sin(t * 9)   // fingertips on the strings, and the arm behind them
    return act(go(s, 0, 0.9, { lean: 7 - 3 * up, grip: [0.127, 1.242, 0.243], dir: [-0.687, 0.382, 0.456], face: [0.061, 1.058, -0.512], elbow: [-0.125, -0.693, -0.265], off: [-0.304 + pick, 1.308, 0.273] }), up > 0.3 ? [0, 1.62, 5] : [-0.15, 1.05, 1.0], 0.1)
  } },
  // Upright and unhurried, chest out, eyes straight ahead.
  dang: { speed: 1.03, pace: 1.72, wide: 0.085, toe: 0.20, lift: 0.045, bob: 0.011, sway: 0.016, act: (_, s) => act(go(s, 0.75, 0.8, { lean: -3 }), [0, 1.72, 5], 0.15) },
  // A lazy stroll, rolling at the hips; lifts the racket to the hall.
  hidaya: { speed: 0.96, pace: 1.62, wide: 0.095, toe: 0.24, lift: 0.05, bob: 0.013, sway: 0.028, act(t, s) {
    const w = between(1.0, 3.0, t, 0.55)
    return act(into(go(s, 1.1, 1.3, { roll: -3 * s, lean: 0 }), { grip: [0.42, 1.60, 0.20], dir: [0.12, 0.95, -0.05], face: [0, 0.1, 1], elbow: [0.9, -0.5, 0] }, w), w > 0.4 ? [1.3, 2.0, 3] : [0.2, 1.6, 4])
  } },
  // Long strides, and a high wave.
  axelson: { speed: 1.28, pace: 1.75, wide: 0.09, toe: 0.12, lift: 0.055, bob: 0.015, sway: 0.014, act(t, s) {
    const w = between(0.5, 3.1, t, 0.75)
    return act(into(go(s, 1, 1), { off: [-0.47 + 0.07 * sin(t * 7), 1.68, 0.20] }, w, 0.22), w > 0.4 ? [-1.4, 2.1, 3] : [0, 1.6, 5], -0.25 * w)
  } },
  // Awake and forward, the racket up in front, bouncing with his steps.
  gaade: { speed: 1.13, pace: 1.95, wide: 0.075, toe: 0.12, lift: 0.055, bob: 0.013, sway: 0.012, act(t, s) {
    const tap = 0.13 * cos(2 * PI * 1.95 * t)
    return act({ ...go(s, 0.9, 1, { lean: 6 }), grip: [0.28, 1.06, 0.33], dir: [-0.22, 0.52 + tap, 0.74 - tap], face: [0.85, 0.2, 0.4], elbow: [0.61, -0.79, -0.17] }, [0.1, 1.55, 4], -0.1)
  } },
  // Quiet, short steps, eyes on the floor while the handle turns in his fingers; then he looks up.
  momoto: { speed: 0.96, pace: 1.85, wide: 0.07, toe: 0.08, lift: 0.04, bob: 0.009, sway: 0.01, act(t, s) {
    const up = rise(2.0, 2.5, t)
    return act(go(s, 0.55, 0.7, { lean: 9 - 5 * up }), up > 0.3 ? [0, 1.55, 5] : [0.1, 0.35, 2.2], 0.1, 0, 1.2 * sin(t * 4) * (1 - up))
  } },
  // A swagger: wide, shoulders rolling, a fist pumping before his chest.
  zia: { speed: 1.13, pace: 1.72, wide: 0.115, toe: 0.24, lift: 0.055, bob: 0.015, sway: 0.03, act(t, s) {
    const w = between(1.1, 2.9, t, 0.4), p = pumps(t - 1.3, 0.45, 3)
    return act(into(go(s, 1.15, 1.7, { lean: -2, roll: -4 * s }), { off: [-0.05, 1.27, 0.32 - 0.09 * p] }, w), [0, 1.75, 5], 0.1 + 0.9 * w)
  } },
  // At ease, the racket up beside his shoulder, a look round the hall.
  yuki: { speed: 1.03, pace: 1.75, wide: 0.075, toe: 0.14, lift: 0.045, bob: 0.011, sway: 0.016, act(t, s) {
    const look = between(0.6, 2.2, t, 0.4)
    return act({ ...go(s, 1, 0.8, { lean: 0 }), grip: [0.36, 1.49, 0.08], dir: [0.10, 0.80, -0.55], face: [0.9, 0.2, 0.2], elbow: [0.30, -0.86, 0.58] }, look > 0.4 ? [-1.8, 1.7, 3] : [0, 1.6, 5])
  } },
  // Light on her feet, twirling the racket.
  yin: { speed: 1.03, pace: 2.0, wide: 0.055, toe: 0.08, lift: 0.055, bob: 0.015, sway: 0.02, act: (t, s) =>
    act(go(s, 0.9, 1, { roll: -2 * s, grip: [0.33, 1.00, 0.32], dir: [0.18 + 0.28 * sin(t * 5), 0.55, 0.62 + 0.28 * cos(t * 5)], elbow: [0.91, -0.71, -0.2] }), [0.5 * sin(t * 1.6), 1.45, 4], 0, 0, 1.5 * sin(t * 5)) },
  // Brisk and cheerful, with a small wave.
  yong: { speed: 1.16, pace: 2.15, wide: 0.065, toe: 0.08, lift: 0.06, bob: 0.015, sway: 0.012, act(t, s) {
    const w = between(0.7, 3.0, t, 0.6)
    return act(into(go(s, 1, 0.9, { lean: 4 }), { off: [-0.38 + 0.06 * sin(t * 10), 1.52, 0.26] }, w, 0.05), w > 0.4 ? [-0.7, 1.6, 4] : [0, 1.55, 5], -0.2 * w)
  } },
  // Loud: bouncing, and shouting over a pumping fist.
  marinn: { speed: 1.28, pace: 2.3, wide: 0.075, toe: 0.10, lift: 0.075, bob: 0.020, sway: 0.012, act(t, s) {
    const w = between(0.9, 3.1, t, 0.35), p = pumps(t - 0.9, 0.62, 3)
    return act(into(go(s, 0.75, 1.1, { lean: 5 }), { off: [-0.25, 1.30 - 0.17 * p, 0.34], lean: 6 + 7 * p }, w), [0, 1.65, 5], 0.1 + 0.9 * w, w * (0.35 + 0.65 * p))
  } },
  // Quick small steps, and a wave low beside her face, first to one side and then to the other.
  shinda: { speed: 1.16, pace: 2.25, wide: 0.055, toe: 0.06, lift: 0.06, bob: 0.017, sway: 0.016, act(t, s) {
    const w = between(0.5, 3.1, t, 0.45)
    return act(into(go(s, 0.9, 0.9, { lean: 3 }), { off: [-0.33 + 0.05 * sin(t * 12), 1.40, 0.30] }, w, 0.05), w > 0.4 ? [t < 1.8 ? -1.2 : 1.1, 1.6, 3.5] : [0, 1.55, 5], -0.2 * w)
  } },
  // Strolls in as if he lived here, swinging from the shoulders, and lifts his hand to everyone.
  mixy: { speed: 1.06, pace: 1.78, wide: 0.10, toe: 0.22, lift: 0.05, bob: 0.016, sway: 0.028, act(t, s) {
    const w = between(0.7, 3.0, t, 0.7)
    return act(into(go(s, 1.15, 1.35, { lean: 1, roll: -3.5 * s }), { off: [-0.40, 1.50 + 0.04 * sin(t * 6), 0.30] }, w, 0.12), w > 0.4 ? [-1.1 + 0.9 * sin(t * 2), 1.8, 3.5] : [0.4, 1.6, 4], -0.15 * w)
  } },
  // Plain and brisk, and a short wave at shoulder height on the way.
  minh: { speed: 1.10, pace: 1.95, wide: 0.075, toe: 0.13, lift: 0.05, bob: 0.012, sway: 0.013, act(t, s) {
    const w = between(0.9, 2.8, t, 0.6)
    return act(into(go(s, 0.85, 0.9, { lean: 5 }), { off: [-0.38 + 0.035 * sin(t * 8), 1.46, 0.26] }, w, 0.14), w > 0.4 ? [-0.9, 1.75, 3.5] : [0, 1.5, 4.5], -0.2 * w)
  } },
}

// ---- Feet and hips ----
export const STANCE = 0.62, BALL = 0.135, HEEL = 0.06, SOLE = 0.104, TOE = 0.0145, STRIKE = 0.30, PUSH = 1.05   // share of a stride on the floor; ball, heel and height of the ankle; how far past the ball the shoe bends; how far the sole tips as it lands and leaves
interface Legs { long: number, hips: number }
// One foot in the player's own frame, `at` strides after it came down for the first time.
function foot(g: Gait, side: number, at: number, step: number) {
  const n = Math.floor(at), u = at - n, w = max(0, (u - STANCE) / (1 - STANCE)), stride = step * 2
  const pitch = w ? PUSH - (PUSH + STRIKE) * rise(-0.12, 0.92, w) : PUSH * rise(0.28, STANCE + 0.045, u) - STRIKE * (1 - rise(0, 0.11, u))
  // Tipped back, the shoe stands on its heel.
  const tip = min(0, pitch), up = max(0, pitch), y = -sin(tip) * (BALL + HEEL) + g.lift * sin(PI * w) ** 2 + TOE * (1 + sin(up) - cos(up))
  return { x: side * g.wide, y, z: stride * (0.42 * STANCE - u + 0.6 * rise(0, 1, w) + 0.4 * w * (2 - w)) - (1 - cos(tip)) * (BALL + HEEL) + TOE * (1 - cos(up) - sin(up)), yaw: side * g.toe, pitch }
}
const plans = new Map<Gait, number>()
/** The walk of one player `t` seconds into the scene. */
export function walk(id: PlayerId, t: number, legs: Legs): Walk {
  const g = GAITS[id], step = g.speed / g.pace / (PLAYERS[id].height / 1.84)
  const at = (stride: number) => {
    const s = cos(2 * PI * stride), sway = g.sway * sin(2 * PI * stride + 0.4), feet = [foot(g, 1, stride, step), foot(g, -1, stride + 0.5, step)]
    return { s, sway, feet, up: g.bob * cos(4 * PI * (stride - STANCE / 2)) }
  }
  // As tall as both legs allow at every moment of the stride.
  let sink = plans.get(g)
  if (sink === undefined) {
    sink = 0
    for (let i = 0; i < 60; i++) {
      const { feet, up, sway } = at(i / 60)
      feet.forEach((f, n) => {
        if (f.y > 0 && f.pitch > 0) return   // on its way through, the knee folds
        const z = f.z + BALL - cos(f.pitch) * BALL + sin(f.pitch) * SOLE - 0.052, x = f.x - sway - (n ? -0.089 : 0.089)
        sink = max(sink!, legs.hips + 0.015 + up - f.y - sin(f.pitch) * BALL - cos(f.pitch) * SOLE - Math.sqrt((legs.long * 0.995) ** 2 - z * z - x * x))
      })
    }
    plans.set(g, sink)
  }
  const { s, sway, feet, up } = at(t * g.pace / 2 + 2), a = g.act(t, s)
  a.key.sink = sink - up; a.key.grip[1] += up   // the free hand goes along by itself
  return { act: a, sway, feet }
}

// ---- The tunnel ----
const GATE = 12.3, WIDE = 3.4, HIGH = 2.75, OUT = 8.7   // where it opens, its size, and how far they get
function build(): THREE.Group {
  const g = new THREE.Group(), el = document.createElement("canvas"), W = 12, H = 3.9, k = 128
  el.width = W * k; el.height = H * k
  const c = el.getContext("2d")!, mid = el.width / 2, half = WIDE / 2 * k, top = el.height - HIGH * k
  c.fillStyle = "#05070d"; c.fillRect(0, 0, el.width, el.height)
  // Strips of light, as on the banner at the far end, fading away from the door.
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) {
    const x = mid + s * (half + 42 + i * 88), glow = c.createLinearGradient(x - 40, 0, x + 40, 0)
    glow.addColorStop(0, "rgba(70,120,230,0)"); glow.addColorStop(0.5, `rgba(70,120,230,${0.34 - i * 0.05})`); glow.addColorStop(1, "rgba(70,120,230,0)")
    c.fillStyle = glow; c.fillRect(x - 40, 0, 80, el.height); c.fillStyle = `rgba(196,216,255,${0.8 - i * 0.13})`; c.fillRect(x - 3, 20, 6, el.height - 40)
  }
  c.fillStyle = "#0b2560"; c.fillRect(mid - half - 14, 0, 2 * half + 28, top)
  c.fillStyle = "#e9eefb"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "italic 900 84px 'Archivo Variable', sans-serif"; c.fillText("BAD2027", mid, top * 0.42)
  c.fillStyle = "#c9a227"; c.font = "700 30px 'Archivo Variable', sans-serif"; c.fillText("FEATHER CUP", mid, top * 0.8)
  // The way in: dark, with a glow far down it that shows who is coming.
  const deep = c.createRadialGradient(mid, el.height - 150, 10, mid, el.height - 150, 300); deep.addColorStop(0, "#152c5c"); deep.addColorStop(0.45, "#0a1630"); deep.addColorStop(1, "#02040a")
  c.fillStyle = deep; c.fillRect(mid - half, top, 2 * half, HIGH * k)
  const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
  // The wall stands in front of the door's picture, so that players come out of the dark between them.
  const face = new THREE.Shape([[-W / 2, 0], [-WIDE / 2, 0], [-WIDE / 2, HIGH], [WIDE / 2, HIGH], [WIDE / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]].map(([x, y]) => new THREE.Vector2(x, y)))
  const front = new THREE.ShapeGeometry(face), back = new THREE.PlaneGeometry(WIDE + 5, HIGH + 1).translate(0, (HIGH + 1) / 2, 0)
  for (const [geo, w] of [[front, W], [back, WIDE]] as const) {
    const p = geo.attributes.position, uv = geo.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + THREE.MathUtils.clamp(p.getX(i), -w / 2, w / 2) / W, min(p.getY(i), w === W ? H : HIGH - 0.02) / H)
  }
  const paint = new THREE.MeshBasicMaterial({ map }), wall = new THREE.Mesh(front, paint), dark = new THREE.Mesh(back, paint)
  wall.position.z = GATE; dark.position.z = GATE + 2.2; wall.rotation.y = dark.rotation.y = PI
  g.add(wall, dark)
  return g
}

const mover = (): PlayerState => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: 0.34, cx: 0, cy: 1.2, cz: 0, aim_x: 0, aim_z: 0, backhand: 0, quality: 1, hit: 0, button: 0, buffer: 0, slow: 0, prev: 0, think: 0, want_x: 0, want_z: 0, err: 0, leave: 0 }) as PlayerState
/** One player on the way out: `to` moves them to a moment of the scene. */
export function walker(a: Athlete, x: number, end: number) {
  const id = a.id!, g = GAITS[id], st = mover(), sc: Scene = { phase: PHASE.DEAD, serving: false, incoming: false, highFor: 0, opponentContact: 1, shuttle: new THREE.Vector3(), won: 0, reach: 0, reachIn: 9 }
  st.x = x; st.vz = -g.speed
  const to = (t: number, dt: number) => { st.z = end + g.speed * (LONG - t); sc.walk = walk(id, t, a.legs); a.update(dt, st, sc) }
  a.toward(0); a.place(x, end + g.speed * LONG)
  // The body finds its walk before anyone sees it.
  return { to, warm(t: number) { for (let i = 30; i >= 0; i--) to(t - i / 30, 1 / 30) } }
}

// ---- The scene ----
export class WalkOn {
  on = false
  private t = 0
  private still = false
  private set: THREE.Group | null = null
  private who: ReturnType<typeof walker>[] = []
  private cast: [Athlete, Athlete] | null = null
  private met = new Set<PlayerId>()   // who has walked on since the page opened
  private eye = new THREE.Vector3()
  private at = new THREE.Vector3()

  constructor(private stage: Stage, private done: () => void) {}

  /** Somebody is new here. A rematch, or two who have both been seen, starts at once. */
  wanted(ids: PlayerId[]) { return ids.some(id => !this.met.has(id)) }

  start(cast: [Athlete, Athlete]) {
    this.on = true; this.cast = cast; this.t = 0; this.still = matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!this.set) { this.set = build(); this.stage.scene.add(this.set) }
    this.set.visible = true; this.stage.arena.aim(OUT + 2)
    this.who = cast.map((a, i) => walker(a, i ? -0.68 : 0.68, OUT + (i ? 0.45 : 0)))
    for (const w of this.who) w.warm(this.still ? STILL : 0)
    cast.forEach((a, i) => {
      const id = a.id!, p = PLAYERS[id], box = $(`#walk-${i ? "opp" : "you"}`), set = (q: string, text: string) => { box.querySelector(q)!.textContent = text }
      this.met.add(id); set("b", p.name); set("em", CODE[p.country]); set("span", say(p.country)); set("p", say(p.line))
    })
    $("#walkon").hidden = false
    this.view(this.still ? STILL : 0, 1e3, 1)
  }
  update(dt: number) {
    this.t += dt
    if (this.t >= (this.still ? HOLD : LONG)) { this.end(); return }
    if (this.still) return
    for (const w of this.who) w.to(this.t, dt)
    this.stage.arena.tread(this.cast!)
    this.view(this.t, 1e3, dt)
  }
  end() {
    if (!this.on) return
    this.on = false; this.set!.visible = false; $("#walkon").hidden = true
    this.stage.arena.aim(0); this.cast![1].toward(1); this.who = []
    this.done()
  }

  // It backs away in front of them, slower than they come, from head to toe down to the waist.
  private view(t: number, rate: number, dt: number) {
    const u = rise(-0.6, LONG + 0.3, t), fov = 30, tan = Math.tan(fov * PI / 360), far = (span: number, broad: number) => max(span / 2 / tan, broad / 2 / tan / this.stage.camera.aspect)
    const d = far(2.9 - 1.15 * u, 3.3 - 0.75 * u), z = OUT + 1.35 * (LONG - t)
    this.at.set(0, 0.72 + 0.42 * u, z); this.eye.set(1.0 - 1.5 * u, 1.15 + 0.33 * u, z - d)
    this.stage.frame(dt, this.eye, this.at, fov, rate)
  }
}
