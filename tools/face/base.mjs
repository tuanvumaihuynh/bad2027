// Bakes web/public/models/head.bin from MakeHuman's base mesh and shape targets (CC0):
//   git clone --depth 1 https://github.com/makehumancommunity/makehuman
//   node tools/face/base.mjs makehuman/makehuman/data
// The head is cut off at the neck, hidden faces are dropped, and each shape change
// is kept as small whole numbers for one half of the face: the other half mirrors it.
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"

const data = process.argv[2], out = new URL("../../web/public/models/head.bin", import.meta.url).pathname
if (!data) throw new Error("where is MakeHuman's data folder?")
const V = [], F = []
{ let g = ""
  for (const line of fs.readFileSync(path.join(data, "3dobjs/base.obj"), "utf8").split("\n")) {
    const s = line.trim().split(/\s+/)
    if (s[0] === "v") V.push(s.slice(1, 4).map(Number)); else if (s[0] === "g") g = s[1]
    else if (s[0] === "f") F.push({ g, v: s.slice(1).map(x => parseInt(x) - 1) })
  } }
const N = V.length, zero = () => new Float64Array(N * 3)
const read = name => { const d = zero(); for (const l of fs.readFileSync(path.join(data, "targets", name + ".target"), "utf8").split("\n")) { const s = l.trim().split(/\s+/); if (s.length === 4 && s[0] !== "#") for (let c = 0; c < 3; c++) d[s[0] * 3 + c] = +s[c + 1] } return d }
const sum = (...parts) => { const d = zero(); for (const [k, p] of parts) for (let i = 0; i < d.length; i++) d[i] += k * p[i]; return d }
const members = g => [...new Set(F.filter(f => f.g === g).flatMap(f => f.v))]

// Whole people, each moved so that the point between the eyes stays where it is.
const eyes = [...members("joint-l-eye"), ...members("joint-r-eye")]
const pinned = d => { for (let c = 0; c < 3; c++) { const m = eyes.reduce((s, v) => s + d[v * 3 + c], 0) / eyes.length; for (let i = c; i < d.length; i += 3) d[i] -= m } return d }
const flatV = Float64Array.from(V.flat()), person = (race, sex, age = "young", muscle = "averagemuscle", weight = "averageweight") => pinned(sum([1, flatV], [1, read(`macrodetails/${race}-${sex}-${age}`)], [1, read(`macrodetails/universal-${sex}-${age}-${muscle}-${weight}`)]))
const woman = person("asian", "female"), man = person("asian", "male"), base = sum([0.5, woman], [0.5, man])
const both = f => sum(...["female", "male"].flatMap(s => [[0.5, f(s)], [-0.5, person("asian", s)]]))

// Every change has a name, and a shape for below (-) and for above (+) zero.
const T = { "sex-": sum([1, woman], [-1, base]), "sex+": sum([1, man], [-1, base]) }
T["west+"] = both(s => person("caucasian", s)); T["africa+"] = both(s => person("african", s)); T["age+"] = both(s => person("asian", s, "old"))
T["weight-"] = both(s => person("asian", s, "young", "averagemuscle", "minweight")); T["weight+"] = both(s => person("asian", s, "young", "averagemuscle", "maxweight"))
T["muscle-"] = both(s => person("asian", s, "young", "minmuscle")); T["muscle+"] = both(s => person("asian", s, "young", "maxmuscle"))
const WAYS = [["decr", "incr"], ["down", "up"], ["backward", "forward"], ["in", "out"], ["concave", "convex"], ["compress", "uncompress"]]
for (const dir of ["head", "eyes", "nose", "mouth", "chin", "cheek", "ears", "forehead", "neck", "eyebrows"]) for (const file of fs.readdirSync(path.join(data, "targets", dir)).sort()) {
  if (!file.endsWith(".target") || file.startsWith("r-")) continue
  const name = file.slice(0, -7), way = WAYS.find(w => w.some(x => name.endsWith("-" + x))), up = way && name.endsWith("-" + way[1])
  if (/^(head|nose|mouth|neck)-trans-(in|out)$|^head-(angle|trans)|^neck-(trans|scale-vert)/.test(name)) continue // lopsided, or it only moves the head
  const left = name.startsWith("l-"), key = (left ? name.slice(2) : name).replace(way ? new RegExp(`-(${way.join("|")})$`) : /$^/, "")
  T[key + (way && !up ? "-" : "+")] = left ? sum([1, read(`${dir}/${name}`)], [1, read(`${dir}/r-${name.slice(2)}`)]) : read(`${dir}/${name}`)
}
const unit = n => read(`expression/units/asian/${n}`)
T["shut+"] = sum([1, unit("eye-left-closure")], [1, unit("eye-right-closure")])
T["slit+"] = sum([1, unit("eye-left-slit")], [1, unit("eye-right-slit")])
T["grin+"] = unit("mouth-corner-puller"); T["open+"] = unit("mouth-open"); T["part+"] = unit("mouth-part-later")

