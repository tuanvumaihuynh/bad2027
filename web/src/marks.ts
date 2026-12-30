// Marks on the floor: where to stand, when to let go, where the shot will go,
// and in practice the target to hit.
import * as THREE from "three"
import type { MatchState, PlayerState } from "./sim"

export const SIDE = 2.59, END = 6.7
const SPOT = 0.24, FORE = 0xffe14d, BACK = 0x58b8ff, GOOD = 0x5dff9b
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
    const show = live && m.hitter === 1 && m.cue < 8 && (me.stroke === 0 || me.hit === 1)
    this.spot.visible = this.rim.visible = this.closing.visible = show
    if (show) {
      const p = this.spot.position, color = m.fit > 0.9 ? GOOD : m.side < 0 ? BACK : FORE, k = this.shown ? 1 - Math.exp(-22 * dt) : 1
      p.x += (m.spot_x - p.x) * k; p.z += (m.spot_z - p.z) * k
      this.rim.position.copy(p); this.closing.position.copy(p)
      this.spot.material.color.set(color); this.rim.material.color.set(color)
      const now = Math.abs(m.cue) < 0.05
      this.spot.material.opacity = now ? 0.75 : 0.28
      this.closing.scale.setScalar(SPOT + Math.min(0.9, Math.max(0, m.cue)) * 0.95); this.closing.material.color.set(now ? GOOD : 0xffffff)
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
