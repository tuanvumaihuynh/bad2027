// The chop, a fast sliced drop out of a jump: when it comes, how it flies, and what it is worth beside a drop and a smash.
// Usage: node sim/chop.mjs [shuttles] [matches]
import assert from "node:assert/strict"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { SKILL, STROKES } from "../web/src/sim.ts"
import { sim, m, p, o, setM, setP, setS } from "./match.mjs"
import { person } from "./person.mjs"
import { done, jobOf, part, pool, total } from "./pool.mjs"
import { measure } from "./usual.mjs"
const J = 32, L = 64, JUMP = 128, SWING = .18, LEVELS = ["Rookie", "Pro", "Ace"], MEN = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m")
const FROM = { midcourt: { z: 4.4, s: { y: 2.4, z: -5, vy: 14 }, v: 20.5 }, "the back": { z: 5.2, s: { y: 2.4, z: -5, vy: 15 }, v: 26 } }
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647, pc = v => (Number.isNaN(v) ? "-" : Math.round(100*v) + "%").padStart(4)
/** A high shuttle to `from`, played with `key` out of a jump so long before the letting go (none below 0), and what the rival makes of it. `roll` shows a smash first. */
function one(k, key, { from = "midcourt", level = 1, jump = .12, off = 0, wary = 0, roll = false, depth = 0, stam = 1, guile = 7, side } = {}) {
  seed = 77 + 7919*k; rnd(); const f = FROM[from], err = off + (rnd() + rnd() - 1)*.05, aim = side ?? (rnd() < .5 ? -1 : 1)*(1.6 + .6*rnd())
  sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS.dang); sim.player(1, PLAYERS[MEN[k % MEN.length]])
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 3, timer: 0 }); setS({ x: (rnd() - .5)*2.4, vx: 0, ...f.s, vz: f.v + 1.5*rnd() })
  setP(0, { x: 0, z: f.z, think: 0, guile, wary_k: wary, wary_j: wary, wary_l: wary, stam }); setP(1, { x: rnd() - .5, z: -3.7, want_x: 0, want_z: -3.7 })
  let over = false, named = 0, mark
  while (m.phase === 1 && m.hitter === 1) {
    if (m.cue < 8 && !m.lock) setP(0, { x: m.spot_x, z: m.spot_z })
    over ||= p.hold && m.cue <= err
    const to = p.stroke ? p.lead - p.t : m.cue + SWING
    let keys = over || m.cue > .7 ? p.stroke && roll && to < .16 ? key : 0 : roll ? L : key
    if (m.lock && !m.stale) keys |= (m.mark_x < aim - .12 ? 2 : m.mark_x > aim + .12 ? 1 : 0) | (depth > 0 ? 4 : depth < 0 ? 8 : 0)
    if (m.cue < jump && m.cue > jump - .03 && !p.y) keys |= JUMP
    if (!p.stroke && m.cue < 8) named = m.shot
    if (m.lock) mark = [m.mark_x, m.mark_z]
    sim.step(keys)
  }
  if (m.hitter) return null
  const r = { stroke: STROKES[p.stroke], named: STROKES[named], kmh: m.last_speed*3.6, fly: m.land_t, x: m.land_x, z: -m.land_z, from: p.cz, off: Math.hypot(m.land_x - mark[0], m.land_z - mark[1]), inn: 0, won: 0, weak: 0, over: 9 }
  let was = sim.shuttle.z, high = sim.shuttle.y
  while (m.phase === 1 && m.hitter === 0) { if (was > 0 && sim.shuttle.z <= 0) r.over = high; was = sim.shuttle.z; high = sim.shuttle.y; sim.step(0) }
  const reply = m.phase === 1 ? STROKES[m.last_stroke] : ""
  r.inn = +(!!reply || m.land_in > .5); r.won = +(r.inn && !reply)
  r.weak = +(r.inn && (!reply || !m.land_in || ["lift", "clear"].includes(reply) && m.land_z < 4.8 || ["net", "block"].includes(reply) && m.last_quality < .5))
  return r
}
const mean = (a, f) => a.reduce((s, r) => s + f(r), 0)/a.length
const many = (n, ...how) => Array.from({ length: n }, (_, k) => one(k, ...how)).filter(Boolean)
const row = (name, a) => { const r = { won: mean(a, r => r.won), weak: mean(a, r => r.weak), inn: mean(a, r => r.inn), kmh: mean(a, r => r.kmh), fly: mean(a, r => r.fly), z: mean(a, r => r.z), net: mean(a.filter(r => r.over < 9), r => r.over), off: mean(a, r => r.off) }
  console.log(name.padEnd(38), `n ${a.length} in ${pc(r.inn)} won ${pc(r.won)} or a weak reply ${pc(r.weak)} | ${r.kmh.toFixed(0)} km/h, ${r.fly.toFixed(2)} s, from ${mean(a, r => r.from).toFixed(1)} m to ${r.z.toFixed(2)} m, ${r.off.toFixed(2)} m off the mark, over the net at ${r.net.toFixed(2)}`); return r }

