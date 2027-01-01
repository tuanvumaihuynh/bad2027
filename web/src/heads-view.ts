// Head viewer for development. heads.html shows everyone in a row, ?names=0
// hides who they are, ?id=wey shows one from four sides, ?effort=1 clenches the
// face, ?still=1 stops blinking, ?swing=1 shakes the hair and ?bald=1 takes it off.
// ?dist, ?pitch, ?turn and ?lamp=x,y,z stand in for the camera and light of a photo.
import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { buildHead, loadBase, meshHead } from "./heads"
import { HEADS } from "./heads/data"
import { PLAYERS, PLAYER_IDS, type PlayerId } from "./roster"

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const one = q.get("id")?.split(",") as PlayerId[] | undefined, still = q.get("still") === "1", named = q.get("names") !== "0"
await loadBase()
// ?face={"noseW":18} tries other numbers for the one player shown.
if (one && q.has("face")) { const { bend, ...rest } = JSON.parse(q.get("face")!); Object.assign(HEADS[one[0]].face, rest); Object.assign(HEADS[one[0]].face.bend, bend) }
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight); r.setScissorTest(true)
r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
document.body.append(r.domElement)

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x39444d)
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45
// The light follows the camera round, so every side is lit like a portrait.
const lamps = new THREE.Group(), key = new THREE.DirectionalLight(0xfff1e0, 2.7), rim = new THREE.DirectionalLight(0x9fc4ff, 2.2)
key.position.set(...(q.get("lamp") ?? "-0.8,1.1,1.3").split(",").map(Number) as [number, number, number]); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.002; key.shadow.radius = 5
Object.assign(key.shadow.camera, { left: -0.22, right: 0.22, top: 0.22, bottom: -0.22, near: 0.5, far: 3 })
rim.position.set(1, 0.7, -1.2)
lamps.add(key, key.target, rim, rim.target); scene.add(lamps, new THREE.HemisphereLight(0xcfe0ff, 0x4a4038, 0.6))

const views: Record<string, number> = { front: 0, three: 38, side: 90, back: 180 }, shown = q.get("view")?.split(",")
const ids = one ?? [...PLAYER_IDS], sides = shown ?? (one ? Object.keys(views) : ["front"])
const cells = ids.flatMap(id => sides.map(v => ({ id, turn: views[v] })))
const cols = one ? sides.length : num("cols", Math.ceil(cells.length / 2)), rows = Math.ceil(cells.length / cols), W = innerWidth / cols, H = innerHeight / rows
const heads = new Map(ids.map(id => [id, buildHead(id, q.get("bald") === "1")]))
for (const h of heads.values()) scene.add(h.group)
const cam = new THREE.PerspectiveCamera(num("fov", 16), W / H, 0.1, 10), motion = new THREE.Vector3(), mid = new THREE.Vector3(0, num("y", 1.715), 0)
if (named) cells.forEach((c, i) => { if (i % sides.length) return; const s = document.createElement("span"); s.textContent = PLAYERS[c.id].name; s.style.left = `${(i % cols + 0.5) * W}px`; s.style.top = `${(Math.floor(i / cols) + 1) * H - 24}px`; document.body.append(s) })

let last = performance.now(), time = 0
const frame = (now: number) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt
  const swing = num("swing", 0) * 25
  motion.set(Math.sin(time * 5) * swing, Math.sin(time * 9) * swing * 0.6, Math.cos(time * 4) * swing)
  if (!still) for (const h of heads.values()) h.update(dt, motion, num("effort", 0) * (q.has("pulse") ? Math.max(0, Math.sin(time * 3)) : 1))
  cells.forEach((c, i) => {
    for (const [id, h] of heads) h.group.visible = id === c.id
    const a = (c.turn + num("turn", 0)) * Math.PI / 180, d = num("dist", 1.12), x = i % cols * W, y = (rows - 1 - Math.floor(i / cols)) * H
    const tilt = num("pitch", 0) * Math.PI / 180
    cam.position.set(Math.sin(a) * d * Math.cos(tilt), mid.y + num("up", 0.03) + Math.sin(tilt) * d, Math.cos(a) * d * Math.cos(tilt)); cam.lookAt(mid)
    lamps.position.copy(mid); lamps.rotation.y = a
    r.setViewport(x, y, W, H); r.setScissor(x, y, W, H); r.render(scene, cam)
  })
  requestAnimationFrame(frame)
}
if (still) for (const h of heads.values()) for (let i = 0; i < 30; i++) h.update(0.02, motion, num("effort", 0))
requestAnimationFrame(frame)
Object.assign(window, { stats: () => ids.map(id => { const m = meshHead(id); return `${id} ${m.tris} tris ${m.ms.toFixed(1)} ms` }) })
document.title = "ready"
