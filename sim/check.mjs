// Plays the practice court with key input only and reports how each feed goes.
// Usage: node sim/check.mjs
import { readFile } from "node:fs/promises"
import { FLATS, pace as paceOf, SKILL, SMASHES } from "../web/src/sim.ts"
const src = await readFile(new URL("src/main.blood", import.meta.url), "utf8"), bytes = await readFile(new URL("../web/public/sim.wasm", import.meta.url))
const fields = n => [...src.match(new RegExp(`pub struct ${n} \\{([\\s\\S]*?)\\n\\}`))[1].replace(/\/\/.*$/gm, "").matchAll(/(\w+): ([\w.]+)/g)].map(m => [m[1], m[2]])
const P = fields("Player").map(f => f[0]), names = fields("Match").flatMap(([n, t]) => t === "shuttle.Body" ? ["x", "y", "z", "vx", "vy", "vz"].map(k => "s." + k) : t === "Player" ? P.map(k => n + "." + k) : [n]), at = Object.fromEntries(names.map((n, i) => [n, i]))
const KINDS = ["mixed", "high", "short", "flat", "smash", "backhand"]
// react: seconds before moving. off: release error in seconds, on average and spread.
// aim: where across the court it aims, in metres (the side line is at 2.59).
const WHO = {
  exact: { react: 0.12, off: 0, spread: 0, aim: 2 }, human: { react: 0.22, off: 0, spread: 0.12, aim: 2 }, "late start": { react: 0.6, off: 0, spread: 0.08, aim: 2 },
  greedy: { react: 0.22, off: 0, spread: 0.12, aim: 2.8 }, early: { react: 0.2, off: 0.13, spread: 0, aim: 2 }, late: { react: 0.2, off: -0.09, spread: 0, aim: 2 }, still: { react: 9, off: 0, spread: 0, aim: 2 },
}
const pct = (a, b) => (b ? Math.round(a / b * 100) + "%" : "-").padStart(5)
console.log("".padEnd(20) + " fed  back backhand  in  out  net  | overhead bh  km/h fh/bh smash | miss m | placed | spot jump")
for (const [name, w] of Object.entries(WHO)) for (let kind = 1; kind < 6; kind++) {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const { exports: e } = (await WebAssembly.instantiate(bytes, {})).instance; e.__wasm_call_ctors?.()
  if (e.sim_size() !== names.length * 8) throw new Error("layout")
  const ptr = e.blood_alloc(e.sim_size(), 16) >>> 0, v = new Float64Array(e.memory.buffer, ptr, names.length), G = n => v[at[n]]
  e.sim_init(ptr, 5, SKILL[0], 11, 1)
  let hits = 0, lands = 0, fed = 0, back = 0, bh = 0, over = 0, inn = 0, out = 0, net = 0, miss = 0, fit = 0, react = 0, err = 0, aim = 2, spot = null, side = 0, jump = 0, done = false, bad = 0
  const pace = [[], []]
  for (let i = 0; i < 120 * 200; i++) {
    let key = 0; const x = G("p0.x"), z = G("p0.z")
    if (G("hits") > hits) { hits = G("hits"); done = false; spot = null
      if (G("hitter") === 1) { fed++; react = w.react; err = w.off + (rnd() + rnd() - 1) * w.spread; aim = rnd() < 0.5 ? -w.aim : w.aim }
      else { back++; fit += 1 - G("p0.err"); const b = G("p0.backhand"); bh += b; if (b && G("p0.cy") > 1.75) over++; if (G("last_stroke") === 5) pace[b].push(G("last_speed") * 3.6) } }
    react -= 1 / 120
    // Go back to the middle after a shot.
    if (G("hitter") === 0 && w.react < 5) { if (x > .15) key |= 1; if (x < -.15) key |= 2; if (z > 3.55) key |= 4; if (z < 3.25) key |= 8 }
    if (G("phase") === 1 && G("hitter") === 1 && G("cue") < 8) {
      const sx = G("spot_x"), sz = G("spot_z")
      if (spot && side === G("side")) jump = Math.max(jump, Math.hypot(sx - spot[0], sz - spot[1])); spot = [sx, sz]; side = G("side")
      if (G("lock") < 0.5 && react < 0) { if (sx < x - .12) key |= 1; if (sx > x + .12) key |= 2; if (sz < z - .12) key |= 4; if (sz > z + .12) key |= 8 }
      const b = kind === 1 || kind === 4 && 0 || kind === 5 ? (G("p0.cy") > 1.75 ? 64 : 16) : kind === 2 ? 32 : 16
      if (!done && (react < 0 || w.react > 5)) { if (G("cue") > err) key |= b; else done = true
        if (G("lock") > 0.5 && i % 4) { const d = aim - G("mark_x"); if (d < -0.1) key |= 1; if (d > 0.1) key |= 2 } }
    }
    e.sim_feed(ptr, key, kind, 0, paceOf(0, kind === FLATS ? FLATS : SMASHES))
    if (v.some(a => !Number.isFinite(a))) bad++
    if (G("lands") > lands) { lands = G("lands"); if (G("hitter") === 0) { if (G("land_in")) inn++; else if (G("land_z") > -0.3) net++; else out++; miss += Math.abs(G("land_x") - aim) } }
  }
  if (bad) throw Error("nonfinite practice state")
  const avg = a => a.length ? Math.round(a.reduce((p, c) => p + c, 0) / a.length) : "-"
  console.log(name.padEnd(11) + KINDS[kind].padEnd(9), String(fed).padStart(4), pct(back, fed), pct(bh, back), pct(inn, back), pct(out, back), pct(net, back), " |", pct(over, back), "     ", `${avg(pace[0])}/${avg(pace[1])}`.padEnd(9), "|", back ? (miss / back).toFixed(2) : "   -", "|", back ? (fit / back).toFixed(2) : "   -", "|", jump.toFixed(2), bad ? "BAD " + bad : "")
}
