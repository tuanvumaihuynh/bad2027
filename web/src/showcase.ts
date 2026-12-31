// The players and rackets shown behind the menus.
import * as THREE from "three"
import type { Athlete, Scene } from "./athlete"
import type { Cast } from "./cast"
import { makeRacket } from "./racket"
import { PLAYERS, type PlayerId, type RacketId } from "./roster"
import { PHASE, STROKES, type PlayerState } from "./sim"
import type { Stage } from "./stage"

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

  constructor(private stage: Stage, private cast: Cast) {
    this.lamp.position.set(1.5, 3.2, Z + 6); this.lamp.target.position.set(0, 1, Z)
    stage.scene.add(this.lamp, this.lamp.target)
  }
  clear() { this.on = []; if (this.racket) this.racket.visible = false; this.racket = null; this.lamp.intensity = 0; this.cut = true }

  // One player in the middle, or two side by side.
  players(who: [PlayerId, RacketId][], left: number, won = false) {
    if (this.racket) { this.racket.visible = false; this.racket = null }
    this.lamp.intensity = 1.5; this.left = left
    const old = this.on
    this.on = who.map(([id, racket], i) => {
      const a = this.cast.get(id, 1, racket), kept = old.find(m => m.a === a), x = who.length > 1 ? (i - 0.5) * 1.5 : 0
      if (kept && kept.st.x === x) return kept
      const side = PLAYERS[id].hand === "left" ? 1 : -1
      const st = { x, y: 0, z: Z, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead: LEAD, cx: x + side * 0.3, cy: PLAYERS[id].height * 1.42, cz: Z + 0.42, aim_x: 0, aim_z: 0, backhand: 0, quality: 1, hit: 0, button: 0, buffer: 0, slow: 0, prev: 0, think: 0, want_x: 0, want_z: 0, err: 0, leave: 0 } as PlayerState
      const sc: Scene = { phase: won ? PHASE.OVER : PHASE.RALLY, serving: false, incoming: false, highFor: 0, opponentContact: 1, shuttle: new THREE.Vector3(x, 1.6, Z + 5), won: won ? 1 : 0, reach: 0, reachIn: 9, back: 0 }
      a.place(x, Z)
      return { a, st, sc, next: this.clock + (who.length > 1 ? 1.1 + i * 1.3 : 3.6) }
    })
    this.cast.show(...this.on.map(m => m.a))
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
    const span = this.racket ? 0.98 : two ? 2.75 : near ? 1.0 : 2.55, d = span / 2 / Math.tan(fov * Math.PI / 360)
    const y = this.racket ? 1.36 : near ? this.face : 0.86, x = this.left * span / 2 * c.aspect, sway = Math.sin(this.clock * 0.35) * 0.12
    this.eye.set(x + sway * d * 0.3, y + (this.racket ? 0.05 : near ? 0.1 : 0.28), Z + d); this.at.set(x, y, Z)
    this.stage.frame(dt, this.eye, this.at, fov, this.cut ? 1e3 : solo ? 4 : 7); this.cut = false
  }
}
