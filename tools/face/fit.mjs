// Moves the face settings one step towards the photos. Usage: node fit.mjs shot.png [exaggeration]
import fs from "node:fs"
import { sheet, largest, measure, photos, here, IDS } from "./measure.mjs"
const [, , shot, amp = "1.1"] = process.argv, women = ["yin", "yong", "marinn"], P = {}
for (const id of IDS) {
  const ms = photos(id).map(f => [f, largest(f)]).filter(([, r]) => r).map(([f, r]) => {
    const m = measure(r)
    if (m.gape > 10 || m.smile > 6 || Math.abs(m.off) > 11) console.log(`${f.split("/").at(-1)}: not at rest or not frontal (gape ${m.gape.toFixed(1)}, smile ${m.smile.toFixed(1)}, off ${m.off.toFixed(1)})`)
    if (Math.abs(m.off) > 6) m.w0 = m.w1 = m.w2 = m.w3 = m.w4 = NaN // a turned head hides one cheek
    return m
  })
  if (!ms.length) throw new Error(`no resting picture of ${id} in ref/crops`)
  P[id] = Object.fromEntries(Object.keys(ms[0]).map(k => { const v = ms.map(m => m[k]).filter(Number.isFinite); return [k, v.reduce((a, b) => a + b, 0) / v.length] }))
}
// Outlines set by eye in data.ts: these pictures are turned, or have a
// microphone or a raised cheek in the way, or a neck as wide as the jaw, which the
// detector takes for it.
const outline = ["w1", "w3", "w4", "chinY"], unseen = { dang: outline.slice(0, 3), hidaya: outline.slice(0, 3), wey: outline, momoto: outline, yin: outline, yong: outline, gaade: outline, axelson: outline, marinn: ["mouthY", ...outline] }
const M = Object.fromEntries(Object.entries(sheet(shot)).map(([id, r]) => [id, measure(r)]))
const file = here("../../web/src/heads/fit.json"), F = JSON.parse(fs.readFileSync(file)), clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const show = ["w1", "w3", "w4", "noseY", "mouthY", "chinY", "browY"]
console.log("error".padEnd(9) + show.map(k => k.padStart(8)).join(""))
for (const id of IDS) {
  if (!M[id]) { console.log(id, "face not found"); continue }
  const group = IDS.filter(o => women.includes(o) === women.includes(id)), f = F[id] ??= {}
  const e = k => { if (unseen[id]?.includes(k)) return 0; const avg = group.reduce((s, o) => s + P[o][k], 0) / group.length, d = avg + amp * (P[id][k] - avg) - M[id][k]; return Number.isFinite(d) ? d : 0 }
  const add = (k, v, lim) => { f[k] = +clamp((f[k] ?? 0) + v, -lim, lim).toFixed(2) }
  add("cheekW", e("w1") * 0.6, 14); add("templeW", e("w1") * 0.45, 10); add("skullW", e("w1") * 0.4, 9); add("jawW", e("w3") * 0.6, 16); add("chinP", e("w4") * 0.012, 0.5)
  add("noseY", e("noseY") * 0.7, 14); add("mouthY", e("mouthY") * 0.7, 16); add("chinY", e("chinY") * 0.7, 20)
  // The detector pulls the shape of eyes, brows, nose and lips towards an
  // average face, so those are judged by eye in data.ts; only places and outlines are fitted.
  add("browY", e("browY") * 0.6, 7)
  console.log(id.padEnd(9) + show.map(k => e(k).toFixed(1).padStart(8)).join(""))
}
fs.writeFileSync(file, JSON.stringify(F, null, 1) + "\n")
