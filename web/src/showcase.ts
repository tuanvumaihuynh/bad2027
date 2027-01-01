// The players and rackets shown behind the menus.
import * as THREE from "three"
import type { Athlete, Scene } from "./athlete"
import type { Cast } from "./cast"
import { makeRacket } from "./racket"
import { PLAYERS, type PlayerId, type RacketId } from "./roster"
import { PHASE, STROKES, type PlayerState } from "./sim"
import type { Stage } from "./stage"

/** What the menus leave free of the picture, as shares of it from the left and from the top. */
export interface Room { right: number, top: number, bottom: number }
const Z = 3.6, SMASH = STROKES.indexOf("smash"), LEAD = 0.34
interface Model { a: Athlete, st: PlayerState, sc: Scene, next: number }

export class Showcase {
  private on: Model[] = []
  private racket: THREE.Group | null = null
  private rackets = new Map<RacketId, THREE.Group>()
  private lamp = new THREE.DirectionalLight(0xfff6ea, 0)
  private spin = 0
  private clock = 0
  private left = 0.3    // how far left of the middle the subject sits, as a share of the half width
  private eye = new THREE.Vector3()
  private at = new THREE.Vector3()
  private face = 1.4   // height to aim at when only the head and chest show
  private cut = true
  private room: Room = { right: 0.7, top: 0.1, bottom: 0.8 }   // for a player alone on the select screen

  constructor(private stage: Stage, private cast: Cast) {
    this.lamp.position.set(1.5, 3.2, Z + 6); this.lamp.target.position.set(0, 1, Z)
    stage.scene.add(this.lamp, this.lamp.target)
  }
  clear() { this.on = []; if (this.racket) this.racket.visible = false; this.racket = null; this.lamp.intensity = 0; this.cut = true }

  // Someone who stands at `x` and waits, or has won.
  private model(a: Athlete, x: number, won: boolean): Omit<Model, "next"> {
    const side = PLAYERS[a.id!].hand === "left" ? 1 : -1
    const st = { x, y: 0, z: Z, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: LEAD, cx: x + side * 0.3, cy: PLAYERS[a.id!].height * 1.42, cz: Z + 0.42, aim_x: 0, aim_z: 0, backhand: 0, quality: 1, hit: 0, button: 0, buffer: 0, slow: 0, prev: 0, think: 0, want_x: 0, want_z: 0, err: 0, leave: 0 } as PlayerState
    const sc: Scene = { phase: won ? PHASE.OVER : PHASE.RALLY, serving: false, incoming: false, highFor: 0, opponentContact: 1, shuttle: new THREE.Vector3(x, 1.6, Z + 5), won: won ? 1 : 0, reach: 0, reachIn: 9, back: 0 }
    a.place(x, Z)
    return { a, st, sc }
  }
  // One player in the middle, or two side by side.
  players(who: [PlayerId, RacketId][], left: number, won = false) {
    if (this.racket) { this.racket.visible = false; this.racket = null }
    this.lamp.intensity = 1.5; this.left = left
    const old = this.on
    this.on = who.map(([id, racket], i) => {
      const a = this.cast.get(id, 1, racket), kept = old.find(m => m.a === a), x = who.length > 1 ? (i - 0.5) * 1.5 : 0
      if (kept && kept.st.x === x && kept.sc.won === Number(won)) return kept
      return { ...this.model(a, x, won), next: this.clock + (who.length > 1 ? 1.1 + i * 1.3 : 3.6) }
    })
    this.cast.show(...this.on.map(m => m.a))
  }
  /** Keeps the player on the select screen clear of the card and the tiles. */
  fit(room: Room) { this.room = { ...room, bottom: Math.max(0.4, room.bottom) } }
  /** Takes the picture of a player for `then`, at once or as soon as they have left the court. */
  picture(a: Athlete, then: (picture: HTMLCanvasElement) => void) {
    if (a.root.visible && !this.on.some(m => m.a === a && !m.sc.won)) setTimeout(() => this.picture(a, then), 500); else then(this.portrait(a))
  }
  // The head and shoulders. It is drawn where the next frame goes, so nobody sees it there, and with the lights and paint of the game, so nothing has to be compiled.
  private portrait(a: Athlete): HTMLCanvasElement {
    const { renderer: r, scene } = this.stage, out = document.createElement("canvas"), W = out.width = 352, H = out.height = 160, size = r.getSize(new THREE.Vector2()), ratio = r.getPixelRatio()
    const was = scene.children.map(o => o.visible), back = scene.background, lit = this.lamp.intensity
    this.settle(a)
    a.racket.visible = false
    for (const o of scene.children) o.visible = o === a.root || o instanceof THREE.Light
    const cam = new THREE.PerspectiveCamera(10, W / H, 0.1, 20), at = a.root.localToWorld(a.head.clone())
    // The head stands right of the middle, and the name beside it.
    at.x -= 0.1; at.y += 0.045
    cam.position.set(at.x + 0.3, at.y, at.z + 2.1); cam.lookAt(at)
    scene.background = new THREE.Color(0x16304a); this.lamp.intensity = 1.6
    r.setViewport(0, 0, W / ratio, H / ratio); r.setScissor(0, 0, W / ratio, H / ratio); r.setScissorTest(true)
    r.render(scene, cam)
    out.getContext("2d")!.drawImage(r.domElement, 0, r.domElement.height - H, W, H, 0, 0, W, H)
    r.setScissorTest(false); r.setViewport(0, 0, size.x, size.y); r.setScissor(0, 0, size.x, size.y)
    scene.background = back; this.lamp.intensity = lit
    a.racket.visible = true
    scene.children.forEach((o, i) => { o.visible = was[i] })
    return out
  }
  // Lets someone get ready, with the hands away from the face. Nobody blinks in their first second.
  private settle(a: Athlete) {
    const m = this.model(a, this.on.find(m => m.a === a)?.st.x ?? 0, false)
    for (let i = 0; i < 24; i++) a.update(0.04, m.st, m.sc)
  }
  show(id: RacketId) {
    this.on = []; this.cast.show(); this.left = 0.3; this.lamp.intensity = 1.2
    if (this.racket) this.racket.visible = false; else this.cut = true
    let r = this.rackets.get(id)
    if (!r) { r = makeRacket(id); r.position.set(0, 1.2, Z); this.rackets.set(id, r); this.stage.scene.add(r) }
    r.visible = true; this.racket = r; this.spin = -0.5
  }