// Millimetres, the eyes' middle at (0, 22, 62) as in sculpt.ts.
const SCALE = 108, EYE = [0, 22, 62], mid = [0, 1, 2].map(c => eyes.reduce((s, v) => s + base[v * 3 + c], 0) / eyes.length)
const P = i => [0, 1, 2].map(c => (base[i * 3 + c] - mid[c]) * SCALE + EYE[c])
// Points of the new mesh are mixes of old ones: [[vertex, share]...]. Cut off the chest along a slope, and the shoulders around the neck.
const pts = [], known = new Map(), point = mixOf => { const k = mixOf.map(([v, w]) => v + ":" + w.toFixed(4)).sort().join(); if (!known.has(k)) { known.set(k, pts.length); pts.push(mixOf) } return known.get(k) }
const cutAt = p => Math.min(p[1] + 158 + 0.32 * p[2], p[1] > -60 ? 99 : 74 - Math.hypot(p[0], Math.min(0, p[2] + 25))), depth = new Map(), side = v => { if (!depth.has(v)) depth.set(v, cutAt(P(v))); return depth.get(v) }
const faces = []
for (const f of F) {
  const kind = { body: 0, "helper-upper-teeth": 2, "helper-lower-teeth": 3 }[f.g]
  if (kind === undefined || f.v.every(v => side(v) < 0)) continue
  const poly = []
  f.v.forEach((a, i) => { const b = f.v[(i + 1) % f.v.length], da = side(a), db = side(b); if (da >= 0) poly.push(point([[a, 1]])); if (da >= 0 !== db >= 0) { const t = da / (da - db), [u, w, s] = a < b ? [a, b, t] : [b, a, 1 - t]; poly.push(point([[u, 1 - s], [w, s]])) } })
  faces.push({ kind, v: poly })
}
const blend = (d, mixOf, c) => mixOf.reduce((s, [v, w]) => s + w * d[v * 3 + c], 0)
const pos = pts.map(m => [0, 1, 2].map(c => (blend(base, m, c) - mid[c]) * SCALE + EYE[c]))

