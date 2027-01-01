// Checks what can be measured about the faces. Usage: node tools/face/check.mjs [folder for the renders]
// Whether a face looks like the player still has to be judged from the renders.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { launch } from "./browser.mjs"
import { sheet, measure, gap, here, photos, IDS, ALL, COLS, CROPS, FITTED, TARGETS } from "./measure.mjs"
import { targets } from "./refs.mjs"

// In photos shut lips measure 0.5 to 4.5 with this detector and parted ones 4.6 and up.
// Its answers for one person wander by about 3 mm from picture to picture.
const SHUT = 4.5, SMILE = 5, TURN = 11, NEAR = 3, FRAME = 8, TRIS = 24000
const PARTED = { gaade: 8 } // No picture of him with the mouth shut was found.
let failed = 0
const check = (ok, name, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ": " + detail : ""}`) }
const list = (xs, f) => xs.map(f).filter(Boolean).join(", ")

const pixels = file => ({ W: fs.readFileSync(file).readUInt32BE(16), px: execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 }) })
// Players with background showing inside the head at the height of the eyes, and how many points.
function holes(file) {
  const { W, px } = pixels(file), w = Math.floor(W / COLS), h = px.length / 3 / W / 2, sky = px.readUIntBE(((h - 3) * W + 3) * 3, 3), found = []
  ALL.forEach((id, n) => {
    const x0 = Math.ceil(n % COLS * W / COLS) + 1, y0 = Math.floor(n / COLS) * h + 1, cols = w - 3, rows = h - 3, open = new Uint8Array(cols * rows), queue = []
    const reach = (x, y) => { if (x < 0 || y < 0 || x >= cols || y >= rows || open[y * cols + x] || px.readUIntBE(((y + y0) * W + x + x0) * 3, 3) !== sky) return; open[y * cols + x] = 1; queue.push([x, y]) }
    for (let x = 0; x < cols; x++) { reach(x, 0); reach(x, rows - 1) }
    for (let y = 0; y < rows; y++) { reach(0, y); reach(cols - 1, y) }
    while (queue.length) { const [x, y] = queue.pop(); reach(x + 1, y); reach(x - 1, y); reach(x, y + 1); reach(x, y - 1) }
    let count = 0
    for (let y = Math.floor(rows * 0.42); y < rows * 0.54; y++) for (let x = 0; x < cols; x++) if (!open[y * cols + x] && px.readUIntBE(((y + y0) * W + x + x0) * 3, 3) === sky) count++
    if (count) found.push([id, count])
  })
  return found
}
// Share of tooth-coloured points inside the outline of the lips, in percent. Fair skin beside them would count too.
function teeth(file, faces) {
  const { W, px } = pixels(file)
  return Object.fromEntries(ALL.map(id => {
    const lips = faces[id].pts.lips, xs = lips.map(p => Math.round(p[0])), ys = lips.map(p => Math.round(p[1])); let white = 0, all = 0
    const inside = (x, y) => lips.reduce((on, [x1, y1], i) => { const [x2, y2] = lips[(i + 1) % lips.length]; return y1 > y !== y2 > y && x < x1 + (x2 - x1) * (y - y1) / (y2 - y1) ? !on : on }, false)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) { if (!inside(x, y)) continue; const i = (y * W + x) * 3; all++; if (px[i + 2] > 170 && px[i] - px[i + 2] < 36) white++ }
    return [id, 100 * white / all]
  }))
}

if (!fs.existsSync(here("scan")) || fs.statSync(here("scan")).mtimeMs < fs.statSync(here("scan.swift")).mtimeMs) execFileSync("swiftc", ["-O", here("scan.swift"), "-o", here("scan")])
const T = JSON.parse(fs.readFileSync(TARGETS)), dir = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), "faces-out-"))
fs.mkdirSync(dir, { recursive: true })

// References.
const bad = list(IDS, id => list(T[id].pictures, (p, i) => (p.gape > (PARTED[id] ?? SHUT) || Math.abs(p.smile) > (PARTED[id] ? 6 : SMILE) || Math.abs(p.off) > TURN) && `${id} ${i} gape ${p.gape} smile ${p.smile} off ${p.off}`))
check(!bad, "reference mouths are shut, unsmiling and near frontal", bad || `known exception: ${Object.keys(PARTED)}, lips slightly parted`)
if (fs.existsSync(CROPS) && IDS.every(id => photos(id).length)) check(JSON.stringify(targets()) === JSON.stringify(T), "targets.json matches the pictures")
else console.log("skip targets.json against the pictures: ref/crops is not here")

const b = await launch()
try {
  // Settings.
  let p = await b.open("/heads.html?names=0&still=1")
  await p.until(`document.title === "ready"`)
  const { rest, tris } = await p.run(`import("/src/heads/data.ts").then(async d => { const { meshHead } = await import("/src/heads/index.ts"); return { rest: Object.fromEntries(Object.entries(d.HEADS).map(([id, h]) => [id, [h.face.gape, h.face.smile]])), tris: Object.fromEntries(Object.keys(d.HEADS).map(id => [id, meshHead(id).tris])) } })`)
  await p.close()
  const open = list(ALL, id => (rest[id][0] !== 0 || Math.abs(rest[id][1]) > 2) && `${id} gape ${rest[id][0]} smile ${rest[id][1]}`)
  check(!open && Object.keys(rest).length === ALL.length, "mouths are set shut and level at rest", open)
  const most = Math.max(...Object.values(tris))
  check(most <= TRIS, "a head stays light", `at most ${most} of ${TRIS} triangles`)

  // Renders.
  const [one, two, clench] = [await b.faces(path.join(dir, "rest.png")), await b.faces(path.join(dir, "again.png")), await b.faces(path.join(dir, "effort.png"), 1)]
  check(fs.readFileSync(one).equals(fs.readFileSync(two)), "two runs give the same picture")
  const R = sheet(one), again = sheet(two), E = sheet(clench), missing = ALL.filter(id => !R[id] || !again[id] || !E[id]), M = Object.fromEntries(Object.entries(R).map(([id, r]) => [id, measure(r)]))
  check(!missing.length, "every face is found", missing.join(", "))
  if (!missing.length) {
    const moved = list(ALL, id => JSON.stringify(measure(again[id])) !== JSON.stringify(M[id]) && id)
    check(!moved, "two runs give the same measurements", moved)
    // The detector sees shut lips on a rendered face even when the teeth show, so count
    // the teeth. Clenched faces must have them, or finding none at rest proves nothing.
    const rested = teeth(one, R), bared = teeth(clench, E), some = list(ALL, id => rested[id] > 1 && `${id} ${rested[id].toFixed(1)}%`), none = list(ALL, id => bared[id] < 10 && `${id} ${bared[id].toFixed(1)}%`)
    check(!some, "no teeth show at rest", some || `at most ${Math.max(...Object.values(rested)).toFixed(1)}% of the mouth`)
    check(!none, "teeth show with effort", none || `at least ${Math.min(...Object.values(bared)).toFixed(1)}% of the mouth`)
    console.log("     " + "error, mm".padEnd(9) + FITTED.map(k => k.padStart(8)).join(""))
    for (const id of IDS) {
      const e = FITTED.map(k => gap(T, M, id, k))
      check(e.every(v => v === null || Math.abs(v) <= NEAR), id.padEnd(9) + e.map(v => (v?.toFixed(1) ?? "by eye").padStart(8)).join(""))
    }
  }

  // From the side the lids stand clear of the eyeball: nothing behind the head may
  // show there. A hole is a patch of background that the head encloses; the hair is off, lashes too,
  // as gaps between its locks are no holes.
  const views = [30, 60, 90, 120, -30, -60, -90, -120], leaks = []
  const turned = await Promise.all(views.map(v => b.faces(path.join(dir, `turn${v}.png`), 0, v, true)))
  turned.forEach((f, i) => holes(f).forEach(([id, n]) => leaks.push(`${id} at ${views[i]}: ${n} points`)))
  check(!leaks.length, "no eye can be seen through from the side", leaks.join(", "))

  // Speed, with the match behind the menu, at full size (a slow start makes the game
  // lower its own resolution) and the GPU forced to finish each frame.
  p = await b.open("/")
  await p.until("window.game?.play && document.fonts.status === 'loaded'"); await new Promise(r => setTimeout(r, 3000))
  const { times, size } = await p.run(`(() => { const g = game, r = g.stage.renderer, gl = r.getContext(), px = new Uint8Array(4), t = []; r.setPixelRatio(1); r.setSize(innerWidth, innerHeight, false); for (let i = 0; i < 300; i++) { const a = performance.now(); g.tick(1 / 60); g.stage.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a) } return { times: t.slice(30).sort((a, b) => a - b), size: gl.drawingBufferWidth + " x " + gl.drawingBufferHeight } })()`)
  const at = q => times[Math.floor(times.length * q)]
  check(size === "1168 x 730" && at(0.5) < FRAME && at(0.95) < FRAME, "19 of 20 frames at 1168 x 730 take under 8 ms", `drawn at ${size}, median ${at(0.5).toFixed(1)}, 95% ${at(0.95).toFixed(1)}`)
} finally { await b.close() }
console.log(failed ? `${failed} failed` : "all passed", `(renders in ${dir})`)
process.exitCode = failed ? 1 : 0
