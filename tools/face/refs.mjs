// Measures the resting pictures in ref/crops and writes targets.json: numbers
// only, so faces can be fitted and checked without the pictures.
import fs from "node:fs"
import { largest, measure, photos, IDS, TARGETS } from "./measure.mjs"
export function targets() {
  return Object.fromEntries(IDS.map(id => {
    const ms = photos(id).map(f => { const r = largest(f); if (!r) throw new Error(`${f}: no face found`); return measure(r) })
    if (!ms.length) throw new Error(`no resting picture of ${id} in ref/crops`)
    const pictures = ms.map(m => ({ gape: +m.gape.toFixed(1), smile: +m.smile.toFixed(1), off: +m.off.toFixed(1) }))
    for (const m of ms) if (Math.abs(m.off) > 6) m.w0 = m.w1 = m.w2 = m.w3 = m.w4 = NaN // a turned head hides one cheek
    return [id, { pictures, face: Object.fromEntries(Object.keys(ms[0]).map(k => { const v = ms.map(m => m[k]).filter(Number.isFinite); return [k, v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null] })) }]
  }))
}
if (process.argv[1].endsWith("refs.mjs")) fs.writeFileSync(TARGETS, JSON.stringify(targets(), null, 1) + "\n")
