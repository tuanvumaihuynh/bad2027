// Film strips for development: overhead backhands from real play, one row per view.
// film.html?id=wey&stroke=clear&n=2&views=behind,side&from=-0.6&to=0.5&cols=12
// After the shot they run to &runx=0&runz=3.4, or with &drift=1 let the keys go. &hand=0 films a forehand, &feed=2 low shuttles.
// &show=smash feints: that shot is held first and changed &left=0.2 seconds before the hit.
// &save=dive+right films a last resort instead, one of the moments in dev/saves.ts; it wants &from=-0.4&to=1.5 or so.
// &taunt=1 films the taunt of a player who stands still: one picture for every &every=0.15 seconds. With &serve=1 they are about to serve.
// The player drills on the practice court; ?match=1 lets the computer play itself instead, seen from &far=1 too.
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { begin as moment } from "../dev/saves"
import { Athlete, ownScene, sceneFor } from "./athlete"
import { GRAPHICS } from "./device"
import { PLAYERS, STYLES, type PlayerId } from "./roster"
import { HELD, Shuttle } from "./shuttle"
import { Sim, STEP, STROKES, type Stroke } from "./sim"
import { Stage } from "./stage"
import { loadBase } from "./heads/moulded/base"

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d)
const id = (q.get("id") ?? "wey") as PlayerId, stroke = (q.get("stroke") ?? "clear") as Stroke, match = q.has("match"), save = q.get("save"), hand = num("hand", 1)
const views = (q.get("views") ?? "behind,side").split(","), W = num("w", 260), H = num("h", 380), cols = num("cols", 12), from = num("from", -0.6), to = num("to", 0.5)
Math.random = () => 0.37
const canvas = document.createElement("canvas"), out = document.createElement("canvas"), g = out.getContext("2d")!
out.width = W * cols; out.height = H * views.length
const stage = new Stage(canvas, GRAPHICS.full), r = stage.renderer; r.setPixelRatio(1); r.setSize(W, H, false)
const cam = new THREE.PerspectiveCamera(num("fov", 27), W / H, 0.1, 60)
const sim = await Sim.load("/sim.wasm"), m = sim.m
const other: PlayerId = id === "dang" ? "wey" : "dang"

const KEY: Partial<Record<Stroke, number>> = { smash: 64, drive: 64, kill: 64, drop: 32, net: 32, chop: 32 }, show = q.get("show") as Stroke | null
// The keys of someone who runs to the ring and holds the wanted shot.
let wait = 0
function keys() {
  const me = sim.players[0], go = (x: number, z: number, near: number) => (x < me.x - near ? 1 : x > me.x + near ? 2 : 0) | (z < me.z - near ? 4 : z > me.z + near ? 8 : 0)
  wait -= STEP
  // &jump=0.2 jumps so long before the swing: at a shuttle that was going to be a backhand, or at any high one with &hand=0.
  const jump = (m.side < 0 || !hand) && me.cy > 1.75 && m.cue < num("jump", -1) ? 128 : 0, aim = m.lock ? num("aim", 0) : 0   // &aim=1 aims left, 2 right
  if (show && me.stroke && me.hit < 0.5) return me.lead - me.t <= num("left", 0.2) ? KEY[stroke] ?? 16 : 0
  if (m.phase === 1 && m.hitter === 1 && m.cue < 8 && wait < 0) return jump | aim | (m.lock < 0.5 ? go(m.spot_x, m.spot_z, 0.12) : 0) | (show && m.cue + 0.18 > num("left", 0.2) && !me.show ? m.cue > 0.01 ? KEY[show] ?? 16 : 0 : m.cue > 0.01 || show && num("left", 0.2) > 0.18 ? KEY[stroke] ?? 16 : 0)
  return m.hitter === 0 && !q.has("drift") ? go(num("runx", 0), num("runz", 3.4), 0.15) : 0
}
const DIRS: Record<string, number[]> = { behind: [0.25, 0.3, 1], side: [-1, 0.1, 0.1], front: [0.1, 0.12, -1], other: [1, 0.1, 0.1], top: [0, 1, 0.01], foe: [0, 0.45, -1], game: [0, 0.62, 1] }
if (q.has("taunt")) await taunt(); else await film()

