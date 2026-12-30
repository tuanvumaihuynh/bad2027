// Moves the face settings towards the photos. Usage: node fit.mjs shot.png [exaggeration]
import fs from "node:fs"
import { scan, measure, here, CROPS } from "./measure.mjs"
const [, , shot, amp = "1.35"] = process.argv, A = Number(amp)
const photos = { wey: ["wey_1", "wey_2"], dang: ["dang_0"], hidaya: ["hidaya_0"], axelson: ["axelson_5", "axelson_6"], gaade: ["gaade_1"], momoto: ["momoto_4"], zia: ["zia_4"], yuki: ["yuki_0"], yin: ["yin_6", "yin_1"], yong: ["yong_4", "yong_3"], marinn: ["marinn_1", "marinn_3"] }
const ids = Object.keys(photos), women = ["yin", "yong", "marinn"]
const cache = CROPS + "photos.json"
let P = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache)) : null
if (!P) {
  P = {}
  for (const id of ids) { const ms = photos[id].map(f => measure(scan(`${CROPS}${f}.png`).sort((a, b) => b.box[2] - a.box[2])[0])); P[id] = Object.fromEntries(Object.keys(ms[0]).map(k => { const v = ms.map(m => m[k]).filter(Number.isFinite); return [k, v.reduce((a, b) => a + b, 0) / v.length] })) }
  P.yong.gape = 0.8; P.yong.lipH = 16; P.yong.mouthW = 62; P.hidaya.eyeH = 7; P.hidaya.eyeW = 26
  fs.writeFileSync(cache, JSON.stringify(P))
}
const keys = Object.keys(P.dang), T = {}
for (const id of ids) {
  const group = ids.filter(o => women.includes(o) === women.includes(id)), avg = k => group.reduce((s, o) => s + P[o][k], 0) / group.length
  T[id] = Object.fromEntries(keys.map(k => [k, avg(k) + (["gape", "mouthW", "lipH"].includes(k) ? Math.min(A, 1.1) * 0.9 : A) * (P[id][k] - avg(k))]))
}
const M = {}
for (const r of scan(shot)) { const col = Math.floor((r.box[0] + r.box[2] / 2) / 194.67), row = r.box[1] > 365 ? 1 : 0; M[ids[row * 6 + col]] = measure(r) }
const file = here("../../web/src/heads/fit.json"), F = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file) : "{}")
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), show = ["w1", "w3", "noseY", "mouthY", "chinY", "mouthW", "noseW", "gape", "browY"]
console.log("error".padEnd(9) + show.map(k => k.padStart(8)).join(""))
for (const id of ids) {
  if (!M[id]) { console.log(id, "face not found"); continue }
  const t = T[id], m = M[id], e = k => Number.isFinite(t[k] - m[k]) ? t[k] - m[k] : 0, f = F[id] ??= {}, add = (k, v, lim) => { f[k] = +clamp((f[k] ?? 0) + v, -lim, lim).toFixed(2) }
  add("cheekW", e("w1") * 0.8, 16); add("templeW", e("w1") * 0.7, 13); add("skullW", e("w1") * 0.6, 11); add("jawW", e("w3") * 0.7, 18)
  add("noseY", e("noseY") * 0.8, 16); add("mouthY", e("mouthY") * 0.8, 18); add("chinY", e("chinY") * 0.8, 24)
  add("mouthW", e("mouthW") * 0.4, 9); add("noseW", e("noseW") * 0.4, 6); add("tipW", e("noseW") * 0.2, 3); add("wing", e("noseW") * 0.15, 3)
  add("gape", e("gape") * 0.3, 4); add("browY", e("browY") * 0.7, 7); add("browSlant", e("browSlant") * 0.4, 5); add("slant", e("slant") * 0.4, 2.5); add("eyeW", e("eyeW") * 0.4, 2.5); add("lidUp", e("eyeH") * 0.35, 2)
  console.log(id.padEnd(9) + show.map(k => e(k).toFixed(1).padStart(8)).join(""))
}
fs.writeFileSync(file, JSON.stringify(F, null, 1))
