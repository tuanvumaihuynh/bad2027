// Face proportions in units of the distance between the eyes, times 64 (so roughly mm).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
export const here = p => fileURLToPath(new URL(p, import.meta.url)), CROPS = here("../../ref/crops/")
export const IDS = ["wey", "dang", "hidaya", "axelson", "gaade", "momoto", "zia", "yuki", "yin", "yong", "marinn"]
// Everyone on the sheet of heads, in its order. The last three were set by eye, as no resting
// pictures of them were found: nothing to fit, but no holes or teeth either.
export const ALL = [...IDS, "shinda", "mixy", "minh"], COLS = Math.ceil(ALL.length / 2)
// How many resting pictures each player has: <player>_rest0.png and up.
export const photos = id => fs.readdirSync(CROPS).filter(f => f.startsWith(id + "_rest")).sort().map(f => CROPS + f)
const mean = a => a.reduce((s, p) => [s[0] + p[0] / a.length, s[1] + p[1] / a.length], [0, 0])
export function scan(...f) { return JSON.parse(execFileSync(here("scan"), f, { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 })) }
export const largest = f => scan(f).sort((a, b) => b.box[2] - a.box[2])[0]
// The faces of a heads.html screenshot, by player, in two rows. Each is looked at alone: among others the detector's
// answer moves by millimetres when somebody joins the sheet.
export function sheet(shot) {
  const png = fs.readFileSync(shot), W = png.readUInt32BE(16) / COLS, H = png.readUInt32BE(20) / 2, dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-"))
  const cells = ALL.map((id, i) => ({ id, file: path.join(dir, `${id}.png`), x: Math.floor(i % COLS * W), y: Math.floor(i / COLS) * H }))
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", shot, ...cells.flatMap(c => ["-vf", `crop=${Math.floor(W)}:${H}:${c.x}:${c.y}`, "-frames:v", "1", c.file])])
  const faces = scan(...cells.map(c => c.file)); fs.rmSync(dir, { recursive: true })
  return Object.fromEntries(faces.map(r => {
    const c = cells.find(c => c.file === r.file), move = ([x, y]) => [x + c.x, y + c.y]
    return [c.id, { ...r, box: [...move(r.box), r.box[2], r.box[3]], pts: Object.fromEntries(Object.entries(r.pts).map(([k, q]) => [k, q.map(move)])) }]
  }))
}
// What the resting pictures say, as numbers only: refs.mjs writes it.
export const TARGETS = here("targets.json"), WOMEN = ["yin", "yong", "marinn"]
// Outlines set by eye in data.ts: these pictures are turned, or have a
// microphone or a raised cheek in the way, or a neck as wide as the jaw, which the
// detector takes for it. Three have their brows set by eye too, since the detector
// pulls them towards an average face.
const outline = ["w1", "w3", "w4", "chinY"]
export const UNSEEN = { dang: outline.slice(0, 3), hidaya: outline.slice(0, 3), wey: outline, momoto: outline, yuki: [...outline, "browY"], yin: outline, yong: [...outline, "browY"], gaade: outline, axelson: [...outline, "browY"], marinn: ["mouthY", ...outline] }
export const FITTED = ["w1", "w3", "w4", "noseY", "mouthY", "chinY", "browY"]
// How far a rendered face is from its target. Differences from the average man or
// woman are pushed by `amp`. A measurement nobody can trust comes back as null.
export function gap(T, M, id, k, amp = 1.1) {
  if (UNSEEN[id]?.includes(k)) return null
  const group = IDS.filter(o => WOMEN.includes(o) === WOMEN.includes(id) && T[o].face[k] !== null), avg = group.reduce((s, o) => s + T[o].face[k], 0) / group.length
  return T[id].face[k] === null ? null : avg + amp * (T[id].face[k] - avg) - M[id][k]
}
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
  const span = [...lips].sort((m, n) => m[0] - n[0]), smile = (span[0][1] + span.at(-1)[1] - Math.max(...lips.map(v => v[1])) - Math.min(...lips.map(v => v[1]))) / 2
  // Parted lips lower the chin and round the mouth; the faces are modelled with the mouth shut.
  const gape = ext(inner, 1), open = Math.max(0, gape - 2), chin = Math.min(...con.map(v => v[1])), mouthY = mean(lips)[1], noseY = Math.min(...nose.map(v => v[1]))
  return { eyeW: avg(q => ext(q, 0), eL, eR), eyeH: avg(q => ext(q, 1), eL, eR), slant: avg(slant, eL, eR), browY: mean([...bL, ...bR])[1], browSlant: avg(slant, bL, bR),
    noseW: ext(nose, 0), noseY, mouthY: mouthY + open / 2, mouthW: ext(lips, 0) + open * 0.6, lipH: ext(lips, 1) - open, chinY: chin + open, w0: at(-3), w1: at(-22), w2: at(-45), w3: at(mouthY - 14), w4: at(chin + 8), gape, smile, off: mean(nose)[0] }
}
