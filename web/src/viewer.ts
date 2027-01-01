// Pose viewer for development: a contact sheet of one stroke, frame by frame.
// viewer.html?stroke=smash&hand=fh&view=side&hop=0.4&cr=0.3&cy=2.5&cf=0.5&id=dang
// ?all=1 lines up the whole roster (&view=back, &won=1&phase=2&at=0.8, &ids=wey,dang).
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete, type Scene } from "./athlete"
import { KITS } from "./kit"
import { PLAYER_IDS, PLAYERS, type PlayerId } from "./roster"
import { STROKES, type PlayerState, type Stroke } from "./sim"
import { loadBase } from "./heads"

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const all = q.has("all"), ids = (q.get("ids")?.split(",") ?? [...PLAYER_IDS]) as PlayerId[], id = q.get("id") as PlayerId | null
const stroke = (q.get("stroke") ?? (all ? "none" : "smash")) as Stroke, view = q.get("view") ?? (all ? "front" : "side"), idle = stroke === "none"
const W = num("w", 300), H = num("h2", all ? 520 : 380), cols = num("cols", all ? Math.min(6, ids.length) : 6), rows = all ? Math.ceil(ids.length / cols) : num("rows", 2)
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setPixelRatio(1); r.setSize(W * cols, H * rows); r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping; r.setScissorTest(true); r.autoClear = false
document.body.style.margin = "0"; document.body.append(r.domElement)
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3d5a50)
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5
const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(2, 6, view === "back" ? -3 : 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); scene.add(sun)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x2f7d5b })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor, new THREE.GridHelper(20, 40, 0x8fc7ad, 0x3f8f6b))
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035), new THREE.MeshBasicMaterial({ color: 0xffff00 })); dot.visible = !idle; scene.add(dot)
const cam = new THREE.PerspectiveCamera(num("fov", all ? 24 : 30), W / H, 0.1, 50)
await loadBase()
const gltf = await new GLTFLoader().loadAsync("/models/athlete.glb")
await document.fonts.ready
const hopTop = num("hop", 0), lead = num("lead", 0.34), low = ["net", "lift", "block", "drive"].includes(stroke), bh = q.get("hand") === "bh"
const cr = num("cr", low ? (bh ? -0.7 : 0.8) : bh ? -0.33 : 0.3), cy = num("cy", low ? 0.8 : bh ? 2.4 : 2.5) + hopTop, cf = num("cf", low ? 0.9 : bh ? -0.32 : 0.42)
const vx = num("vx", 0), vz = num("vz", 0), dt = 1 / 120, v0 = Math.sqrt(2 * 9.81 * hopTop), t0 = -lead

// One athlete playing the stroke, stepped to any moment.
function actor(look: PlayerId | null) {
  const a = new Athlete(clone(gltf.scene), look ?? KITS[q.get("kit") ?? "red"], 1), right = look && PLAYERS[look].hand === "left" ? 1 : -1
  scene.add(a.root)
  const st = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stroke: 0, t: 0, lead, cx: right * cr, cy, cz: cf, aim_x: num("aim", 0), aim_z: 0, backhand: bh ? 1 : 0, quality: 1, hit: 0, button: 0, buffer: 0, slow: 0, prev: 0, think: 0, want_x: 0, want_z: 0, err: 0, leave: 0 } as PlayerState
  const sc: Scene = { phase: num("phase", 1), serving: stroke.startsWith("serve"), incoming: true, highFor: low || idle ? 0 : 1, opponentContact: 1, shuttle: new THREE.Vector3(0, idle ? num("eye", 1.5) : 3, 4), won: num("won", 0), reach: 0, reachIn: 9, back: bh ? 1 : 0 }
  // ?look=72,-48 turns the head that far to their left, and up.
  if (q.has("look")) { const [yaw, up] = q.get("look")!.split(",").map(n => Number(n) * Math.PI / 180); sc.shuttle.set(Math.sin(yaw) * Math.cos(up) * 50, 1.5 - Math.sin(up) * 50, Math.cos(yaw) * Math.cos(up) * 50) }
  a.place(0, 0)
  for (let i = 0; i < num("settle", 90); i++) { st.x = -vx * (90 - i) * dt; a.update(dt, st, sc) }
  let t = t0
  return { a, st, to(at: number) {
    while (t < at - 1e-6) {
      t += dt
      if (!idle) { st.stroke = STROKES.indexOf(stroke); st.t = t - t0; st.hit = t > 0 ? 1 : 0; sc.shuttle.set(st.cx, st.cy, st.cz + Math.abs(t) * 3) }
      if (hopTop) { const T = t + v0 / 9.81; st.y = T > 0 ? Math.max(0, v0 * T - 4.905 * T * T) : 0 }
      st.vx = vx; st.vz = vz; st.x += vx * dt; st.z += vz * dt
      a.update(dt, st, sc)
    }
  } }
}
function shoot(n: number, { a, st }: ReturnType<typeof actor>) {
  dot.position.set(st.cx, st.cy, st.cz)
  const dir = { side: [-1, 0.12, 0.05], front: [0.15, 0.12, 1], back: [0.2, 0.3, -1], three: [-0.8, 0.25, 0.8], other: [0.9, 0.15, 0.6], behind: [0, 0.12, -1], above: [0.5, 0.9, -1], under: [0.35, -0.55, 1], left: [1, 0.05, 0.05] }[view] ?? view.split(",").map(Number)
  const d = new THREE.Vector3(...dir).normalize().multiplyScalar(num("dist", all ? 5.6 : 5)), mid = q.get("on") ? a.root.localToWorld(a.g(q.get("on")!).p.clone()) : new THREE.Vector3(st.x, num("h", all ? 0.98 : 1.2) + hopTop / 2, st.z)
  cam.position.copy(mid).add(d); cam.lookAt(mid)
  const x = n % cols * W, y = (rows - 1 - Math.floor(n / cols)) * H
  r.setViewport(x, y, W, H); r.setScissor(x, y, W, H); r.render(scene, cam)
}

if (all) {
  // The dossier-like line-up: everyone at the same moment, at true relative height.
  ids.forEach((who, n) => { const one = actor(who); one.to(t0 + num("at", idle ? 0.1 : lead)); shoot(n, one); one.a.root.removeFromParent() })
} else {
  const one = actor(id), times = idle ? Array.from({ length: cols * rows }, (_, i) => i * num("gap", 0.05) + t0) : [-0.3, -0.2, -0.14, -0.1, -0.06, -0.03, 0, 0.04, 0.09, 0.16, 0.27, 0.42]
  for (let n = 0; n < cols * rows; n++) { one.to(idle ? times[n] : Math.max(times[n], t0 + dt)); shoot(n, one) }
}
document.title = `ready, ${r.info.render.calls} calls`
