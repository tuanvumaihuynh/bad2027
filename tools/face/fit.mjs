// Moves the face settings one step towards the photos. Usage: node fit.mjs shot.png
import fs from "node:fs"
import { sheet, measure, gap, here, IDS, FITTED, TARGETS } from "./measure.mjs"
const T = JSON.parse(fs.readFileSync(TARGETS)), M = Object.fromEntries(Object.entries(sheet(process.argv[2])).map(([id, r]) => [id, measure(r)]))
const file = here("../../web/src/heads/fit.json"), F = JSON.parse(fs.readFileSync(file)), clamp = (v, a, b) => Math.max(a, Math.min(b, v))
console.log("error".padEnd(9) + FITTED.map(k => k.padStart(8)).join(""))
for (const id of IDS) {
  if (!M[id]) { console.log(id, "face not found"); continue }
  const f = F[id] ??= {}
  const add = (k, from, share, lim) => { const e = gap(T, M, id, from); if (e !== null) f[k] = +clamp((f[k] ?? 0) + e * share, -lim, lim).toFixed(2) }
  // The detector pulls the shape of eyes, brows, nose and lips towards an average
  // face, so those are judged by eye in data.ts; only places and outlines are fitted.
  add("cheekW", "w1", 0.6, 14); add("templeW", "w1", 0.45, 10); add("skullW", "w1", 0.4, 9); add("jawW", "w3", 0.6, 16); add("chinP", "w4", 0.012, 0.5)
  add("noseY", "noseY", 0.7, 14); add("mouthY", "mouthY", 0.7, 16); add("chinY", "chinY", 0.7, 20); add("browY", "browY", 0.6, 7)
  console.log(id.padEnd(9) + FITTED.map(k => (gap(T, M, id, k)?.toFixed(1) ?? "-").padStart(8)).join(""))
}
fs.writeFileSync(file, JSON.stringify(F, null, 1) + "\n")