// How open each point is to the light: seen from many sides with a depth buffer.
const blockers = [...faces.map(f => f.v.map(i => pos[i])), ...F.filter(f => /^helper-[lr]-eye$/.test(f.g)).map(f => f.v.map(P))]
const normals = pos.map(() => [0, 0, 0])
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l) }
for (const f of faces) { const n = cross(sub(pos[f.v[2]], pos[f.v[0]]), sub(pos[f.v[3] ?? f.v[1]], pos[f.v[1]])); for (const i of f.v) normals[i] = normals[i].map((x, c) => x + n[c]) }
const open = new Float64Array(pos.length), full = new Float64Array(pos.length), seen = new Uint8Array(pos.length), R = 700, VIEWS = 260
for (let k = 0; k < VIEWS; k++) {
  const y = 1 - (k + 0.5) / VIEWS * 2, a = k * 2.399963, r = Math.sqrt(1 - y * y), d = [Math.cos(a) * r, y, Math.sin(a) * r], u = norm(cross(Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), w = cross(d, u)
  const buf = new Float32Array(R * R).fill(-1e9), proj = p => [(dot(p, u) + 175) * 2, (dot(p, w) + 175) * 2, dot(p, d)]
  for (const poly of blockers) { const q = poly.map(proj); for (let t = 1; t + 1 < q.length; t++) {
    const [A, B, C] = [q[0], q[t], q[t + 1]], area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(area) < 1e-9) continue
    for (let yy = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); yy <= Math.min(R - 1, Math.max(A[1], B[1], C[1])); yy++) for (let xx = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); xx <= Math.min(R - 1, Math.max(A[0], B[0], C[0])); xx++) {
      const s = ((B[0] - xx) * (C[1] - yy) - (B[1] - yy) * (C[0] - xx)) / area, t2 = ((C[0] - xx) * (A[1] - yy) - (C[1] - yy) * (A[0] - xx)) / area, v = 1 - s - t2
      if (s < 0 || t2 < 0 || v < 0) continue
      const z = s * A[2] + t2 * B[2] + v * C[2]; if (z > buf[yy * R + xx]) buf[yy * R + xx] = z
    } } }
  pos.forEach((p, i) => { const n = norm(normals[i]), c = dot(n, d); if (c <= 0) return; const q = proj(p.map((x, j) => x + n[j] * 0.6)), xx = Math.round(q[0]), yy = Math.round(q[1]), clear = xx < 0 || yy < 0 || xx >= R || yy >= R || buf[yy * R + xx] < q[2] + 0.7; full[i] += c; if (clear) { open[i] += c; seen[i] = 1 } })
}
// The mirror image of each point, found on the untouched mesh, where no two points meet.
const raw = pts.map(m => [0, 1, 2].map(c => blend(flatV, m, c))), cell = p => p.map(x => Math.round(x * 50)).join(), cells = new Map()
raw.forEach((p, i) => cells.set(cell(p), [...cells.get(cell(p)) ?? [], i]))
const twins = raw.map(p => { let best = -1, near = 0.01; for (const dx of [-0.02, 0, 0.02]) for (const dy of [-0.02, 0, 0.02]) for (const dz of [-0.02, 0, 0.02]) for (const j of cells.get(cell([-p[0] + dx, p[1] + dy, p[2] + dz])) ?? []) { const q = raw[j], d = Math.hypot(q[0] + p[0], q[1] - p[1], q[2] - p[2]); if (d < near) { near = d; best = j } } if (best < 0) throw new Error("no mirror image for " + p); return best })
if (twins.some((j, i) => twins[j] !== i)) throw new Error("the mirror images do not pair up")
// Keep what can be seen and two rows more, which show when the mouth opens or a lid moves.
const keep = Uint8Array.from(seen, (s, i) => s | seen[twins[i]]); for (let n = 0; n < 2; n++) { const now = Uint8Array.from(keep); for (const f of faces) if (f.v.some(i => now[i])) for (const i of f.v) keep[i] = 1 }
const kept = faces.filter(f => f.kind || f.v.every(i => keep[i]))

// Points in order: the middle, one side, then that side's mirror image.
const used = [...new Set(kept.flatMap(f => f.v))]
const middle = [], right = [], left = []
for (const i of used) { if (twins[i] === i) middle.push(i); else if (raw[i][0] > 0) { right.push(i); left.push(twins[i]) } }
const order = [...middle, ...right, ...left], half = middle.length + right.length, slot = new Map(order.map((v, i) => [v, i]))
if (slot.size !== used.length) throw new Error(`mirrored ${slot.size} of ${used.length}`)
const pair = i => i < middle.length ? i : i + right.length // the twin's slot
const even = d => { const q = new Float64Array(half * 3); for (let i = 0; i < half; i++) for (let c = 0; c < 3; c++) q[i * 3 + c] = (blend(d, pts[order[i]], c) + (c ? 1 : -1) * blend(d, pts[order[pair(i)]], c)) / 2 * SCALE; return q }