  update(dt: number) {
    this.clock += dt
    for (const m of this.on) {
      // Now and then they swing, which also shows the playing hand.
      if (!m.sc.won && this.clock > m.next) { m.st.stroke = SMASH; m.st.t = 0; m.st.hit = 0; m.next = this.clock + 7 }
      if (m.st.stroke) { m.st.t += dt; m.st.hit = m.st.t > LEAD ? 1 : 0; if (m.st.t > LEAD + 0.5) { m.st.stroke = 0; m.st.hit = 0 } }
      // Between swings a player alone on the screen stands at ease, racket down.
      if (!m.sc.won && this.on.length === 1) m.sc.phase = m.st.stroke || this.clock > m.next - 0.45 || this.clock < m.next - 6.2 && m.st.t > 0 ? PHASE.RALLY : PHASE.DEAD
      m.a.update(dt, m.st, m.sc)
    }
    this.stage.arena.tread(this.on.map(m => m.a))
    if (this.racket) { this.spin += dt * 0.7; this.racket.rotation.set(0, this.spin, 0); this.racket.rotation.z = -0.32 }
    const c = this.stage.camera, two = this.on.length > 1, fov = 26
    // Alone on the select screen a player is seen from the chest up, and in full while swinging.
    const solo = this.on.length === 1 && !this.on[0].sc.won ? this.on[0] : null, near = solo !== null && !solo.st.stroke && this.clock < solo.next - 0.45
    if (near) { const top = solo.a.head.y * solo.a.root.scale.y - 0.05; this.face = this.cut ? top : this.face + (top - this.face) * (1 - Math.exp(-5 * dt)) }
    // On the select screen the head stays near the top and the hands over the tiles, or the feet in a swing.
    const { right, top, bottom } = this.room
    const span = this.racket ? 0.98 : two ? 2.75 : near ? 0.78 / (bottom - top - 0.01) : solo ? 2.2 / bottom : 2.55, d = span / 2 / Math.tan(fov * Math.PI / 360)
    const y = this.racket ? 1.36 : near ? this.face + 0.336 - span * (0.49 - top) : solo ? span * (bottom - 0.53) : 0.86, x = (solo ? 1 - right : this.left) * span / 2 * c.aspect, sway = Math.sin(this.clock * 0.35) * 0.12
    this.eye.set(x + sway * d * 0.3, y + (this.racket ? 0.05 : near ? 0.1 : 0.28), Z + d); this.at.set(x, y, Z)
    this.stage.frame(dt, this.eye, this.at, fov, this.cut ? 1e3 : solo ? 4 : 7); this.cut = false
  }
}
