import assert from "node:assert/strict"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { play, report, m, p, o, pct } from "./match.mjs"
import { done, jobOf, pool } from "./pool.mjs"
// Eight-way input only. React after 180-250 ms (310-380 ms for beginners).
// A triangular timing error makes release vary even at the same spot.
function keyboard(seed, mode) {
  const low = mode === "low", tap = mode === "tap"
  const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
  let seen = 0, wait = 0, err = 0, aim = 0, choice = 0, held = 0, over = false
  const move = (x,z) => (x < p.x-.15 ? 1 : x > p.x+.15 ? 2 : 0) | (z < p.z-.15 ? 4 : z > p.z+.15 ? 8 : 0)
  function keys() {
    if (!m.phase) return !m.server && m.timer < .1 ? (mode === "clear" ? 16 : 32) : 0
    if (m.phase !== 1) return 0
    if (!m.hitter) return move(0,3.35)
    if (seen !== m.hits) {
      seen = m.hits
      wait = (low ? .31 : .18) + .07*rnd()
      err = (rnd()+rnd()-1)*(low ? .21 : .115)
      choice = rnd()
      aim = (mode === "smash" || o.x < 0 ? 1 : -1)*(1.75+.5*rnd())
      held = 0
      over = false
    }
    wait -= 1/120
    if (wait > 0 || over) return 0
    if (Math.abs(m.land_x)>2.73 || m.land_z>6.85) return 256
    if (m.cue > 8) return move(m.land_x, m.land_z)
    if (!m.lock && !held) {
      if (mode === "smash" || mode === "drive" && p.cy <= 1.95) held = 64
      else if (mode === "drop") held = 32
      else if (mode === "clear") held = 16
      else if (p.cy > 1.95 || p.cy > 1.6 && p.cz < 1.5) held = choice < .5 || m.chance ? 64 : choice < .8 ? 32 : 16
      else held = choice < .5 ? 32 : 16
    }
    let key = m.lock ? 0 : move(m.spot_x, m.spot_z)
    if (m.lock && !tap && !m.stale) key = m.mark_x < aim-.12 ? 2 : m.mark_x > aim+.12 ? 1 : 0
    if (p.hold && (tap || m.cue <= err)) over = true
    else if (!tap || m.cue <= err+.02) key |= held
    return key
  }
  return keys
}
// Rotate both ends over the same field, with each player's starting racket.
const field = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), job = jobOf(import.meta.url)
const count = Number(process.argv[2] || 64)
if (job) {
  const { mode, level } = job, obs = report()
  let wins=0, points=0, total=0
  for (let g=0; g<count; g++) {
    const pair = process.argv[3] === "neutral" ? [] : [field[g % field.length], field[(g+3) % field.length]]
    wins += play(87 + 47*g, level, keyboard(325+123*g,mode), pair, obs)
    points += m.score0
    total += m.score0+m.score1
  }
  done({ wins, points, total, longest: Math.max(...obs.rallies), line: obs.line() })
} else {
  const proper = [], jobs = [["good",0],["good",1],["good",2],["low",0],["low",1],["smash",1],["drop",1],["drive",1],["tap",1],["clear",1],["smash",2],["drop",2],["clear",2]].map(([mode, level]) => ({ mode, level }))
  for (const [i, { wins, points, total, longest, line }] of (await pool(import.meta.url, jobs)).entries()) {
    const { mode, level } = jobs[i]
    console.log(mode,level,wins+"/"+count,"points",pct(points,total)+"\n"+line)
    assert(longest < 400, mode + ": a rally must end")
    // Repeating one shot wins far less often than the same hands playing properly: over 128 matches at most half as often.
    if (mode === "good") proper[level] = wins
    if (["smash","drop","clear"].includes(mode)) assert(wins < .6*proper[level], `${mode} alone wins ${wins} of ${count}, against ${proper[level]}`)
    if (["tap","drive"].includes(mode)) assert(wins < proper[level], `${mode} wins ${wins}, against ${proper[level]}`)
  }
}
