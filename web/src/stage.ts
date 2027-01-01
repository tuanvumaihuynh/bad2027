// The renderer, the hall and the camera, shared by every screen of the game.
import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { buildArena } from "./arena"
import type { Graphics } from "./device"

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80)
  readonly arena
  shake = 0
  dip = 0     // 0..1, how dark the next picture is
  punch = 0   // degrees the view is narrower for a moment
  private near = 0
  private fov = 40
  private eye = new THREE.Vector3(0, 4.4, 11.6)
  private at = new THREE.Vector3(0, 1, -1)
  private jolt = new THREE.Vector3()
  private ratio: number
  private frames = 0
  private spent = 0
  private clock = 0

  constructor(canvas: HTMLCanvasElement, graphics: Graphics) {
    this.ratio = Math.min(devicePixelRatio, graphics.ratio)
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    r.shadowMap.enabled = true
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.32
    this.arena = buildArena(this.scene, graphics.shadows)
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

  // Eases the camera towards a shot. A high rate cuts to it. `near` narrows the view by so many
  // degrees, like `punch`, but from the top: the near baseline stays where it is.
  frame(dt: number, eye: THREE.Vector3, at: THREE.Vector3, fov: number, rate: number, near = 0) {
    const k = 1 - Math.exp(-rate * dt), c = this.camera
    this.clock += dt
    this.eye.lerp(eye, k); this.at.lerp(at, k)
    this.shake *= Math.exp(-9 * dt)
    c.position.copy(this.eye).add(this.jolt.set(Math.sin(this.clock * 71) * 0.05, Math.cos(this.clock * 83) * 0.05, 0).multiplyScalar(this.shake))
    c.lookAt(this.at)
    this.fov += (fov - this.fov) * k; this.near += (near - this.near) * k; this.punch *= Math.exp(-11 * dt)
    const less = this.punch + this.near, now = this.fov - less
    c.rotateX(-less / 2 * Math.PI / 180)
    if (Math.abs(c.fov - now) > 0.02) { c.fov = now; c.updateProjectionMatrix() }
  }

  // Lowers the resolution when the machine cannot hold 60 frames a second.
  tune(dt: number) {
    this.frames++; this.spent += dt
    if (this.frames < 90) return
    const fps = this.frames / this.spent; this.frames = this.spent = 0
    if (fps < 52 && this.ratio > 0.8) { this.ratio = Math.max(0.8, this.ratio * 0.85); this.resize() }
  }

  /** Resolves when the graphics card knows the hall. */
  async ready() { await this.renderer.compileAsync(this.scene, this.camera) }

  render() { this.renderer.render(this.scene, this.camera); this.renderer.domElement.style.opacity = String(1 - this.dip); this.dip = 0 }

  // The view without any menu, at least 1920 pixels wide and signed with the name of the game.
  picture(): Promise<Blob | null> {
    const r = this.renderer, from = r.domElement
    const out = document.createElement("canvas"), g = out.getContext("2d")!, w = out.width = Math.max(1920, Math.round(innerWidth * this.ratio)), h = out.height = Math.round(w * innerHeight / innerWidth)
    try { r.setPixelRatio(1); r.setSize(w, h, false); this.render(); g.drawImage(from, 0, 0) } finally { this.resize(); this.render() }
    g.fillStyle = "#f4f6f2"; g.shadowColor = "rgba(7, 10, 16, .7)"; g.shadowBlur = w * 0.006
    g.font = `800 ${w * 0.026}px "Archivo Variable", sans-serif`; g.textAlign = "right"; g.fillText("BAD2027", w * 0.975, h - w * 0.022)
    return new Promise(done => out.toBlob(done))
  }
}
