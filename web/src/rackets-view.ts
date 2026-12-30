import * as THREE from "three"
import { RACKET_IDS, RACKETS } from "./roster"
import { makeRacket } from "./racket"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"

const query = new URLSearchParams(location.search)
const far = query.get("far") === "1"
const selected = RACKET_IDS.find(id => id === query.get("id"))
const ids = selected ? [selected] : RACKET_IDS
const toggle = document.querySelector<HTMLAnchorElement>("#distance")!
query.set("far", far ? "0" : "1")
toggle.href = "?" + query
toggle.textContent = far ? "Close view" : "12 m view"
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(far ? 40 : 19, 1, .05, 30)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
document.body.append(renderer.domElement)
renderer.toneMapping = THREE.ACESFilmicToneMapping
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.02).texture
scene.environmentIntensity = .42
scene.add(new THREE.HemisphereLight(0xf7fbff, 0xe9dacf, .12))
for (const [x,y,z,intensity] of [[-3,4,4,1.3],[3,1,-2,1.2]]) {
  const light = new THREE.DirectionalLight(0xffffff, intensity)
  light.position.set(x,y,z)
  scene.add(light)
}
const models = ids.map(id => {
  const model = makeRacket(id)
  scene.add(model)
  const label = document.createElement("a")
  label.href = "?id=" + id + (far ? "&far=1" : "")
  label.textContent = RACKETS[id].name
  const stats = document.createElement("small")
  label.append(stats)
  document.querySelector("footer")!.append(label)
  return { model, stats }
})
function resize() {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect = innerWidth / innerHeight
  const height = far ? 24 * Math.tan(THREE.MathUtils.degToRad(20)) : Math.max(.89, ids.length * .255 / camera.aspect)
  camera.position.set(0,.233,far ? 12 : height / (2 * Math.tan(THREE.MathUtils.degToRad(9.5))))
  // ?zoom=3&y=.45 looks closely at one part.
  const y = Number(query.get("y") ?? .233)
  camera.position.set(0, y, camera.position.z / Number(query.get("zoom") ?? 1))
  camera.updateProjectionMatrix()
  models.forEach(({model},i) => {
    model.position.x = ((i+.5)/ids.length - .5) * height * camera.aspect * .92
  })
}
window.addEventListener("resize", resize)
resize()
// Isolate each model once to include any material passes in the GPU budget.
for (const {model,stats} of models) {
  for (const other of models) other.model.visible = model === other.model
  renderer.render(scene,camera)
  const {triangles,calls} = renderer.info.render
  stats.textContent = triangles + " tris / " + calls + " calls"
}
for (const {model} of models) model.visible = true
let start: number | undefined
renderer.setAnimationLoop(time => {
  start ??= time
  for (const {model} of models) model.rotation.y = Number(query.get("turn") ?? 0) + (query.has("turn") ? 0 : (time - start) * .00032)
  renderer.render(scene,camera)
})
