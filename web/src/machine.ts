// The shuttle machine on the practice court: a wheeled base, a mast that rises
// for smashes, and a head that turns to where the next shuttle will go.
import * as THREE from "three"
import type { PlayerState } from "./sim"

const RATE = 11

export class Machine {
  readonly root = new THREE.Group()
  private head = new THREE.Group()
  private barrel = new THREE.Group()
  private mast: THREE.Mesh
  private wheels: THREE.Mesh[] = []
  private lamp = new THREE.MeshStandardMaterial({ color: 0x20242c, emissive: 0x3dff8f, emissiveIntensity: 1.2 })
  private magazine = new THREE.Group()
  private height = 1.5
  private yaw = 0
  private pitch = 0.3
  private kick = 0
  private feed = 0

  constructor(scene: THREE.Object3D) {
    const shell = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.42 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1f28, roughness: 0.55 })
    const steel = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, roughness: 0.28, metalness: 0.85 }), accent = new THREE.MeshStandardMaterial({ color: 0xffc22e, roughness: 0.45 }), rubber = new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.9 })
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o }
    const slab = (w: number, h: number, d: number, r: number) => {
      const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r
      s.absarc(x, y, r, 0, Math.PI / 2, false); s.absarc(-x, y, r, Math.PI / 2, Math.PI, false); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2, false)
      const b = 0.012, g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -d / 2 + b); return g
    }
    // Four legs on castors.
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, leg = new THREE.Group(); leg.rotation.y = a; this.root.add(leg)
      const bar = add(leg, new THREE.CapsuleGeometry(0.022, 0.40, 4, 10), steel, 0, 0.115, 0.24); bar.rotation.x = Math.PI / 2 + 0.14
      add(leg, new THREE.CylinderGeometry(0.045, 0.045, 0.028, 18), rubber, 0, 0.045, 0.46).rotation.z = Math.PI / 2
    }
    add(this.root, slab(0.30, 0.26, 0.24, 0.04), dark, 0, 0.29, 0)
    add(this.root, slab(0.18, 0.05, 0.02, 0.012), accent, 0, 0.33, 0.125)
    add(this.root, new THREE.CylinderGeometry(0.040, 0.046, 0.92, 20), dark, 0, 0.86, 0)
    add(this.root, new THREE.CylinderGeometry(0.054, 0.054, 0.06, 20), accent, 0, 1.31, 0)
    this.mast = add(this.root, new THREE.CylinderGeometry(0.027, 0.027, 1, 18), steel)

    this.head.rotation.order = "YXZ"; this.root.add(this.head)
    // The shell opens at the front, where two wheels grip the shuttle.
    add(this.head, slab(0.30, 0.25, 0.36, 0.05), shell, 0, 0, -0.04)
    add(this.head, slab(0.305, 0.05, 0.30, 0.012), accent, 0, -0.045, -0.04)
    add(this.head, slab(0.24, 0.17, 0.05, 0.03), dark, 0, 0, 0.135)
    const ring = add(this.head, new THREE.TorusGeometry(0.075, 0.009, 10, 36), this.lamp, 0, 0, 0.168); ring.castShadow = false
    this.head.add(this.barrel)
    for (const x of [-1, 1]) {
      const w = add(this.barrel, new THREE.CylinderGeometry(0.075, 0.075, 0.035, 28), rubber, x * 0.108, 0, 0.27), hub = add(w, new THREE.CylinderGeometry(0.03, 0.03, 0.04, 6), accent); hub.castShadow = false
      add(this.barrel, slab(0.022, 0.05, 0.2, 0.008), steel, x * 0.108, 0.035, 0.2)
      this.wheels.push(w)
    }
    add(this.barrel, new THREE.CylinderGeometry(0.052, 0.052, 0.22, 24, 1, true, Math.PI * 0.75, Math.PI * 1.5), new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 0.5, side: THREE.DoubleSide }), 0, 0, 0.34).rotation.x = Math.PI / 2
    // A clear magazine with the shuttles nested in each other.
    const tube = add(this.head, new THREE.CylinderGeometry(0.062, 0.062, 0.5, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.24, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }), 0, 0.38, -0.06); tube.castShadow = false
    for (const y of [0.14, 0.62]) add(this.head, new THREE.TorusGeometry(0.063, 0.007, 8, 28), dark, 0, y, -0.06).rotation.x = Math.PI / 2
    this.magazine.position.set(0, 0.17, -0.06); this.head.add(this.magazine)
    const cone = new THREE.CylinderGeometry(0.046, 0.02, 0.075, 16, 1, true), cork = new THREE.SphereGeometry(0.021, 12, 8), white = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.12, side: THREE.DoubleSide, roughness: 0.8 })
    for (let i = 0; i < RATE; i++) { add(this.magazine, cone, white, 0, 0.055 + i * 0.036, 0); if (!i) add(this.magazine, cork, white, 0, 0.01, 0) }
    scene.add(this.root)
  }

  fire() { this.kick = 1; this.feed = 1 }

  update(dt: number, p: PlayerState) {
    const busy = p.stroke > 0 && p.hit < 0.5, ease = (rate: number) => 1 - Math.exp(-rate * dt)
    if (p.cz !== 0 && p.stroke > 0) {
      const dx = p.cx - p.x, dy = p.cy - p.y, dz = p.cz - p.z
      this.yaw += (Math.atan2(dx, dz) - this.yaw) * ease(11); this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * ease(11)
      this.height += (p.y - this.height) * ease(12)
    }
    this.root.position.set(p.x, 0, p.z)
    this.head.position.y = this.height
    this.head.rotation.set(-this.pitch, this.yaw, 0)
    const from = 1.2, len = Math.max(0.05, this.height - 0.1 - from)
    this.mast.scale.y = len; this.mast.position.y = from + len / 2
    this.kick *= Math.exp(-13 * dt); this.feed = Math.max(0, this.feed - dt * 3)
    this.barrel.position.z = -0.05 * this.kick
    this.magazine.position.y = 0.17 + 0.036 * this.feed
    this.wheels.forEach((w, i) => { w.rotation.y += (i ? -1 : 1) * dt * (busy ? 46 : 18) })
    // Green while idle, amber when it is about to shoot.
    this.lamp.emissive.set(busy ? 0xffa21f : 0x3dff8f); this.lamp.emissiveIntensity = busy ? 1.4 + 2.2 * p.t / p.lead : 1.1 + 3 * this.kick
  }
}
