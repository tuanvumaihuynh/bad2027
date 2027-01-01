// What a feint is worth against the computer: by kind, moment, player, level and habit, and in whole matches.
// Usage: node sim/feints.mjs [shuttles] [matches]
import assert from "node:assert/strict"
import { PLAYERS } from "../web/src/roster.ts"
import { SKILL, STROKES } from "../web/src/sim.ts"
import { sim, m, p, o, setM, setP, setS } from "./match.mjs"
import { done, jobOf, pool, total } from "./pool.mjs"
import { measure, usual } from "./usual.mjs"
const job = jobOf(import.meta.url), J = 32, K = 16, L = 64, NONE = 0, SWING = .18
const KINDS = { "smash > drop": [L, J, "high"], "drop > clear": [J, K, "high"], "clear > smash": [K, L, "high"], "smash > clear": [L, K, "high"], "net > lift": [J, K, "net"] }
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
const FEEDS = {
  high: () => ({ last: 3, z: 3.8, s: { x: (rnd() - .5)*2.4, y: 2.4, z: -5, vx: 0, vy: 14, vz: 21 + 2*rnd() } }),
  net: () => ({ last: 7, z: 2.6, s: { x: (rnd() - .5)*2.4, y: 1.5, z: -.9, vx: 0, vy: 3.2 + .5*rnd(), vz: 2.2 + .5*rnd() } }),
}
/** Plays a shuttle, showing `a` until `left` seconds before the hit and then changing to `b`, with a person's timing. `wary` is what the rival already knows. */
function one(k, [a, b, feed], left, level, guile, wary = 0) {
  seed = 77 + 7919*k; rnd(); const f = FEEDS[feed](), err = (rnd() + rnd() - 1)*.05, aim = (rnd() < .5 ? -1 : 1)*(1.5 + .5*rnd()), wrong = (rnd() - .5)*.05
  sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, target: 11, need: 1 }); sim.player(0, PLAYERS.dang); sim.player(1, PLAYERS.dang)
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: f.last, timer: 0 }); setS(f.s)
  setP(0, { x: 0, z: f.z, think: 0, guile, wary_k: wary, wary_j: wary, wary_l: wary }); setP(1, { x: 0, z: -3.7, want_x: 0, want_z: -3.7 })
  let over = false, t = 0
  while (m.phase === 1 && m.hitter === 1) {
    t += 1/120; let key = 0
    const to = p.stroke ? p.lead - p.t : m.cue + SWING
    if (t > .2 && m.cue < 8 && !m.lock) key |= (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
    if (m.lock && !m.stale) key |= m.mark_x < aim-.12 ? 2 : m.mark_x > aim+.12 ? 1 : 0
    // With a change after the letting go, the first key comes up on time and the second goes down.
    const change = a && to <= left + wrong
    if (t > .2 && !p.stroke && !over) { if (m.cue <= err && (p.hold || p.button)) over = true; else if (m.cue < .6) key |= !a || change ? b : a }
    if (change && p.stroke) key |= b
    sim.step(key)
  }
  if (m.hitter === 1) return null
  const stroke = STROKES[p.stroke], fooled = o.fooled > 0, trick = p.trick, landed = { x: m.land_x, z: m.land_z }, mark = { x: m.mark_x, z: m.mark_z }
  let reply = ""
  while (m.phase === 1 && m.hitter === 0) sim.step(0)
  if (m.phase === 1) reply = STROKES[m.last_stroke]
  const inn = !!reply || m.land_in > .5   // the net has had its say by now
  // Good for the user: not met at all, or a reply that is out, or short and high.
  const won = inn && (!reply || !m.land_in || ["lift", "clear"].includes(reply) && m.land_z < 4.8 || ["net", "block", "drop"].includes(reply) && m.last_quality < .5)
  return { stroke, fooled, trick, inn, won, off: Math.hypot(landed.x - mark.x, landed.z - mark.z), changed: Number(!a || trick > 0 || left > .5), ace: inn && !reply }
}
export function cell(n, ...how) {
  const r = { n: 0, fooled: 0, inn: 0, won: 0, ace: 0, trick: 0, off: 0, changed: 0 }
  for (let k = 0; k < n; k++) { const x = one(k, ...how); if (!x) continue; r.n++; for (const f of ["fooled", "inn", "won", "ace", "trick", "off", "changed"]) r[f] += x[f] }
  return r
}
/** An ordinary user who also feints: `often` of the shots with time for it, always the same one or any that fits. */
export function feinter(often, only) {
  return seed => {
    const hands = usual(seed)
    let dice = seed + 5, hits = -1, shown = 0, real = 0, roll = 0, tap = 0
    const rnd = () => (dice = dice*16807 % 2147483647)/2147483647
    return () => {
      let key = hands()
      if (hits !== m.hits) { hits = m.hits; roll = rnd(); shown = real = tap = 0 }
      if (m.phase !== 1 || m.hitter !== 1 || m.tell || [5, 10].includes(m.last_stroke) || m.counter) return key
      const shot = key & (J | K | L)
      if (shot && !shown && roll < often) {
        const high = p.cy > 1.95 && p.cz > 2.3
        ;[shown, real] = only ?? (high ? [[L, J], [J, K], [L, K], [K, L]][Math.floor(roll/often*4)] : p.cy < 1.6 && p.cz < 2.3 ? [J, K] : [0, 0])
        if (only && (!high || !shown)) shown = 0
        if (!shown) { roll = 1; return key }
        // The hands change over somewhere between half a second and a tenth of a second before the hit, now and then during the swing.
        tap = .12 + .23*rnd()
      }
      if (!shown) return key
      const move = key & ~(J | K | L), left = p.stroke ? p.lead - p.t : m.cue + SWING
      if (p.stroke) return move | (left <= tap ? real : 0)
      return shot ? move | (left <= tap ? real : shown) : move
    }
  }
}
const pc = (a, b) => (b ? Math.round(a/b*100) + "%" : "-").padStart(4)
const row = (name, r) => console.log(name.padEnd(34), "in", pc(r.inn, r.n), "fooled", pc(r.fooled, r.n), "rival in trouble", pc(r.won, r.n), "not met", pc(r.ace, r.n), "| off the mark", (r.off/r.n).toFixed(2), "m | changed in time", pc(r.changed, r.n), "of", r.n)
const TIMES = [.6, .45, .35, .25, .18, .13], n = Number(process.argv[2] || 300), games = Number(process.argv[3] || 96), PARTS = 4
// Each job runs in a thread of its own; matches are split over several.
const WAYS = { none: usual, mixed: feinter(.3), "only smash > drop": feinter(1, [L, J]) }
if (job) {
  // Its own feints are counted on the way.
  let hits = 0, shots = 0, feints = 0, slyShots = 0, slyFeints = 0
  const counted = seed => { const hands = WAYS[way](seed); return () => { if (m.hits !== hits) { hits = m.hits; if (hits && m.hitter === 1 && !m.served) { const sly = o.taste_feints > 0 || o.taste_hold > 0; if (sly) { slyShots++; slyFeints += o.trick > 0 } else { shots++; feints += o.trick > 0 } } } return hands() } }
  const { way, level, from } = job, w = measure(level, games/PARTS, counted, from)
  done({ wins: w.wins, points: w.points, total: w.total, shots, feints, slyShots, slyFeints })
} else if (import.meta.main) {
  const table = {}
  for (const [name, kind] of Object.entries(KINDS)) {
    // What a feint into a clear gains is three points in a hundred: that takes more shuttles to see.
    const many = left => name === "smash > clear" && (!left || left === .18) ? 10*n : n
    row(`${name}: only the second shot`, table[name] = cell(many(), [NONE, kind[1], kind[2]], 0, 1, 7))
    for (const left of TIMES) row(`${name}, ${left.toFixed(2)} s before`, table[name + left] = cell(many(left), kind, left, 1, 7))
  }
  for (const level of SKILL.keys()) row(`smash > drop at ${["Rookie", "Pro", "Ace"][level]}`, table["level" + level] = cell(n, KINDS["smash > drop"], .2, level, 7))
  for (const guile of [5, 7, 9, 10]) row(`smash > drop with guile ${guile}`, table["guile" + guile] = cell(n, KINDS["smash > drop"], .2, 1, guile))
  for (const wary of [0, .3, .6, .85]) row(`smash > drop, known ${wary}`, table["wary" + wary] = cell(n, KINDS["smash > drop"], .2, 1, 7, wary))
  const jobs = Object.keys(WAYS).flatMap(way => [...SKILL.keys()].flatMap(level => Array.from({ length: PARTS }, (_, i) => ({ way, level, from: i*games/PARTS })))), sum = {}
  const got = await pool(import.meta.url, jobs)
  for (const way in WAYS) for (const level of SKILL.keys()) sum[way + level] = total(got.filter((_, i) => jobs[i].way === way && jobs[i].level === level))
  for (const way in WAYS) console.log(`ordinary user, feints: ${way}`.padEnd(42), [...SKILL.keys()].map(l => { const s = sum[way + l]; return `wins ${pc(s.wins, games)} points ${(s.points/s.total*100).toFixed(1)}%` }).join(" | "))
  const own = [...SKILL.keys()].map(l => sum["none" + l].feints/sum["none" + l].shots), sly = [...SKILL.keys()].map(l => sum["none" + l].slyFeints/sum["none" + l].slyShots)
  console.log("feints of the computer, share of its shots:", own.map(x => (x*100).toFixed(1) + "%").join(" | "), "and of those who live by it:", sly.map(x => (x*100).toFixed(1) + "%").join(" | "))

  const share = (r, f) => r[f]/r.n, T = (name, left, f) => share(table[name + left], f)
  for (const name in KINDS) {
    const first = name.startsWith("net") ? .25 : .35   // at the net there is no time for an early one
    assert(T(name, .6, "fooled") === 0, `${name}: an early change fools nobody`)
    assert(T(name, .18, "fooled") > T(name, first, "fooled") + .1 && T(name, .18, "fooled") > .45, `${name}: a late change fools better`)
    assert(T(name, .18, "off") > 1.5*T(name, .6, "off"), `${name}: and is harder to place`)
    // From midcourt a smash wins with or without a feint.
    if (!name.endsWith("smash")) assert(T(name, .18, "won") > T(name, "", "won"), `${name}: the rival is in more trouble than after the second shot alone`)
  }
  // One clear at a time the gain is a few points of 300, so the two are judged together as well.
  assert(["drop > clear", "smash > clear"].reduce((s, name) => s + T(name, .18, "won") - T(name, "", "won"), 0) > .05, "a feint before a clear must pay")
  for (const name of ["drop > clear", "smash > drop", "net > lift"]) assert(T(name, .18, "inn") < .985, `${name}: a late change fails now and then`)
  const falls = (keys, f, by) => keys.slice(1).forEach((k, i) => assert(share(table[k], f) < share(table[keys[i]], f) - by, `${k} against ${keys[i]}: ${f}`))
  falls(["level0", "level1", "level2"], "fooled", 0); falls(["guile10", "guile9", "guile7", "guile5"], "fooled", 0); falls(["wary0", "wary0.3", "wary0.6", "wary0.85"], "fooled", .05); falls(["wary0", "wary0.3", "wary0.6"], "won", .03)
  for (const l of SKILL.keys()) {
    const at = way => sum[way + l].points/sum[way + l].total
    assert(at("only smash > drop") < at("mixed") - .02, `one trick over and over is worse than mixed play at level ${l}`)
    assert(at("mixed") > at("none") - .04 && at("mixed") < at("none") + .08, `feints help, and do not win by themselves, at level ${l}`)
  }
  assert(own[0] + own[1] === 0 && own[2] > .01 && own[2] < .08, "the computer feints seldom, and only at the top level")
  assert(sly[0] === 0 && sly[1] > .05 && sly[1] < .2 && sly[2] > .05 && sly[2] < .2, "who lives by feints does it from Pro on, and not all the time")

  // ---- Slips of the hand ----
  // Runs a held smash on a high shuttle, with `more(cue, left)` adding or taking keys, and says what came of it.
  const slip = more => {
    seed = 5; const f = FEEDS.high()
    sim.init({ seed: 9, level: 1, target: 11, need: 1 }); setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 3 }); setS(f.s); setP(0, { x: 0, z: 4.6, think: 0 }); setP(1, { x: 0, z: -3.7 })
    let n = 0
    while (m.phase === 1 && m.hitter === 1) { const held = m.cue > 0 && m.cue < .6 ? L : 0; if (held) n++; sim.step(more(held, m.cue, p.stroke ? p.lead - p.t : 9, n)) }
    return { stroke: STROKES[p.stroke], trick: p.trick, quality: m.last_quality, speed: m.last_speed }
  }
  const plain = slip(k => k)
  assert(plain.stroke === "smash" && plain.trick === 0)
  assert.deepEqual(slip((k, cue) => cue > .3 && cue < .35 ? k | J : k), plain, "brushing another key while the first stays down changes nothing")
  assert.deepEqual(slip((k, _, left) => left < .15 && left > .13 ? J : k), plain, "nor does brushing one during the swing")
  assert.deepEqual(slip((k, _, left) => left < .15 && left > .05 ? L : k), plain, "nor does the same key again")
  const bounced = slip((k, cue) => cue < .3 && cue > .28 ? 0 : k); assert(bounced.stroke === "smash" && bounced.speed > plain.speed - 1, "a key that bounces keeps its load")
  const both = slip((k, _, left, n) => k && (n < 4 ? L : L | J)); assert.equal(both.trick, 0, "two keys at once are no feint")
  console.log("slips of the hand cost nothing")

  // ---- What a rival learns wears off ----
  sim.init({ seed: 3, level: 1, target: 11, need: 1 })
  one(1, KINDS["smash > drop"], .2, 1, 7); const after = p.wary_l; assert(after > .5, `a trick is remembered, ${after}`)
}
