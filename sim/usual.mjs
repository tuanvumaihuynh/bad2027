// An ordinary user against each level of the menu: the main yardstick for difficulty.
// Reactions and timing lie between "low" and "good" in human.mjs; it likes to smash and now and then picks the wrong shot.
import assert from "node:assert/strict"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { RING, SKILL, STROKES } from "../web/src/sim.ts"
import { attacks, judge } from "./attack.mjs"
import { play, m, p, o } from "./match.mjs"
import { done, jobOf, part, pool, total } from "./pool.mjs"
const SMASH = 64, DROP = 32, CLEAR = 16, HARD = [5, 10]
// `loose` is how far off its release is at most, in seconds.
export function usual(seed, loose = .16) {
  const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
  let seen = -1, wait = 0, err = 0, aim = 0, pick = 0, slip = false, held = 0, over = false, tick = 0, long = 0
  const move = (x, z) => (x < p.x-.18 ? 1 : x > p.x+.18 ? 2 : 0) | (z < p.z-.18 ? 4 : z > p.z+.18 ? 8 : 0)
  return () => {
    tick++
    if (!m.phase) return !m.server && m.timer < .1 ? (seed & 1 ? DROP : CLEAR) : 0
    if (m.phase !== 1) return 0
    if (!m.hitter && !m.tell) return move(0, 3.35)
    // A smash is read from the swing, before the hit.
    if (seen !== m.hits + m.tell) {
      seen = m.hits + m.tell
      wait = .22 + .08*rnd(); err = (rnd() + rnd() - 1)*loose; pick = rnd(); slip = rnd() < .15; aim = (rnd() < .65 ? -Math.sign(o.x || 1) : Math.sign(o.x || 1))*(1 + rnd()); long = (rnd() - .5)*.5; held = 0; over = false
    }
    if ((wait -= 1/120) > 0 || over) return 0
    // Under attack: run there and keep tapping drop, sometimes lift.
    if (m.tell || m.counter || HARD.includes(m.last_stroke)) return move(m.spot_x, m.spot_z) | (tick % 16 < 8 ? pick < .75 ? DROP : CLEAR : 0)
    if (Math.abs(m.land_x) > 2.73 + long || m.land_z > 6.85 + long) return 256
    if (m.cue > 8) return move(m.land_x, m.land_z)
    if (!held && !m.lock) {
      const high = p.cy > 1.95 && p.cz > 1.6
      held = slip ? [SMASH, DROP, CLEAR][Math.floor(pick*3)] : high ? pick < .6 || m.chance ? SMASH : pick < .8 ? DROP : CLEAR : p.cy > 1.6 && p.cz < 1.5 ? SMASH : pick < .55 ? DROP : CLEAR
    }
    let key = m.lock || Math.hypot(m.spot_x - p.x, m.spot_z - p.z) < RING*.75 ? 0 : move(m.spot_x, m.spot_z)
    if (m.lock && !m.stale) key = m.mark_x < aim-.15 ? 2 : m.mark_x > aim+.15 ? 1 : 0
    if (p.hold && m.cue <= err) over = true
    else if (m.cue < .6) key |= held
    return key
  }
}
const job = jobOf(import.meta.url), PARTS = 5
const pc = (a, b) => (b ? Math.round(a/b*100) + "%" : "-").padStart(4)
export function measure(level, count, player = usual, from = 0) {
  const ids = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m")
  const r = { wins: 0, points: 0, total: 0, soft: 0, softIn: 0, softNet: 0, softOut: 0, softKilled: 0, softWon: 0, smash: 0, smashWon: 0, smashWeak: 0, best: 0, bestWon: 0, bestWeak: 0, stam: 0, counters: 0, faced: 0, met: 0, longest: 0, long: 0, longStam: 0, high: 0, back: 0, corner: 0, cornered: 0, wrong: 0, swings: 0, misnamed: 0 }
  const also = attacks()
  for (let g = from; g < from + count; g++) {
    let hits = 0, last = null, shown = 0
    const settle = won => { if (last?.kind === "soft") { if (m.phase === 2 && m.hitter === 0) { if (won) r.softIn++; else if (m.land_z > -.3) r.softNet++; else r.softOut++ } if (won) r.softWon++ } if (last?.kind === "smash" && won && m.hitter === 0) { r.smashWon++; r.bestWon += last.good } }
    const watch = {
      reset() { also.reset(); hits = 0; last = null; shown = 0 },
      observe() {
        also.observe()
        // The label over the head must name the stroke that then comes.
        if (p.stroke && shown) { r.swings++; r.misnamed += p.stroke !== shown }
        shown = !p.stroke && (p.hold || p.buffer) && m.phase === 1 && m.hitter === 1 && m.cue < 8 ? m.shot || assert.fail("a shuttle in reach without a stroke") : 0
        if (m.hits === hits || !m.hits) return
        hits = m.hits
        const st = STROKES[m.last_stroke]
        if (m.hitter === 0) {
          if (last?.kind === "faced") r.met++
          last = { kind: "" }
          if (p.cy > 1.75 && !m.served) {
            const deep = p.cz > 4.7 && p.cx*(p.left ? -1 : 1) < -.6
            r.high++; r.back += p.backhand; r.wrong += p.backhand && (p.cz < 4.4 || p.cx*(p.left ? -1 : 1) > -.3)
            if (deep) { r.corner++; r.cornered += p.backhand }
          }
          if (["drop", "net"].includes(st)) { r.soft++; last = { kind: "soft" } }
          if (st === "smash") { const good = m.last_quality > .75 && p.cz < 5.4 ? 1 : 0; r.smash++; r.best += good; last = { kind: "smash", good } }
        } else {
          if (last?.kind === "soft") { r.softIn++; if (["kill", "smash"].includes(st)) r.softKilled++ }
          // A weak reply comes back short and high enough to attack, or misses.
          if (last?.kind === "smash") { const weak = !m.land_in || ["lift", "clear"].includes(st) && m.land_z < 5 || ["block", "net"].includes(st) && m.last_quality < .55 ? 1 : 0; r.smashWeak += weak; r.bestWeak += weak && last.good }
          r.counters += m.counter || 0
          last = ["smash", "kill"].includes(st) ? (r.faced++, { kind: "faced" }) : null
        }
      },
      point() { also.point(); settle(m.winner === 0); last = null; r.stam += p.stam; r.total++; r.points += m.winner === 0; r.longest = Math.max(r.longest, m.rally); if (m.rally >= 15) { r.long++; r.longStam += p.stam } },
    }
    r.wins += play(87 + 47*g, level, player(325 + 123*g), [ids[g % ids.length], ids[(g*3 + 1 + Math.floor(g/8)) % ids.length]], watch)
    also.over()
  }
  r.attacks = also.r
  return r
}
export const line = r => `points ${pc(r.points, r.total)} | J in ${pc(r.softIn, r.soft)} net ${pc(r.softNet, r.soft)} out ${pc(r.softOut, r.soft)} attacked ${pc(r.softKilled, r.soft)} won ${pc(r.softWon, r.soft)} | smash won ${pc(r.smashWon, r.smash)} weak reply ${pc(r.smashWeak, r.smash)}, good ones ${pc(r.bestWon, r.best)} ${pc(r.bestWeak, r.best)} (${r.best}/${r.smash}) | smashes met ${pc(r.met, r.faced)} of ${r.faced} | its counters ${r.counters} | stamina ${(r.stam/r.total).toFixed(2)}, after 15+ ${(r.longStam/r.long).toFixed(2)} (${r.long}) tank ${(r.tank/r.total).toFixed(2)} longest ${r.longest} | overhead backhands ${pc(r.back, r.high)}, in the corner ${pc(r.cornered, r.corner)} of ${r.corner} | misnamed ${r.misnamed} of ${r.swings}`
if (job) done(measure(job.level, job.n, usual, job.from))
else if (import.meta.main) {
  const count = Number(process.argv[2] || 300), jobs = SKILL.flatMap((_, level) => Array.from({ length: PARTS }, (_, i) => ({ level, ...part(count, PARTS, i) }))), got = await pool(import.meta.url, jobs)
  for (const [level, skill] of SKILL.entries()) {
    const parts = got.filter((_, i) => jobs[i].level === level), r = { ...total(parts), longest: Math.max(...parts.map(a => a.longest)) }
    // Wide enough for luck, tight enough that a level cannot quietly become another.
    const [lo, hi] = [[.82, .98], [.46, .68], [.07, .27]][level]
    console.log(["Rookie", "Pro", "Ace"][level], skill, `wins ${r.wins}/${count} ${pc(r.wins, count)}`, line(r)); judge(r.attacks, level, true, true)
    // An overhead backhand is for the deep backhand corner, when the feet stop short of going round. Never in midcourt.
    assert(r.cornered > .15*r.corner && r.cornered < .6*r.corner, `${pc(r.cornered, r.corner)} of the high shuttles in the corner are backhands`)
    // One in some 50000 is taken so right over the head, far back.
    assert(r.wrong <= 1, "overhead backhands away from the corner")
    assert(r.misnamed <= .01*r.swings, `the label named another stroke before ${r.misnamed} of ${r.swings} swings`)
    if (count >= 100) assert(r.wins >= lo*count && r.wins <= hi*count, `an ordinary user wins ${r.wins} of ${count} at level ${level}`)
  }
}
