// The moment of contact: a quick flash on the strings, a ring that opens along
// the racket face, and on hard hits a few bits of feather that fall. They are small,
// grey and soon gone: the only white thing in the air is the shuttle. A clean hit
// flashes gold, larger and longer.
import * as THREE from "three"

const FEATHERS = 7, LIFE = 0.16, GOLDEN = 0.24, DRIFT = 0.55

export class Burst {
  private ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private bits: THREE.InstancedMesh
  private fly = Array.from({ length: FEATHERS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: 0, age: 9 }))
  private age = 9
  private size = 1
  private life = LIFE
  private o = new THREE.Object3D()

  constructor(scene: THREE.Object3D) {
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, hot: { value: 0 }, gold: { value: 0 } },
      vertexShader: "varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: /* glsl */`uniform float t, hot, gold; varying vec2 p;
        void main(){
          float r = length(p), a = atan(p.y, p.x), open = 1. - pow(1. - t, 3.);
          float ring = smoothstep(.10 * (1. - t) + .012, .0, abs(r - open * .92)) * (1. - t);
          float core = exp(-r * r * 26.) * pow(1. - t, 2.) * 1.3;
          float rays = pow(abs(sin(a * 4.5 + 1.)), 22.) * smoothstep(open, open * .35, r) * smoothstep(.05, .2, r) * (1. - t) * hot;
          // Four points of light, like a glint on metal.
          float glint = max(0., 1. - pow(abs(p.x * p.y) * 90., .5) - r / (.35 + open * .65)) * (1. - t * t);
          vec3 c = mix(mix(vec3(.9, .96, 1.), vec3(1., .80, .45), hot * .7), vec3(1., .86, .36) + core, gold);
          gl_FragColor = vec4(c, ring * .7 + core + rays * .8 + gold * (glint * 1.6 + ring * .2));
        }`,
    }))
    this.ring.visible = false
    const g = new THREE.PlaneGeometry(0.014, 0.036); g.translate(0, 0.01, 0)
    this.bits = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8fa39b, side: THREE.DoubleSide }), FEATHERS)
    this.bits.frustumCulled = false
    this.bits.visible = false
    scene.add(this.ring, this.bits)
  }

  // `speed` is how fast the shuttle leaves, in m/s.
  fire(x: number, y: number, z: number, vx: number, vy: number, vz: number, speed: number, clean: boolean) {
    const hard = THREE.MathUtils.clamp((speed - 24) / 30, 0, 1)
    this.age = 0; this.life = clean ? GOLDEN : LIFE
    this.size = (clean ? 1.35 : 1) * (0.26 + 0.5 * hard + 0.1 * Math.min(1, speed / 24))
    this.ring.position.set(x, y, z)
    this.ring.material.uniforms.hot.value = hard; this.ring.material.uniforms.gold.value = Number(clean)
    // Light added to the green of the court would turn lime, so gold is painted over it.
    this.ring.material.blending = clean ? THREE.NormalBlending : THREE.AdditiveBlending
    if (hard < 0.4) return
    for (const f of this.fly) {
      f.p.set(x, y, z); f.age = 0; f.spin = Math.random() * 6
      f.v.set(vx * 0.05 + (Math.random() - 0.5) * 2.4, vy * 0.03 + Math.random() * 1.6, vz * 0.05 + (Math.random() - 0.5) * 2.4)
    }
  }

  clear() { this.age = this.life; for (const f of this.fly) f.age = 9 }

  update(dt: number, cam: THREE.Camera) {
    this.age += dt
    const t = this.age / this.life
    this.ring.visible = t < 1
    if (t < 1) { this.ring.material.uniforms.t.value = t; this.ring.quaternion.copy(cam.quaternion); this.ring.scale.setScalar(this.size) }
    this.bits.visible = this.fly[0].age < DRIFT
    if (!this.bits.visible) return
    this.fly.forEach((f, i) => {
      f.age += dt
      f.v.multiplyScalar(Math.exp(-3.2 * dt)); f.v.y -= 2.1 * dt
      f.p.addScaledVector(f.v, dt); f.p.y = Math.max(0.01, f.p.y)
      this.o.position.copy(f.p)
      this.o.position.x += Math.sin(f.age * 7 + f.spin) * 0.03
      this.o.rotation.set(f.spin + f.age * 5, f.spin * 2, Math.sin(f.age * 6 + f.spin))
      this.o.scale.setScalar(1 - THREE.MathUtils.smoothstep(f.age, 0.2, DRIFT))
      this.o.updateMatrix(); this.bits.setMatrixAt(i, this.o.matrix)
    })
    this.bits.instanceMatrix.needsUpdate = true
  }
}
