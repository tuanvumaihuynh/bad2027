import { STROKES } from "../web/src/sim.ts"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { sim, play, m, p, o, setP, setM, setS } from "./match.mjs"
import { usual } from "./usual.mjs"
const SMASH = 64, DROP = 32, CLEAR = 16
// One clean smash by the user at the computer waiting at its base.
export function smashes(level, wide, n = 400, habit = 0, len = 0) {
  let seed = 77; const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
  let met = 0, back = 0, inn = 0, x0 = 0; const st = {}
  const ids = PLAYER_IDS.filter(i => PLAYERS[i].sex === "m")
  for (let k = 0; k < n; k++) {
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, style: 0, target: 11, need: 1 }); sim.player(1, PLAYERS[ids[k % ids.length]])
    const x = (rnd()*2 - 1)*1.8, z = 3.8 + 1.6*rnd(), s = rnd() < .5 ? -1 : 1
    setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 8, timer: 0, habit_x: habit*s, habit_s: habit })
    setS({ x, y: 2.6, z, vx: 0, vy: 0, vz: 0 })
    setP(0, { x: x - .15, z: z + .38, y: 0, cx: x, cy: 2.6, cz: z, stroke: 5, lead: .12, t: 0, hit: 0, quality: .85 + .15*rnd(), charge: 1, aim_x: s*wide/2.8, aim_z: len })
    setP(1, { x: (rnd() - .5)*.7, z: -3.45 + (rnd() - .5)*.4 })
    const h = m.hits; let c = false
    while (m.phase === 1 && (m.hits < h + 2)) { sim.step(0); if (!c && m.hits === h + 1) { c = true; inn += m.land_in; x0 += Math.abs(m.land_x) } }
    if (m.hits >= h + 2) { met++; const q = STROKES[m.last_stroke]; st[q] = (st[q] || 0) + 1; back += m.land_in }
  }
  return `in ${(inn/n*100).toFixed(0)}% at ${(x0/n).toFixed(2)} | met ${(met/n*100).toFixed(0)}% back ${(back/n*100).toFixed(0)}% ${JSON.stringify(st)}`
}
// The usual user, but every smash goes for a side line.
export function liner(seed, at = 2.25) {
  const base = usual(seed); let side = 1, hits = -1
  return () => { let k = base(); if (hits !== m.hits) { hits = m.hits; side = (seed + hits*7) % 3 ? -Math.sign(o.x || 1) : Math.sign(o.x || 1) }
    if (m.shot === 5 && m.lock && !m.stale && (k & (SMASH | 15))) { k &= ~15; k |= m.mark_x < side*at - .12 ? 2 : m.mark_x > side*at + .12 ? 1 : 0 } return k }
}
export function match(level, n, who) {
  const ids = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), mix = {}, r = { sm: 0, won: 0 }; let wins = 0, hits = 0, last = false, pts = 0, w = 0, len = 0
  const st = { reset() { hits = 0 }, observe() { if (m.hits !== hits && m.hits) { hits = m.hits; const q = STROKES[m.last_stroke]; if (m.hitter === 1) { if (!m.served) mix[q] = (mix[q] || 0) + 1; last = false } else { last = q === "smash"; r.sm += last } } }, point() { if (last && m.winner === 0) r.won++; last = false; pts++; w += m.winner === 0; len += m.rally } }
  for (let g = 0; g < n; g++) wins += play(87 + 47*g, level, who(325 + 123*g), [ids[g % ids.length], ids[(g*3 + 1 + Math.floor(g/8)) % ids.length]], st)
  const t = Object.values(mix).reduce((a, b) => a + b)
  return `wins ${wins}/${n} points ${(w/pts*100).toFixed(0)}% rally ${(len/pts).toFixed(1)} | smash ${(r.won/r.sm*100).toFixed(0)}% win outright of ${r.sm} | ` + Object.entries(mix).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v/t*100).toFixed(0)}`).join(" ")
}
if (import.meta.main) for (const level of process.argv[2] ? [+process.argv[2]] : [0, 1, 2]) {
  for (const w of [0, 1.2, 1.8, 2.2, 2.4]) console.log(level, "smash aimed at", w, smashes(level, w), "| habit .8:", smashes(level, w, 400, .8))
  console.log(level, "usual", match(level, 100, usual)); console.log(level, "liner", match(level, 100, liner))
}
