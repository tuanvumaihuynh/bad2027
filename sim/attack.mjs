// What a smash is worth in whole matches, by where it is hit from: points won outright, follow-ups, speeds.
import assert from "node:assert/strict"
import { STROKES } from "../web/src/sim.ts"
import { m, p, o } from "./match.mjs"
const HARD = ["smash", "kill"]
/** Watches matches and counts into `r`. Tell it when one is over. */
export function attacks() {
  const r = { points: 0, total: 0, rallies: [], shots: [], foe: [], stam: [], out: {}, all: {} }
  let hits = 0, last = null, t = 0, pts = 0, was = 0
  const watch = {
    reset() { hits = 0; last = null; pts = 0; was = 0 },
    observe() {
      t += 1/120
      if (m.phase === 1 && was !== 1) r.stam.push([pts, p.stam, p.tank, o.stam, o.tank])
      was = m.phase
      if (m.hits === hits || !m.hits) return
      hits = m.hits; const st = STROKES[m.last_stroke]
      if (m.hitter === 0) {
        r.all[st] = (r.all[st] || 0) + 1; if (!m.land_in) r.out[st] = (r.out[st] || 0) + 1
        if (last) last.next = st
        last = null
        if (st === "smash") { last = { z: p.cz, y: p.cy, v: m.last_speed*3.6, hop: p.y > .05, t, q: m.last_quality, wide: Math.abs(m.land_x), inn: m.land_in > .5, fly: m.land_t, stam: p.stam, won: 0, failed: 0 }; r.shots.push(last) }
      } else {
        if (HARD.includes(st)) r.foe.push(m.last_speed*3.6)
        if (last && !last.reply) { last.reply = st; last.met = t - last.t; last.lands = m.land_z }
      }
    },
    point() { if (last && !last.reply) last.won = +(m.winner === 0); else if (last?.reply && !last.next && m.hitter === 1 && !m.land_in) last.failed = 1; last = null; pts++; r.total++; r.points += m.winner === 0; r.rallies.push(m.rally) },
  }
  return { r, ...watch, over() { r.stam.push([99, p.stam, p.tank, o.stam, o.tank]) } }
}
const mid = (a, q = .5) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(q*(a.length - 1))] : NaN, share = (a, f) => a.length ? a.filter(f).length/a.length : NaN, pc = v => (Number.isNaN(v) ? "-" : Math.round(100*v) + "%").padStart(4)
const again = a => share(a.filter(s => !s.won && !s.failed), s => HARD.includes(s.next))
// Bounds with room for luck. `won` is a smash the computer never touches.
const WON = { midcourt: [[.58, .88], [.38, .66], [.28, .55]], "the back": [[.1, .32], [.05, .22], [.02, .17]] }
/** Prints what was counted and holds it to the plan. `strict` is for the ordinary user, whose smashes set the scale. */
export function judge(r, level, strict, stamina) {
  const good = r.shots.filter(s => s.inn && s.q > .75), from = { midcourt: good.filter(s => s.z < 4.7), between: good.filter(s => s.z >= 4.7 && s.z < 5.4), "the back": good.filter(s => s.z >= 5.4) }
  const row = a => `n ${String(a.length).padStart(4)} won ${pc(share(a, s => s.won))}, with failed replies ${pc(share(a, s => s.won || s.failed))}, else smashed again ${pc(again(a))}, ${mid(a.map(s => s.v)).toFixed(0)} km/h, met after ${mid(a.filter(s => s.met).map(s => s.met)).toFixed(2)} s`
  console.log(`   rally ${mid(r.rallies)} p90 ${mid(r.rallies, .9)} longest ${mid(r.rallies, 1)}`)
  for (const [name, a] of [["all smashes", r.shots], ["good, midcourt", from.midcourt], ["good, 4.7-5.4 m", from.between], ["good, back", from["the back"]], ["good, jump", good.filter(s => s.hop)], ["good", good]]) if (a.length) console.log("  ", name.padEnd(15), row(a))
  const mix = {}; for (const s of good) if (s.reply) mix[s.reply] = (mix[s.reply] || 0) + 1
  console.log("   replies", JSON.stringify(mix), "| its smashes", mid(r.foe).toFixed(0), "km/h, p90", mid(r.foe, .9).toFixed(0), "| out", Object.entries(r.all).map(([k, v]) => `${k} ${pc((r.out[k] || 0)/v)}`).join(" "))
  if (stamina) for (const k of [0, 5, 10, 15, 20, 99]) { const a = r.stam.filter(s => s[0] === k); console.log("   stamina of both", k === 99 ? "at the end" : `after ${k} points`, [1, 2, 3, 4].map(i => mid(a.map(s => s[i])).toFixed(2)).join(" ")) }
  assert(mid(r.foe) > 176 && mid(r.foe) < 196, "the computer's own smashes must keep their speed")
  if (r.total < 1000) return
  if (strict) for (const at in WON) { const [lo, hi] = WON[at][level], w = share(from[at], s => s.won); assert(w >= lo && w <= hi, `a good smash from ${at} wins ${pc(w)} at level ${level}`) }
  assert(again(good) > .29 && again(good) < .5, `${pc(again(good))} of the good smashes that come back are followed by another`)
  assert(mid(r.rallies) >= 5 && mid(r.rallies) <= 12 && mid(r.rallies, 1) < 160, "rallies are neither over at once nor endless")
}
