// Face proportions in units of the distance between the eyes, times 64 (so roughly mm).
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
export const here = p => fileURLToPath(new URL(p, import.meta.url)), CROPS = here("../../ref/crops/")
const mean = a => a.reduce((s, p) => [s[0] + p[0] / a.length, s[1] + p[1] / a.length], [0, 0])
export function scan(...f) { return JSON.parse(execFileSync(here("scan"), f, { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 })) }
export function measure(face) {
  const p = face.pts, L = mean(p.eyeL), R = mean(p.eyeR), [a, b] = L[0] < R[0] ? [L, R] : [R, L]
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-t), s = Math.sin(-t), k = 64 / d
  const T = q => q.map(([x, y]) => { const u = (x - mid[0]) * k, v = (y - mid[1]) * k; return [u * c - v * s, -(u * s + v * c)] })
  const ext = (q, i) => Math.max(...q.map(v => v[i])) - Math.min(...q.map(v => v[i])), avg = (f, ...q) => q.reduce((s, x) => s + f(x), 0) / q.length
  const eL = T(p.eyeL), eR = T(p.eyeR), bL = T(p.browL), bR = T(p.browR), nose = T(p.nose), lips = T(p.lips), inner = T(p.inner), con = T(p.contour)
  const at = y => { // face width at a height
    const xs = []; for (let i = 0; i + 1 < con.length; i++) { const [p1, p2] = [con[i], con[i + 1]]; if ((p1[1] - y) * (p2[1] - y) <= 0 && p1[1] !== p2[1]) xs.push(p1[0] + (p2[0] - p1[0]) * (y - p1[1]) / (p2[1] - p1[1])) }
    return xs.length > 1 ? (Math.max(...xs) - Math.min(...xs)) / 2 : NaN
  }
  const slant = q => { const s = [...q].sort((m, n) => Math.abs(m[0]) - Math.abs(n[0])); return s.at(-1)[1] - s[0][1] }
  const chin = Math.min(...con.map(v => v[1])), mouthY = mean(lips)[1], noseY = Math.min(...nose.map(v => v[1])), eyeB = mean([...bL, ...bR])[1]
  return { eyeW: avg(q => ext(q, 0), eL, eR), eyeH: avg(q => ext(q, 1), eL, eR), slant: avg(slant, eL, eR), browY: eyeB, browSlant: avg(slant, bL, bR), browTall: avg(q => ext(q, 1), bL, bR),
    noseW: ext(nose, 0), noseY, mouthY, mouthW: ext(lips, 0), lipH: ext(lips, 1), gape: ext(inner, 1), chinY: chin, w0: at(-3), w1: at(-22), w2: at(-45), w3: at(mouthY - 14), off: mean(nose)[0] }
}
if (process.argv[2] && process.argv[1].endsWith("measure.mjs")) {
  const best = { wey: "wey_1", wey2: "wey_2", dang: "dang_0", hidaya: "hidaya_0", axelson: "axelson_5", axel2: "axelson_6", gaade: "gaade_1", momoto: "momoto_4", zia: "zia_4", yuki: "yuki_0", yin: "yin_6", yin2: "yin_1", yong: "yong_4", yong2: "yong_3", marinn: "marinn_1", mar2: "marinn_3" }
  const rows = {}
  for (const [k, f] of Object.entries(best)) { const r = scan(`${CROPS}${f}.png`).sort((a, b) => b.box[2] - a.box[2])[0]; rows[k] = r ? measure(r) : null }
  const ids = ["wey", "dang", "hidaya", "axelson", "gaade", "momoto", "zia", "yuki", "yin", "yong", "marinn"]
  const rs = scan(process.argv[2]); for (const r of rs) { const col = Math.floor((r.box[0] + r.box[2] / 2) / 194.67), row = r.box[1] > 365 ? 1 : 0; rows["r_" + ids[row * 6 + col]] = measure(r) }
  const keys = Object.keys(rows.dang); console.log("".padEnd(10) + keys.map(k => k.padStart(8)).join(""))
  for (const [n, r] of Object.entries(rows)) console.log(n.padEnd(10) + (r ? keys.map(k => r[k].toFixed(1).padStart(8)).join("") : " none"))
}