// Where each point lies on the common face that the skin is painted on: the lids, lips
// and nose of this mesh are laid on the lines that paint.ts draws them along.
const C = { eyeX: 31, eyeW: 14.5, slant: 1.2, lidUp: 5.5, lidLo: 3.4, mouthW: 25, upH: 5.5, loH: 7.5 }
const lid = (u, top) => { const s = 22 + C.slant * u, k = 1 - u * u; return top ? s + C.lidUp * (1 - Math.abs(u + 0.12 * k) ** 2.3) : s - C.lidLo * (1 - Math.abs(u - 0.15 * k) ** 2.2) }
const anchors = [], pin = (v, x, y) => { const p = P(v); anchors.push([p, [x - p[0], y - p[1]]]); if (x > 0.01) anchors.push([[-p[0], p[1], p[2]], [p[0] - x, y - p[1]]]) }
{ const inner = P(13363)[0], outer = P(6808)[0], u = v => (P(v)[0] - inner) / (outer - inner) * 2 - 1
  for (const v of [6844, 6841, 6838, 6785, 6784, 6790, 6793, 6796]) pin(v, C.eyeX + C.eyeW * u(v), lid(u(v), true) + 0.1)
  for (const v of [13361, 13362, 13367, 13368, 13370, 13372, 13373, 6814]) pin(v, C.eyeX + C.eyeW * u(v), lid(u(v), false) - 0.1)
  pin(13363, C.eyeX - C.eyeW, 22 - C.slant); pin(6808, C.eyeX + C.eyeW, 22 + C.slant)
  const w = P(7186)[0], lip = (v, top) => { const x = P(v)[0] / w * C.mouthW, k = Math.max(0, 1 - (x / C.mouthW) ** 2); pin(v, x, -36 + (top ? C.upH * (k ** 0.75 * 0.9 + k * (0.13 * Math.exp(-(((x - 4.5) / 4) ** 2)) - 0.1 * Math.exp(-x * x / 6.8))) : -C.loH * k ** 0.62)) }
  for (const v of [455, 7214, 7210, 7215, 7169, 11956, 7170, 7171]) lip(v, true)
  for (const v of [492, 7241, 7235, 7166, 7165, 7164]) lip(v, false)
  for (const v of [537, 7282, 7283, 7276, 7277, 7278, 7269]) pin(v, P(v)[0] / w * C.mouthW, -36)
  pin(7186, C.mouthW, -36) }
const top = (y0, y1) => used.filter(i => pts[i].length === 1 && Math.abs(pos[i][0]) < 0.06 && pos[i][1] > y0 && pos[i][1] < y1 && seen[i]).map(i => pts[i][0][0])
const nose = top(-40, 15).sort((a, b) => P(b)[2] - P(a)[2])[0], chin = top(-110, -62).sort((a, b) => (P(b)[2] - P(b)[1]) - (P(a)[2] - P(a)[1]))[0]
const wing = used.filter(i => pts[i].length === 1 && seen[i] && pos[i][1] < P(nose)[1] + 3 && pos[i][1] > P(nose)[1] - 14 && pos[i][2] > 62 && pos[i][0] > 8 && pos[i][0] < 24).sort((a, b) => (pos[b][0] + pos[b][2] * 0.3) - (pos[a][0] + pos[a][2] * 0.3))[0]
pin(nose, 0, -7.5); pin(317, 0, -16); pin(chin, 0, -70); pin(pts[wing][0][0], 17, -10)
for (const v of top(40, 130)) pin(v, 0, P(v)[1])
for (const v of [6997, 6998]) pin(v, P(v)[0], 40)
const ker = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = anchors.length
const solve = (A, b) => { const m = A.map((r, i) => [...r, ...b[i]]), k = m.length; for (let i = 0; i < k; i++) { let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j; [m[i], m[p]] = [m[p], m[i]]; for (let j = 0; j < k; j++) if (j !== i) { const f = m[j][i] / m[i][i]; if (f) for (let c = i; c < m[i].length; c++) m[j][c] -= f * m[i][c] } } return m.map((r, i) => r.slice(k).map(x => x / r[i])) }
const coef = solve([...anchors.map(([p]) => [...anchors.map(([q]) => ker(p, q)), 1, ...p]), ...[0, 1, 2, 3].map(r => [...anchors.map(([q]) => r ? q[r - 1] : 1), 0, 0, 0, 0])], [...anchors.map(([, d]) => d), ...[0, 1, 2, 3].map(() => [0, 0])])
const rest = new Float64Array(half * 3)
for (let i = 0; i < half; i++) { const p = pos[order[i]], row = [...anchors.map(([q]) => ker(p, q)), 1, ...p]; for (const c of [0, 1]) rest[i * 3 + c] = p[c] + row.reduce((s, x, j) => s + x * coef[j][c], 0); rest[i * 3 + 2] = p[2]; if (i < middle.length) rest[i * 3] = 0 }

