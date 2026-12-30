// Packs the CC0 mannequin into one small GLB without its animation clips.
import { readFileSync, writeFileSync } from "node:fs"
const [, , gltf, bin, out] = process.argv
const d = JSON.parse(readFileSync(gltf, "utf8")), raw = readFileSync(bin)
delete d.animations
const used = new Set()
for (const m of d.meshes) for (const p of m.primitives) { Object.values(p.attributes).forEach(a => used.add(a)); used.add(p.indices) }
for (const s of d.skins) used.add(s.inverseBindMatrices)
const accessors = [], views = [], chunks = [], map = new Map(); let off = 0
for (const i of used) {
  const a = { ...d.accessors[i] }, v = d.bufferViews[a.bufferView]
  const data = raw.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pad = (4 - data.length % 4) % 4
  views.push({ ...v, buffer: 0, byteOffset: off }); chunks.push(data, Buffer.alloc(pad)); off += data.length + pad
  a.bufferView = views.length - 1; map.set(i, accessors.push(a) - 1)
}
for (const m of d.meshes) for (const p of m.primitives) { for (const k in p.attributes) p.attributes[k] = map.get(p.attributes[k]); p.indices = map.get(p.indices) }
for (const s of d.skins) s.inverseBindMatrices = map.get(s.inverseBindMatrices)
Object.assign(d, { accessors, bufferViews: views, buffers: [{ byteLength: off }] })
let json = Buffer.from(JSON.stringify(d)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)])
const head = (n, t) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.writeUInt32LE(t, 4); return b }
const top = Buffer.alloc(12); top.write("glTF"); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + json.length + off, 8)
writeFileSync(out, Buffer.concat([top, head(json.length, 0x4e4f534a), json, head(off, 0x004e4942), ...chunks]))
