// Photo beside model, both scaled so the eyes are equally far apart. node side.mjs shot.png out.png
import { execFileSync } from "node:child_process"
import { largest, photos, sheet, IDS } from "./measure.mjs"
const [, , shot, out] = process.argv, SIZE = 300
const mean = (a, i) => a.reduce((s, p) => s + p[i], 0) / a.length
const box = r => { const e = [r.pts.eyeL, r.pts.eyeR].map(q => [mean(q, 0), mean(q, 1)]), d = Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1]), s = d * 3.5; return [(e[0][0] + e[1][0]) / 2 - s / 2, (e[0][1] + e[1][1]) / 2 - s * 0.45, s] }
const R = sheet(shot), inputs = [], f = []; let n = 0
const put = (file, [x, y, s]) => { inputs.push("-i", file); f.push(`[${n}]pad=iw+800:ih+800:400:400:color=gray,crop=${Math.round(s)}:${Math.round(s)}:${Math.round(x + 400)}:${Math.round(y + 400)},scale=${SIZE}:${SIZE}:flags=lanczos,format=rgb24[v${n}]`); n++ }
for (const id of IDS) if (R[id]) { const p = photos(id)[0]; put(p, box(largest(p))); put(shot, box(R[id])) } else console.log("no", id)
const cols = 6, lay = Array.from({ length: n }, (_, i) => `${(i % cols) * SIZE}_${Math.floor(i / cols) * SIZE}`).join("|")
execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", f.join(";") + ";" + Array.from({ length: n }, (_, i) => `[v${i}]`).join("") + `xstack=inputs=${n}:layout=${lay}:fill=gray`, "-frames:v", "1", out])
