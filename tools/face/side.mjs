// Photo beside model, both scaled so the eyes are equally far apart. node side.mjs shot.png out.png
import { execFileSync } from "node:child_process"
import { scan, CROPS } from "./measure.mjs"
const [, , shot, out] = process.argv, ids = ["wey", "dang", "hidaya", "axelson", "gaade", "momoto", "zia", "yuki", "yin", "yong", "marinn"]
const photo = { wey: "wey_1", dang: "dang_0", hidaya: "hidaya_0", axelson: "axelson_5", gaade: "gaade_1", momoto: "momoto_4", zia: "zia_4", yuki: "yuki_0", yin: "yin_6", yong: "yong_4", marinn: "marinn_3" }
const mean = (a, i) => a.reduce((s, p) => s + p[i], 0) / a.length
const box = r => { const e = [r.pts.eyeL, r.pts.eyeR].map(q => [mean(q, 0), mean(q, 1)]), d = Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1]), s = d * 3.5; return [(e[0][0] + e[1][0]) / 2 - s / 2, (e[0][1] + e[1][1]) / 2 - s * 0.45, s] }
const R = {}; for (const r of scan(shot)) R[ids[(r.box[1] > 365 ? 6 : 0) + Math.floor((r.box[0] + r.box[2] / 2) / 194.67)]] = r
const inputs = [], f = []; let n = 0
const put = (file, [x, y, s]) => { inputs.push("-i", file); f.push(`[${n}]pad=iw+800:ih+800:400:400:color=gray,crop=${Math.round(s)}:${Math.round(s)}:${Math.round(x + 400)}:${Math.round(y + 400)},scale=230:230:flags=lanczos,format=rgb24[v${n}]`); n++ }
for (const id of ids) { const r = scan(`${CROPS}${photo[id]}.png`).sort((a, b) => b.box[2] - a.box[2])[0]; put(`${CROPS}${photo[id]}.png`, box(r)); if (R[id]) put(shot, box(R[id])); else console.log("no", id) }
const cols = 6, lay = Array.from({ length: n }, (_, i) => `${(i % cols) * 230}_${Math.floor(i / cols) * 230}`).join("|")
execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", f.join(";") + ";" + Array.from({ length: n }, (_, i) => `[v${i}]`).join("") + `xstack=inputs=${n}:layout=${lay}:fill=gray`, "-frames:v", "1", out])