// The ears: what stands off the side of the head, by the change that only folds ears out.
const ear = even(T["ear-wing+"]), earMost = ear.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
// Pack: a JSON table, then whole numbers.
const parts = [], table = { points: order.length, middle: middle.length, half, units: {}, changes: [], faces: 0 }
const put = a => parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength))
const ints = (q, name, per) => { table.units[name] = per; put(Int16Array.from(q, x => Math.round(x / per))) }
ints(even(sum([1, base])).map((x, i) => x + (i % 3 === 1 ? EYE[1] - mid[1] * SCALE : i % 3 === 2 ? EYE[2] - mid[2] * SCALE : 0)), "base", 0.01); ints(rest, "rest", 0.02)
const sockets = ["l", "r"].map(s => members(`helper-${s}-eye`)), ball = d => [0, 1, 2].map(c => { const avg = s => s.reduce((t, v) => t + d[v * 3 + c], 0) / s.length; return (avg(sockets[0]) + (c ? 1 : -1) * avg(sockets[1])) / 2 * SCALE }), eyeR = sockets[0].reduce((s, v) => Math.max(s, P(v)[1]), -1e9)
table.eye = ball(base).map((x, c) => +(x + (c ? EYE[c] - mid[c] * SCALE : 0)).toFixed(2)); table.eyeR = +(eyeR - table.eye[1]).toFixed(2)
const kinds = new Uint8Array(half * 3)
const teeth = new Map(kept.filter(f => f.kind).flatMap(f => f.v.map(v => [slot.get(v), f.kind])))
order.forEach((v, i) => { if (pts[v].length > 1) teeth.set(i, 1) }) // the cut through the neck
for (let i = 0; i < half; i++) { kinds[i * 3] = Math.round(255 * open[order[i]] / (full[order[i]] || 1)); kinds[i * 3 + 1] = teeth.get(i) ?? 0; kinds[i * 3 + 2] = Math.min(255, Math.round(255 * Math.hypot(ear[i * 3], ear[i * 3 + 1], ear[i * 3 + 2]) / earMost)) }
const changes = Object.entries(T).map(([name, d]) => { const q = even(d), at = []; let most = 0; for (let i = 0; i < half; i++) { const s = Math.max(Math.abs(q[i * 3]), Math.abs(q[i * 3 + 1]), Math.abs(q[i * 3 + 2])); if (s > 0.04) { at.push(i); most = Math.max(most, s) } } return { name, q, at, most, eye: ball(d).map(x => +x.toFixed(3)) } }).filter(c => c.at.length)
const lists = [], deltas = []
for (const c of changes) { table.changes.push([c.name, c.at.length, +(c.most / 127).toFixed(5), ...c.eye]); let last = 0; for (const i of c.at) { lists.push(i - last); last = i } for (const i of c.at) for (let k = 0; k < 3; k++) deltas.push(Math.round(c.q[i * 3 + k] / c.most * 127)) }
const tris = []; for (const f of kept) for (let t = 1; t + 1 < f.v.length; t++) tris.push(slot.get(f.v[0]), slot.get(f.v[t]), slot.get(f.v[t + 1]))
table.faces = tris.length / 3; table.steps = lists.length
put(Uint16Array.from(tris)); put(Uint16Array.from(lists)); put(kinds); put(Int8Array.from(deltas))
const marks = { lidUp: [13369, 13371, 13359, 13352, 13353, 13358, 13357, 13356], lidLow: [13360, 13361, 13362, 13367, 13368, 13370, 13372, 13373], inner: 13363, outer: 13375, lipUp: 455, lipLow: 492, corner: 7186, seam: 537, nose, wing: pts[wing][0][0], chin, under: 317, brow: top(38, 48)[0], upper: [7210, 7169, 7170], lower: [7241, 7166, 7164] }
const slotOf = v => slot.get(known.get(`${v}:1.0000`)); table.marks = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, Array.isArray(v) ? v.map(slotOf) : slotOf(v)]))
let head = Buffer.from(JSON.stringify(table)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length + 4) % 4) % 4, " ")]); const size = Buffer.alloc(4); size.writeUInt32LE(head.length)
const all = Buffer.concat([size, head, ...parts]), zip = zlib.gzipSync(all, { level: 9 })
fs.writeFileSync(out, zip)
console.log(`${order.length} points, ${table.faces} triangles, ${changes.length} changes, ${(all.length / 1024).toFixed(0)} KB, ${(zip.length / 1024).toFixed(0)} KB packed`, JSON.stringify(table.marks), "eye", table.eye, table.eyeR)
