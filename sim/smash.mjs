// What a smash is worth in whole matches, by where it is hit from: points won outright, follow-ups, speeds.
// Two users play: the ordinary one of usual.mjs, and one who also jumps, aims near the lines and defends with timing.
// Usage: node sim/smash.mjs [users, with commas] [matches] [1 to list stamina through a match]
import assert from "node:assert/strict"
import { jobOf, done, pool, total } from "./pool.mjs"
import { usual } from "./usual.mjs"
import { person, smasher } from "./person.mjs"
import { feinter } from "./feints.mjs"
import { play, m, p, o } from "./match.mjs"
import { STROKES } from "../web/src/sim.ts"
import { PLAYERS, PLAYER_IDS } from "../web/src/roster.ts"
const job = jobOf(import.meta.url), MEN = PLAYER_IDS.filter(i => PLAYERS[i].sex === "m"), HARD = ["smash", "kill"], PARTS = 6
const USERS = { usual, person, mixed: feinter(.3), smasher }
function matches({ user, level, n, from }) {
  const r = { wins: 0, n, points: 0, total: 0, rallies: [], shots: [], foe: [], stam: [], out: {}, all: {} }
  let hits = 0, last = null, t = 0, pts = 0, was = 0
  const watch = {
    reset() { hits = 0; last = null; pts = 0; was = 0 },
    observe() {
      t += 1/120
      if (m.phase === 1 && was !== 1) r.stam.push([pts, p.stam, p.tank ?? p.cap, o.stam, o.tank ?? o.cap])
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
    point() { if (last && !last.reply) last.won = +(m.winner === 0); else if (last?.reply && !last.next && m.hitter === 1 && !m.land_in) last.failed = 1; last = null; pts++; r.total++; r.points += m.winner === 0; r.rallies.push(m.rally); r.stam.push([-pts, p.stam, p.tank ?? p.cap, o.stam, o.tank ?? o.cap]) },
  }
  for (let g = from; g < from + n; g++) { r.wins += play(87 + 47*g, level, USERS[user](325 + 123*g), [MEN[g % MEN.length], MEN[(g*3 + 1 + Math.floor(g/8)) % MEN.length]], watch); r.stam.push([99, p.stam, p.tank ?? p.cap, o.stam, o.tank ?? o.cap]) }
  return r
}
const mid = (a, q = .5) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(q*(a.length - 1))] : NaN, share = (a, f) => a.length ? a.filter(f).length/a.length : NaN, pc = v => (Number.isNaN(v) ? "-" : Math.round(100*v) + "%").padStart(4)
const again = a => share(a.filter(s => !s.won && !s.failed), s => HARD.includes(s.next))
// Bounds with room for luck. `won` is a smash the computer never touches.
const WON = { mid: [[.58, .88], [.38, .66], [.28, .55]], back: [[.1, .32], [.05, .22], [.02, .17]] }
if (job) done(matches(job))
else {
  const users = (process.argv[2] || "usual,person").split(","), n = +(process.argv[3] || 96)
  const jobs = users.flatMap(user => [0, 1, 2].flatMap(level => Array.from({ length: PARTS }, (_, i) => ({ user, level, n: n/PARTS, from: i*n/PARTS }))))
  const got = await pool(import.meta.url, jobs)
  for (const user of users) for (const level of [0, 1, 2]) {
    const r = total(got.filter((_, i) => jobs[i].user === user && jobs[i].level === level))
    const good = r.shots.filter(s => s.inn && s.q > .75), from = { mid: good.filter(s => s.z < 4.7), between: good.filter(s => s.z >= 4.7 && s.z < 5.4), back: good.filter(s => s.z >= 5.4) }
    const row = a => `n ${String(a.length).padStart(4)} won ${pc(share(a, s => s.won))}, with failed replies ${pc(share(a, s => s.won || s.failed))}, else smashed again ${pc(again(a))}, ${mid(a.map(s => s.v)).toFixed(0)} km/h, met after ${mid(a.filter(s => s.met).map(s => s.met)).toFixed(2)} s`
    console.log(`${user} ${["Rookie", "Pro", "Ace"][level]} wins ${pc(r.wins/n)} points ${pc(r.points/r.total)} | rally ${mid(r.rallies)} p90 ${mid(r.rallies, .9)} longest ${mid(r.rallies, 1)}`)
    for (const [name, a] of [["all", r.shots], ["good, midcourt", from.mid], ["good, 4.7-5.4 m", from.between], ["good, back", from.back], ["good, jump", good.filter(s => s.hop)], ["good", good]]) if (a.length) console.log("  ", name.padEnd(15), row(a))
    const mix = {}; for (const s of good) if (s.reply) mix[s.reply] = (mix[s.reply] || 0) + 1
    console.log("   replies", JSON.stringify(mix), "| its smashes", mid(r.foe).toFixed(0), "km/h, p90", mid(r.foe, .9).toFixed(0), "| out", Object.entries(r.all).map(([k, v]) => `${k} ${pc((r.out[k] || 0)/v)}`).join(" "))
    if (process.argv[4]) for (const k of [0, 5, 10, 15, 20, 99]) { const a = r.stam.filter(s => s[0] === k); console.log("   stamina at", k === 99 ? "the end" : k, [1, 2, 3, 4].map(i => mid(a.map(s => s[i])).toFixed(2)).join(" ")) }
    assert(mid(r.foe) > 176 && mid(r.foe) < 196, "the computer's own smashes must keep their speed")
    if (n < 96) continue
    if (user === "usual") for (const at in WON) { const [lo, hi] = WON[at][level], w = share(from[at], s => s.won); assert(w >= lo && w <= hi, `a good smash from ${at} wins ${pc(w)} at level ${level}`) }
    if (["usual", "person"].includes(user)) { assert(again(good) > .29 && again(good) < .5, `${pc(again(good))} of the good smashes that come back are followed by another`); assert(mid(r.rallies) >= 5 && mid(r.rallies) <= 12 && mid(r.rallies, 1) < 160, "rallies are neither over at once nor endless") }
  }
}
