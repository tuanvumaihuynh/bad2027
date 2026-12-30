// The blur a fast racket leaves behind: a short ribbon swept by the racket head.
import * as THREE from "three"
import type { Athlete } from "./athlete"
import type { PlayerState } from "./sim"

const N = 12, LIFE = 0.075

export class Streak {
  private mesh: THREE.Mesh
  private rows: { a: THREE.Vector3, b: THREE.Vector3, age: number }[] = Array.from({ length: N }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), age: 1 }))
  private last = new THREE.Vector3()
  private cut = true

  constructor(scene: THREE.Object3D) {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    g.setAttribute("fade", new THREE.BufferAttribute(new Float32Array(N * 2), 1))
    g.setAttribute("rim", new THREE.Float32BufferAttribute(Array.from({ length: N * 2 }, (_, i) => i % 2), 1))
    g.setIndex(Array.from({ length: N - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: "attribute float fade, rim; varying float f, r; void main(){ f = fade; r = rim; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying float f, r; void main(){ gl_FragColor = vec4(1., .97, .86, f * f * (.10 + .42 * r * r)); }",
    }))
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  // The racket is about to be somewhere else, and must not draw a ribbon on its way there.
  clear() { this.cut = true; this.mesh.visible = false }

  update(dt: number, who: Athlete, p: PlayerState) {
    if (this.cut) { this.cut = false; this.last.copy(who.racketHead); for (const q of this.rows) { q.a.copy(who.racketNeck); q.b.copy(who.racketHead); q.age = LIFE } }
    const v = this.last.distanceTo(who.racketHead) / Math.max(dt, 1e-4)
    this.last.copy(who.racketHead)
    const r = this.rows.pop()!
    r.a.copy(who.racketNeck); r.b.copy(who.racketHead); r.age = 0
    this.rows.unshift(r)
    const pos = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute, fade = this.mesh.geometry.getAttribute("fade") as THREE.BufferAttribute
    this.rows.forEach((q, i) => {
      if (i) q.age += dt
      pos.setXYZ(i * 2, q.a.x, q.a.y, q.a.z); pos.setXYZ(i * 2 + 1, q.b.x, q.b.y, q.b.z)
      const f = Math.max(0, 1 - q.age / LIFE)
      fade.setX(i * 2, f); fade.setX(i * 2 + 1, f)
    })
    pos.needsUpdate = fade.needsUpdate = true
    this.mesh.visible = p.stroke > 0 && v > 9
  }
}
