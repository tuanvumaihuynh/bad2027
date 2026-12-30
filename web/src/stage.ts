// The renderer, the hall and the camera, shared by every screen of the game.
import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { buildArena } from "./arena"

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  readonly arena
  shake = 0
  private eye = new THREE.Vector3(0, 4.4, 11.6)
  private at = new THREE.Vector3(0, 1, -1)
  private jolt = new THREE.Vector3()
  private ratio = Math.min(devicePixelRatio, 2)
  private frames = 0
  private spent = 0
  private clock = 0

  constructor(canvas: HTMLCanvasElement) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    r.shadowMap.enabled = true
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.32
    this.arena = buildArena(this.scene)
    addEventListener("resize", () => this.resize())
    this.resize()
  }

  private resize() {
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  // Extra distance for narrow windows, so both side lines stay in the picture.
  get back() { return Math.max(0, 1.6 - this.camera.aspect) * 5 }

  // Eases the camera towards a shot. A high rate cuts to it.
  frame(dt: number, eye: THREE.Vector3, at: THREE.Vector3, fov: number, rate: number) {
    const k = 1 - Math.exp(-rate * dt), c = this.camera
    this.clock += dt
    this.eye.lerp(eye, k); this.at.lerp(at, k)
    this.shake *= Math.exp(-9 * dt)
    c.position.copy(this.eye).add(this.jolt.set(Math.sin(this.clock * 71) * 0.05, Math.cos(this.clock * 83) * 0.05, 0).multiplyScalar(this.shake))
    c.lookAt(this.at)
    if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * k; c.updateProjectionMatrix() }
  }

  // Lowers the resolution when the machine cannot hold 60 frames a second.
  tune(dt: number) {
    this.frames++; this.spent += dt
    if (this.frames < 90) return
    const fps = this.frames / this.spent; this.frames = this.spent = 0
    if (fps < 52 && this.ratio > 0.8) { this.ratio = Math.max(0.8, this.ratio * 0.85); this.resize() }
  }

  render() { this.renderer.render(this.scene, this.camera) }
}
