// How the computer plays each character, measured over whole matches of an ordinary user against each of them.
// Usage: node sim/styles.mjs [matches per player and level] [levels, as 12] [plain: everyone all-round, as before there were styles]
import assert from "node:assert/strict"
import { PLAYER_IDS, PLAYERS, STYLES } from "../web/src/roster.ts"
import { STROKES } from "../web/src/sim.ts"
import { m, o, p, play, sim } from "./match.mjs"
import { done, jobOf, part, pool, total } from "./pool.mjs"
import { usual } from "./usual.mjs"
const MEN = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), HARD = ["smash", "kill"]
function measure({ id, level, from, n, plain }) {
  const r = { matches: n, wins: 0, mine: 0, points: 0, rallies: 0, shots: 0, high: 0, smash: 0, steep: 0, jump: 0, drop: 0, net: 0, flat: 0, long: 0, height: 0, corner: 0, back: 0, backSmash: 0, feint: 0, low: 0, lowFeint: 0, lead: 0, run: 0, runs: 0, smashed: 0, returned: 0, again: 0, left: 0, wide: 0, strayed: 0 }
  for (let g = from; g < from + n; g++) {
    let hits = 0, x = 0, z = 0, sent = 0, hard = null, was = 0
    const watch = {
      reset() { hits = 0; hard = null },
      observe() {
        if (m.phase === 1 && m.hitter === 1) { if (was === 1) r.run += Math.hypot(p.x - x, p.z - z) }
        was = m.phase === 1 ? 1 : 0; x = p.x; z = p.z
        if (m.hits === hits || !m.hits) return
        hits = m.hits; const st = STROKES[m.last_stroke]
        if (m.hitter === 0) { sent = m.time; if (hard) hard.back = true; return }
        if (m.served) { hard = null; return }
        r.shots++; r.lead += m.time - sent
        if (hard?.back) { r.returned++; r.again += HARD.includes(st) }
        hard = HARD.includes(st) ? { back: false } : null
        if (st === "smash") { r.smash++; r.jump += o.y > .05; r.steep += Math.abs(m.land_z) }
        r.drop += st === "drop" || st === "chop"; r.net += st === "net" || st === "block"; r.flat += st === "drive" || st === "kill"
        if (st === "clear" || st === "lift") { r.long++; r.height += m.land_t }
        // How far the user has to go for it from where they are.
        r.runs++; r.wide += Math.hypot(m.land_x - p.x, m.land_z - p.z)
        if (o.cy > 1.75) {
          r.high++; r.feint += o.trick > 0
          // The deep corner on its backhand side, seen from its own end.
          if (o.cz < -4.7 && o.cx*(o.left ? -1 : 1) > .6) { r.corner++; r.back += o.backhand; r.backSmash += o.backhand && st === "smash" }
          r.strayed += o.backhand && (o.cz > -4.4 || o.cx*(o.left ? -1 : 1) < .3)
        } else { r.low++; r.lowFeint += o.trick > 0 }
      },
      point() { r.points++; r.mine += m.winner === 0; r.rallies += m.rally; was = 0 },
    }
    r.wins += play(87 + 47*g, level, usual(325 + 123*g), [MEN[g % MEN.length], id], watch, 11, plain ? {} : STYLES)
    r.left += p.stam
  }
  return r
}
// What is shown of each.
const SHOW = {
  "wins %": r => 100*r.wins/r.matches, "points %": r => 100*r.mine/r.points, "smash %": r => 100*r.smash/r.shots, "jump %": r => 100*r.jump/r.smash, "lands m": r => r.steep/r.smash, "drop %": r => 100*r.drop/r.shots, "net %": r => 100*r.net/r.shots, "flat %": r => 100*r.flat/r.shots,
  "long %": r => 100*r.long/r.shots, "in air s": r => r.height/r.long, "corner bh %": r => 100*r.back/r.corner, "of it smash %": r => 100*r.backSmash/r.back, "feint %": r => 100*r.feint/r.high, "low feint %": r => 100*r.lowFeint/r.low,
  "takes after s": r => r.lead/r.shots, "rally": r => r.rallies/r.points, "user runs m": r => r.run/r.runs, "away m": r => r.wide/r.runs, "user left %": r => 100*r.left/r.matches, "again %": r => 100*r.again/r.returned,
}
// What sets each style apart, as [number, sign, limit]: above or below the mean of all at that level by that much, or, with "=", the number itself.
const OWN = {
  wey: [["jump %", ">", 12], ["in air s", "<", -.04]],
  hidaya: [["corner bh %", ">=", 70]],
  axelson: [["smash %", ">", 8], ["lands m", "<", -.3]],
  gaade: [["low feint %", ">=", 7]],
  momoto: [["away m", ">", .1], ["smash %", "<", -4]],
  zia: [["smash %", ">", 6], ["corner bh %", ">=", 50], ["of it smash %", ">=", 50]],
  yin: [["feint %", ">=", 18]],
  yong: [["smash %", "<", -3], ["in air s", ">", .07], ["rally", ">", .5]],
  shinda: [["flat %", ">", 2], ["in air s", "<", -.08]],
  mixy: [["feint %", ">=", 18]],
  minh: [["away m", ">", .07], ["smash %", "<", -3]],
}
/** A person never notices a style: matches with every slider at its end give the same to the last bit, for both of two people. */
function unseen() {
  const all = { smash: 1, net: 1, backhand: 1, tempo: 1, corners: 1, feints: 1, hold: 1, guard: 1 }, at = Object.keys(p).flatMap((k, i) => k.startsWith("taste_") ? [6 + i, 6 + Object.keys(p).length + i] : [])
  for (const way of ["match", "two", "feed"]) for (let g = 0; g < 4; g++) {
    const ends = [0, 1].map(on => {
      sim.init({ seed: 5 + 41*g, level: 1, target: 11, need: 1 }); if (way === "two") sim.two()
      for (const i of [0, 1]) { sim.player(i, PLAYERS[PLAYER_IDS[(g*3 + i) % PLAYER_IDS.length]]); if (on && (way === "two" || !i)) sim.style(i, all) }
      const keys = usual(325 + 123*g), far = usual(77 + 31*g), seen = []
      for (let n = 0; n < 24000 && m.phase !== 3; n++) {
        const near = keys()
        if (way === "two") { sim.turn(); const k = far(); sim.turn(); sim.versus(near, k) } else if (way === "feed") sim.feed(near, 1 + g); else sim.step(near)
        if (n % 240 === 0) seen.push(...sim.raw().filter((_, i) => !at.includes(i)))
      }
      return seen
    })
    assert(ends[0].length === ends[1].length && ends[0].every((v, i) => Object.is(v, ends[1][i])), `a style changed a ${way} for a person`)
  }
}
const job = jobOf(import.meta.url)
if (job) done(measure(job))
else if (import.meta.main) {
  assert.deepEqual(Object.keys(OWN).sort(), Object.keys(STYLES).sort(), "every style needs the numbers that set it apart")
  unseen()
  const count = Number(process.argv[2] || 40), levels = [...(process.argv[3] || "12")].map(Number), plain = process.argv[4] === "plain", PARTS = Math.max(1, Math.round(count/25))
  const jobs = levels.flatMap(level => PLAYER_IDS.flatMap(id => Array.from({ length: PARTS }, (_, i) => ({ id, level, plain, ...part(count, PARTS, i) })))), got = await pool(import.meta.url, jobs)
  for (const level of levels) {
    const all = Object.fromEntries(PLAYER_IDS.map(id => [id, total(got.filter((_, i) => jobs[i].level === level && jobs[i].id === id))]))
    console.log(["Rookie", "Pro", "Ace"][level].padEnd(14), [...PLAYER_IDS, "mean"].map(id => id.padStart(8)).join(""))
    for (const [name, f] of Object.entries(SHOW)) { const a = PLAYER_IDS.map(id => f(all[id])), mean = a.reduce((x, y) => x + y)/a.length; console.log(name.padEnd(14), [...a, mean].map(v => (Number.isNaN(v) ? "-" : v.toFixed(Math.abs(mean) < 10 ? 2 : 0)).padStart(8)).join("")) }
    if (!plain && level && count >= 20) for (const [id, limits] of Object.entries(OWN)) for (const [name, way, by] of limits) {
      const a = PLAYER_IDS.map(k => SHOW[name](all[k])), mean = a.reduce((x, y) => x + y)/a.length, v = SHOW[name](all[id]), far = way.length > 1 ? v : v - mean
      assert(way[0] === ">" ? far >= by : far <= by, `${id}: ${name} is ${v.toFixed(2)} with a mean of ${mean.toFixed(2)}, wanted ${way} ${by}`)
    }
    if (!plain) { const most = PLAYER_IDS.reduce((a, b) => SHOW["smash %"](all[b]) > SHOW["smash %"](all[a]) ? b : a); assert.equal(most, "axelson", `${most} smashes more than Axelson`) }
    for (const id of PLAYER_IDS) assert.equal(all[id].strayed, 0, `${id} plays overhead backhands away from the corner`)
  }
}