/** The person of person.mjs, who chops instead of most drops and, from the back, of `often` of the smashes; or who does nothing else. */
export const chopper = (often, only = false) => seed => {
  const hands = person(seed); let dice = seed + 3, hits = -1, roll = 0, at = 0, side = 0, chops = false
  const rnd = () => (dice = dice*16807 % 2147483647)/2147483647
  return () => {
    let key = hands()
    if (hits !== m.hits) { hits = m.hits; chops = false; roll = rnd(); at = .08 + .12*rnd(); side = Math.sign(o.x || 1)*(rnd() < .75 ? -1 : 1)*(1.5 + .7*rnd()) }
    if (m.phase !== 1 || !m.hitter || m.tell || [5, 10].includes(m.last_stroke) || p.cy < 2.2 || p.cz < 2.4 || m.cue > 8) return key
    if (key & 112 && (only || roll < (key & J ? .7 : key & L && !m.chance ? often : 0) || p.hold === 2 && chops)) { chops = true; key = key & ~112 | J }
    if (p.hold === 2 && chops) {
      // Across to the corner further from the rival, most of the time.
      if (m.lock && !m.stale) key = key & J | (m.mark_x < side - .15 ? 2 : m.mark_x > side + .15 ? 1 : 0)
      if (m.cue < at) key |= JUMP
    }
    return key
  }
}
const USERS = { none: person, some: chopper(.3), only: chopper(1, true) }, PARTS = 6, n = +(process.argv[2] || 150), games = +(process.argv[3] || 120), job = jobOf(import.meta.url)
/** Whole matches: what they come to, and by stroke and place how often the shuttle was never touched and how often the point was won in the end. */
function matches({ user, level, n, from }) {
  const worth = {}, r = { shots: 0, chops: 0, worth }, add = (at, won, point) => { const w = worth[at] ||= { n: 0, won: 0, point: 0 }; w.n++; w.won += won; w.point += point }
  let hits = 0, mine = [], replied = false
  const watch = hands => () => {
    if (m.hits !== hits) {
      hits = m.hits; const st = STROKES[m.last_stroke]
      if (!hits) mine = []
      else if (m.hitter) { replied = true; if (!m.served) { r.shots++; r.chops += st === "chop" } }
      else { replied = false; if (["chop", "drop", "smash"].includes(st)) mine.push([`${st} ${p.cz < 4.7 ? "midcourt" : "back"}`, hits]) }
    }
    if (m.phase === 2 && mine.length) { const won = m.winner === 0; for (const [at, h] of mine) add(at, +(won && !replied && h === hits), +won); mine = [] }
    return hands()
  }
  const { wins, points, total } = measure(level, n, seed => watch(USERS[user](seed)), from)
  return { wins, points, total, ...r }
}
if (job) done(job.cell ? many(n, job.key, job.how) : matches(job))
else if (import.meta.main) {
  const cells = []
  const cell = (name, key, how = {}) => cells.push({ cell: name, key, how })
  for (const from in FROM) for (const level of SKILL.keys()) for (const [name, key, jump] of [["drop", J, -1], ["chop", J, .12], ["smash", L, -1], ["jump smash", L, .12]]) cell(`${name} from ${from}, ${LEVELS[level]}`, key, { from, level, jump })
  for (const wary of [0, .4, .8]) cell(`chop, known ${wary}`, J, { wary })
  for (const guile of [5, 10]) cell(`chop, guile ${guile}`, J, { guile })
  cell("smash rolled into a chop", J, { roll: true })
  for (const [name, depth] of [["short", -1], ["long", 1]]) cell(`chop aimed ${name}`, J, { depth })
  for (const [name, off] of [["late", -.12], ["early", .12]]) cell(`chop let go ${name}`, J, { off, jump: .25 })
  const JUMPS = [-1, -.08, .06, .1, .2, .3, .45, .55]
  for (const jump of JUMPS) cell(`jump ${jump}`, J, { jump })
  const jobs = [...Object.keys(USERS).flatMap(user => [...SKILL.keys()].flatMap(level => Array.from({ length: PARTS }, (_, i) => ({ user, level, ...part(games, PARTS, i) })))), ...cells]
  const got = await pool(import.meta.url, jobs), of = name => got[jobs.findIndex(j => j.cell === name)], T = {}, sum = {}
  for (const { cell } of cells) if (!cell.startsWith("jump ") || cell.includes("from")) T[cell] = row(cell, of(cell))
  for (const jump of JUMPS) { const by = {}, a = of(`jump ${jump}`); for (const r of a) by[r.stroke] = (by[r.stroke] || 0) + 1; T["jump" + jump] = by; console.log(`jump ${jump} s before the letting go: ${JSON.stringify(by)}, misnamed ${T["misnamed" + jump] = a.filter(r => r.named !== r.stroke).length}`) }
  for (const user in USERS) for (const level of SKILL.keys()) {
    const r = sum[user + level] = total(got.filter((_, i) => jobs[i].user === user && jobs[i].level === level))
    console.log(`${user} chops at ${LEVELS[level]}: wins ${r.wins} of ${games}, ${pc(r.points/r.total)} of the points; the computer chops ${pc(r.chops/r.shots)} of its shots\n   never touched / point won in the end:`, Object.entries(r.worth).sort().map(([k, w]) => `${k} ${pc(w.won/w.n)}/${pc(w.point/w.n)} (${w.n})`).join(", "))
  }
  const won = (name, level) => T[`${name}, ${LEVELS[level]}`].won, worth = (user, level, at) => sum[user + level].worth[at], share = (w, f) => w[f]/w.n
  // When it comes: off the floor in time, and the label knows it.
  for (const jump of JUMPS) assert.deepEqual(Object.keys(T["jump" + jump]), [jump > 0 && jump < .5 ? "chop" : "drop"], `jumping ${jump} s ahead`)
  for (const jump of JUMPS) assert.equal(T["misnamed" + jump], 0, "the label names another stroke")
  for (const from in FROM) {
    const [chop, drop, smash] = ["chop", "drop", "jump smash"].map(k => T[`${k} from ${from}, Pro`])
    assert(chop.kmh > 1.6*drop.kmh && chop.kmh < .6*smash.kmh && chop.fly < .75*drop.fly && chop.fly > 1.3*smash.fly, `a chop from ${from} flies between a drop and a smash`)
    assert(chop.z > 2 && chop.z < 3 && drop.z < chop.z - .5 && chop.off < .15 && chop.inn > .98 && chop.net > 1.6, `a chop from ${from} lands at its mark, clear over the net, and a drop closer to it`)
  }
  assert(T["chop aimed short"].z > 1.8 && T["chop aimed long"].z < 3.2 && T["chop aimed long"].z - T["chop aimed short"].z > .7, "the keys set its length")
  assert(T["chop let go early"].inn < .9 && T["chop let go late"].fly > T["chop, known 0"].fly + .04, "an early one catches the net, a late one hangs")
  assert(T["smash rolled into a chop"].inn > .9 && T["smash rolled into a chop"].won > .6, "a smash can be changed into one")
  // What it is worth: the show, less of it once known, more with guile, and always something the rival can reach.
  assert(T["chop, known 0"].won > T["chop, known 0.8"].won + .2 && T["chop, guile 10"].won >= T["chop, guile 5"].won, "deception")
  assert(won("chop from the back", 1) < .97 && won("chop from the back", 2) < .85 && T["chop, known 0.8"].won < .7, "it can be reached")
  if (games >= 100) for (const level of SKILL.keys()) {
    const at = LEVELS[level], [none, some, only] = ["none", "some", "only"].map(u => sum[u + level].points/sum[u + level].total), back = worth("some", level, "chop back")
    assert(some > none - .015 && some < none + .08, `${at}: chops with sense bring ${pc(some)} of the points, without them ${pc(none)}`)
    assert(only < some - .04, `${at}: nothing but chops brings ${pc(only)}, mixed play ${pc(some)}`)
    assert(share(back, "won") > share(worth("some", level, "drop back"), "won") + .05 && share(back, "won") < share(worth("some", level, "smash back"), "won") + .04, `${at}: a chop from the back wins no more at once than a smash, and more than a drop`)
    const chops = sum["none" + level].chops/sum["none" + level].shots; assert(level ? chops > .01 && chops < .07 : chops === 0, `${at}: the computer chops ${pc(chops)} of its shots`)
  }
}