async function taunt() {
  const every = num("every", 0.15), who = num("far", 0) as 0 | 1, serve = num("serve", 0) > 0
  out.width = W * cols; out.height = H * views.length
  sim.init({ seed: 5, level: 1, target: 21, need: 9 }); sim.player(0, PLAYERS[id]); sim.player(1, PLAYERS[other]); await loadBase()
  const a = new Athlete((await new GLTFLoader().loadAsync("/models/athlete.glb")).scene, id, who), p = serve ? sim.players[who] : { ...sim.players[who], x: 0, z: who ? -3.4 : 3.4 }, sc = { ...sceneFor(sim, who), phase: serve ? 0 : 1, serving: serve, incoming: false }, shuttle = serve ? new Shuttle(stage.scene) : null
  stage.arena.net.visible = false
  stage.scene.add(a.root); a.place(p.x, p.z); await document.fonts.ready
  for (let i = 0; i < 120; i++) a.update(STEP, p, sc)
  for (let n = 0; n < cols; n++) {
    views.forEach((view, k) => {
      const dir = DIRS[view], sd = who ? -1 : 1, eye = new THREE.Vector3(p.x, num("eye", 1.0), p.z), far = view === "game"
      cam.fov = far ? num("zoom", 28) : num("fov", 27); cam.updateProjectionMatrix()
      cam.position.copy(eye).add(new THREE.Vector3(dir[0] * sd, dir[1], dir[2] * sd).normalize().multiplyScalar(far ? 12 : num("dist", 5))); cam.lookAt(eye)
      const at = a.carried?.at ?? sim.shuttle
      shuttle?.update(STEP, { ...sim.shuttle, x: at.x, y: at.y, z: at.z }, 0, false, a.carried?.cork ?? HELD, cam, false, { n: 0, since: Infinity, speed: 0 })
      r.render(stage.scene, cam); g.drawImage(canvas, n * W, k * H)
      if (!k) { g.fillStyle = "#fff"; g.font = "600 17px sans-serif"; g.fillText((n * every).toFixed(2) + " s", n * W + 8, 22) }
    })
    for (let i = 0; i < Math.round(every / STEP); i++) a.update(STEP, p, { ...sc, taunt: true })
  }
  out.id = "strip"; document.body.append(out); document.title = "ready"
}
async function film() {
let play = () => {}
function begin() {
  if (save) { play = moment(sim, save, id, num("seed", 1)); return }
  sim.init({ seed: num("seed", 5), level: 1, target: 21, need: 9 }); (num("far", 0) ? [other, id] : [id, other]).forEach((p, i) => { sim.player(i, PLAYERS[p]); if (match) sim.style(i, STYLES[p] ?? {}) }); wait = 0
}
let hits = 0
function step() {
  if (save) play(); else if (match) sim.auto(); else sim.feed(keys(), num("feed", 5))
  if (m.hits === hits) return -1
  hits = m.hits; if (m.hitter === 1) wait = 0.22
  return m.hitter
}
// First find the stroke, then play up to it again with a body.
begin(); hits = m.hits
let at = -1, who = 0
for (let i = 0, n = num("n", 1); i < 120 * 1200 && at < 0; i++) {
  const by = step(); if (by !== num("far", 0)) continue
  const p = sim.players[by]
  if (save) { if (p.save > 0) { at = i; break } continue }
  if ((p.cy > 1.75 || q.has("feed")) && p.backhand === hand && p.y > 0 === q.has("jump") && STROKES[p.stroke] === stroke && !!show === p.trick > 0 && --n === 0) { at = i; who = by }
}
if (at < 0) throw new Error("no such stroke")
begin(); hits = m.hits
await loadBase()
const a = new Athlete((await new GLTFLoader().loadAsync("/models/athlete.glb")).scene, id, who as 0 | 1), layer = new THREE.Group(), shuttle = new Shuttle(layer), p = sim.players[who]
stage.scene.add(a.root, layer); a.place(p.x, p.z)
await document.fonts.ready
const sd = who ? -1 : 1, near = views.map(() => new THREE.Vector3())
let shot = 0
for (let i = 0; shot < cols && i < at + 300; i++) {
  step()
  if (m.phase === 0 && m.timer === 0) a.arrive(p, sceneFor(sim, who as 0 | 1))
  a.update(STEP, p, who || match ? sceneFor(sim, who as 0 | 1) : ownScene(sim)); shuttle.update(STEP, sim.shuttle, 0, m.phase === 1, null, cam, false, { n: m.hits, since: Infinity, speed: m.last_speed })
  if (i < at + Math.round((from + (to - from) * shot / (cols - 1)) * 120)) continue
  views.forEach((view, k) => {
    const dir = DIRS[view]
    const eye = near[k].set(p.x, num("eye", 1.3) + p.y / 2, p.z)
    cam.position.copy(eye).add(new THREE.Vector3(dir[0] * sd, dir[1], dir[2] * sd).normalize().multiplyScalar(num("dist", 5.6))); cam.lookAt(eye)
    r.render(stage.scene, cam); g.drawImage(canvas, shot * W, k * H)
    if (!k) { g.fillStyle = "#fff"; g.font = "600 17px sans-serif"; g.fillText(((i - at) / 120).toFixed(2) + " s", shot * W + 8, 22) }
  })
  if (i === at) console.log(`contact ${(p.cx - p.x).toFixed(2)} ${p.cy.toFixed(2)} ${(p.cz - p.z).toFixed(2)}, lead ${p.lead.toFixed(2)}`)
  shot++
}
out.id = "strip"; document.body.append(out); document.title = "ready"
}
