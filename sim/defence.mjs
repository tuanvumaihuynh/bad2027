import assert from "node:assert/strict"
import { STROKES } from "../web/src/sim.ts"
import { PLAYERS } from "../web/src/roster.ts"
import { sim, m, p, o, setP, setM, setS } from "./match.mjs"
// The computer smashes; a scripted user answers with keys only.
const SMASH = 5, J = 32, K = 16, L = 64
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
const steer = () => (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
// Each returns the keys for a moment `t` seconds after the swing gives it away.
const WAYS = {
  timed: (t, w) => {
    if (t <= w.react) return 0
    // Lets go `err` seconds before the moment, or after it, when the block has already begun.
    if (p.hold) w.held = true
    if (w.held && (p.hold ? m.hitter === 1 && m.cue <= w.err : (w.late += 1/120) >= -w.err)) w.done = true
    return (m.lock ? 0 : steer()) | (w.done ? 0 : w.key)
  },
  mash: (t, w) => (t > w.react ? steer() | (Math.floor((t + w.phase)*16) % 2 ? w.key : 0) : 0),
  still: (t, w) => (t > w.react && Math.floor((t + w.phase)*16) % 2 ? w.key : 0),
  // Runs until the ring is reached, stops there, and only then raises the racket.
  stops: (t, w) => {
    if (t <= w.react) return 0
    if (Math.hypot(m.spot_x - p.x, m.spot_z - p.z) < .7) w.in ||= t
    return w.in ? t > w.in + .08 ? w.key : 0 : steer()
  },
  // The same by someone who reads the swing: a few steps, a stop before the hit, and the racket up after it.
  early: (t, w) => {
    const gap = Math.hypot(m.spot_x - p.x, m.spot_z - p.z)
    if (m.tell && !w.in && gap > .7) { w.ran = true; return steer() }
    if (m.tell) w.in = w.ran
    else if (w.in && w.gap === undefined) w.gap = gap
    return m.tell || !w.in ? 0 : w.key
  },
  // An ordinary eye and hand: it sees the smash a little later, runs in and lets go as well as it can.
  ordinary: (t, w) => { w.slack ??= w.err*1.2; if (t <= w.react + .09) return 0; if (p.hold) w.held = true; if (w.held && m.hitter === 1 && m.cue <= w.slack) w.done = true; return (m.lock ? 0 : steer()) | (w.done ? 0 : w.key) },
  // One press, let go long before the shuttle comes.
  once: (t, w) => (t > w.react ? steer() | (t < w.react + .05 ? w.key : 0) : 0),
  none: () => 0,
}
function rally(way, key, level, n, anywhere = false) {
  const r = { n, hit: 0, back: 0, strokes: {}, height: 0, depth: 0, short: 0, timed: 0, speed: 0, told: 0, shown: 0, read: 0, saved: 0, after: 0, gone: 0, moved: 0 }
  for (let k = 0; k < n; k++) {
    seed = 1000 + 7919*k + 1; rnd(); rnd()
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level, style: 0, target: 11, need: 1 })
    const x = (rnd()*2 - 1)*1.8, z = -3.6 - 1.8*rnd()
    setM({ phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, timer: 0 })
    setS({ x, y: 2.55, z, vx: 0, vy: 0, vz: 0 })
    setP(1, { x: x + .15, z: z - .38, y: 0, cx: x, cy: 2.55, cz: z, stroke: SMASH, lead: .24, t: 0, hit: 0, quality: .75 + .25*rnd(), charge: Math.min(1, .62 + .24*m.level), aim_x: (rnd()*2 - 1)*(.84 + .32*Math.min(.5, m.level)), aim_z: rnd()*1.4 - .7 })
    setP(0, { x: (rnd() - .5)*.8, z: 3.35 + (rnd() - .5)*.5 })
    if (anywhere) setP(0, { x: (rnd() - .5)*5, z: .8 + 5.5*rnd() })
    const w = { react: .2 + .06*rnd(), phase: rnd(), err: (rnd() + rnd() - 1)*.05, key, held: false, late: 0, done: false }
    if (anywhere) setP(1, { guile: 5 + k % 5 })
    let t = -1/120, spot = null, since = 0
    const base = m.hits
    while (m.phase === 1 && (m.hits === base || m.hitter === 1) && t < 3) { if (m.tell || m.hitter === 1) t += 1/120; sim.step(t < 0 ? 0 : WAYS[way](t, w)); if (m.tell) { r.told++; r.shown += m.cue < 8 ? 1 : 0; spot = [m.spot_x, m.spot_z, p.cy > 1.75] }
      // The hit itself neither hides nor moves the spot of a player who stands still,
      // except when the contact changes between overhead and body height.
      else if (way === "none" && spot && m.hitter === 1 && ++since <= 10) { r.after++; r.gone += m.cue < 8 ? 0 : 1; r.moved += spot[2] === p.cy > 1.75 && Math.hypot(m.spot_x - spot[0], m.spot_z - spot[1]) > .2 ? 1 : 0 } }
    if (w.gap > .5 && w.gap < .8) { r.read++; r.saved += m.phase === 1 && m.hitter === 0 ? 1 : 0 }
    if (m.phase === 1 && m.hitter === 0) {
      r.hit++; const st = STROKES[m.last_stroke]; r.strokes[st] = (r.strokes[st] || 0) + 1; r.speed += m.last_speed*3.6
      r.timed += m.guard === -1 ? 1 : 0
      if (m.land_in) {
        const land = m.land_z
        let h = 0
        while (m.phase === 1 && m.hitter === 0) { const a = sim.shuttle.z, y = sim.shuttle.y; sim.step(0); if (a > 0 && sim.shuttle.z <= 0) h = y }
        if (h) { r.back++; r.height += h; r.depth -= land; r.short += land > -5 }
      }
    }
  }
  return r
}
const pc = (a, n) => Math.round(a/n*100)
for (const level of [0, 1, 2]) {
  const got = {}
  for (const [name, key] of [["J", J], ["K", K], ["L", L]]) for (const way of Object.keys(WAYS)) {
    if (["none", "once", "stops", "early"].includes(way) && key !== J || way === "ordinary" && key !== K) continue
    const r = got[name + " " + way] = rally(way, key, level, 300)
    console.log(level, name, way.padEnd(6), "met", `${pc(r.hit, r.n)}%`.padStart(4), "returned", `${pc(r.back, r.n)}%`.padStart(4), "| over the net at", (r.height/r.back).toFixed(2), "m, lands", (r.depth/r.back).toFixed(2), "m, timed", `${pc(r.timed, r.n)}%,`, (r.speed/r.hit).toFixed(0), "km/h", JSON.stringify(r.strokes))
  }
  const back = k => got[k].back/got[k].n, high = k => got[k].height/got[k].back, pace = k => got[k].speed/got[k].hit
  // Running to the spot is what saves the point; tapping on the spot saves only what comes at the body.
  assert(back("J mash") > .8, "running in and tapping drop must defend")
  assert(back("J mash") > back("J still") + .3, "the feet must matter")
  assert(back("J still") > .1 && back("J still") < .5)
  assert(back("J stops") > .6, "whoever runs into the ring and stops there may still block")
  const { read, saved } = got["J early"]
  assert(read > 10 && saved > .85*read, `whoever ran before the hit saves only ${saved} of ${read}`)
  assert.equal(got["J none"].hit, 0, "nothing defends itself")
  assert(back("J timed") >= back("J mash") - .03)
  assert(got["J timed"].timed > .7*got["J timed"].hit && got["J mash"].timed < .1*got["J mash"].hit, "timing is a skill, not luck")
  assert(back("J once") > .8 && got["J once"].timed < .1*got["J once"].hit, "a press let go early blocks, but is not timed")
  assert(got["J timed"].depth/got["J timed"].back < got["J mash"].depth/got["J mash"].back - .12, "a timed block must land tighter")
  for (const k of ["K", "L"]) assert(back(k + " mash") > back(k + " still") + .3)
  // A lift let go on time goes all the way back; a tapped one leaves the shuttle in midcourt.
  const deep = k => got[k].depth/got[k].back
  assert(deep("K timed") > 5.3 && deep("K mash") < 4.4, `lifts land at ${deep("K timed").toFixed(2)} m, tapped ${deep("K mash").toFixed(2)} m`)
  // With an ordinary reaction it goes near the back line too, most times.
  const { short, back: lifted } = got["K ordinary"]
  console.log(`lifts of an ordinary user: ${pc(short, lifted)}% come down shorter than 5 m`)
  assert(short > .1*lifted && short < .3*lifted, "an ordinary lift must go deep, and not always")
  // The counter-drive is fast and flat, and riskier than the block.
  assert(got["J mash"].strokes.block === got["J mash"].hit && got["L timed"].strokes.drive > .9*got["L timed"].hit)
  assert(pace("L timed") > 2.5*pace("J timed") && high("L timed") < 2.1)
  assert(1 - got["L mash"].back/got["L mash"].hit > 1 - got["J mash"].back/got["J mash"].hit, "a counter-drive must miss more than a block")
}
// The place to run to shows from the first moment of the swing, wherever the player is.
const lost = rally("none", J, 1, 300, true)
console.log("after the hit", lost.after, "moments, spot gone in", lost.gone, "moved in", lost.moved)
assert(lost.told > 3000 && lost.shown === lost.told, `no spot in ${lost.told - lost.shown} of ${lost.told} moments`)
assert(lost.after > 2500 && !lost.gone && lost.moved < .005*lost.after, `after the hit ${lost.gone} of ${lost.after} spots vanish and ${lost.moved} jump`)

// ---- One attack, step by step ----
// A smash on its way to the player, who presses `keys(t)`.
function attack({ last = SMASH, speed = 56, aim = 0, x = .3, vx = 0, seed = 5, before = {} } = {}, keys) {
  sim.init({ seed, level: 1, style: 0, target: 11, need: 1 })
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: last, last_speed: speed, timer: 0, ...before })
  setS({ x, y: 2.9, z: -3.4, vx, vy: -7, vz: 45 }); setP(0, { x: -.3, z: 3.2, think: 0 })
  for (let k = 0; m.phase === 1 && m.hitter === 1; k++) sim.step(keys(k, aim))
}
{
  // Shift puts the raised racket down for good.
  attack({}, k => k < 3 ? J : 0); assert(!m.hitter, "a tap blocks")
  attack({}, k => k < 3 ? J : k < 9 ? 256 : 0); assert(m.hitter, "Shift must cancel the block")
  // The mark tells where a counter-drive goes, and its ring how far it may stray.
  for (const last of [SMASH, 6]) {
    let off = 0, n = 0, z = 0, ring = 0
    for (let seed = 1; seed <= 60; seed++) {
      attack({ last, seed }, () => { const k = m.cue > 0 || !p.hold ? L : 0; if (m.cue < 8 && p.hold) { z = m.mark_z; ring = m.stray } return k })
      if (m.hitter || STROKES[m.last_stroke] !== "drive") continue
      n++; off += m.land_z - z
      assert.equal(m.counter, 1); assert(Math.abs(m.land_z - z) < 1.1 + ring, `marked ${z.toFixed(2)}, lands ${m.land_z.toFixed(2)}`)
    }
    assert(n > 40 && Math.abs(off/n) < .5, `the mark is ${(off/n).toFixed(2)} m out over ${n} counter-drives`)
  }
  // A tapped block keeps the mark of a block, up to the hit.
  let seen = 0
  attack({}, k => { if (k > 4) { seen++; assert(m.mark_z > -2, `a block is marked at ${m.mark_z.toFixed(2)}`) } return k < 3 ? J | 8 : 0 })
  assert(!m.hitter && seen > 10)
  // The same stroke against a faster attack flies back faster.
  const pace = speed => { let v = 0, n = 0; for (let seed = 1; seed <= 40; seed++) { attack({ speed, seed }, () => m.cue > 0 || !p.hold ? L : 0); if (!m.hitter && STROKES[m.last_stroke] === "drive") { v += m.last_speed; n++ } } assert(n > 25); return v/n }
  const slow = pace(30), fast = pace(60)
  console.log("counter-drive off 30 and 60 m/s:", slow.toFixed(1), fast.toFixed(1), "m/s")
  assert(fast > slow + 2, "a counter-drive must borrow pace")
  // From the first moment of the swing the mark belongs to this shot, not to the last one.
  sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 })
  setM({ phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, mark_x: 1.7, mark_z: -5.75 }); setS({ x: .3, y: 2.55, z: -4, vx: 0, vy: 0, vz: 0 })
  setP(1, { x: .45, z: -4.38, cx: .3, cy: 2.55, cz: -4, stroke: SMASH, lead: .24, t: 0, hit: 0, quality: 1, charge: .9 }); setP(0, { x: 0, z: 3.4 })
  let told = 0
  for (let k = 0; k < 28; k++) { sim.step(J); if (m.tell) { told++; assert(m.mark_z > -2 && Math.abs(m.mark_x) < .1, "an old aim shows") } }
  assert(told > 10)
  // Running before the machine feeds is not running since the attack: practice reaches as far as a match.
  sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 })
  for (let k = 0; !m.hits; k++) sim.feed(k < 20 ? 1 : 0, 4)
  assert.equal(p.leave, 0)
  // In practice a shot let go before the last shuttle fell must not answer the next feed.
  let late = 0
  for (let at = 10; at < 120; at += 2) {
    sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 })
    let feeds = 0, since = 0, was = 0, tapped = false
    for (let k = 0; k < 1200 && feeds < 2; k++) {
      const on = feeds === 1 && m.phase === 1 && m.hitter === 1 && since++ >= at && since < at + 4
      sim.feed(on ? L : 0, 4)
      tapped ||= on
      if (m.hits !== was) { was = m.hits; if (m.hitter) { feeds++; since = 0 } }
    }
    assert.equal(feeds, 2); late += tapped ? 1 : 0
    while (m.phase === 1 && m.hits === was) sim.feed(0, 4)
    assert(m.hitter, "practice answered a feed by itself")
  }
  assert(late > 10)
}
// The legs start alike on both sides of the net, against an attack and against a clear.
{
  const start = (i, last) => {
    sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 }); for (const k of [0, 1]) sim.player(k, PLAYERS.wey)
    const sd = i ? -1 : 1
    setM({ phase: 1, hitter: 1 - i, served: 0, rally: 4, last_stroke: last }); setP(i, { x: -1.5, z: 3.4*sd, vx: 0, vz: 0, think: 0 })
    setS({ x: 1.5, y: 2.6, z: -5*sd, vx: 0, vy: 0, vz: 28*sd })
    const q = sim.players[i]; let most = 0
    for (let k = 0; k < 20; k++) { const was = [q.vx, q.vz]; sim.step(i ? 0 : 2); if (!q.stroke) most = Math.max(most, Math.hypot(q.vx - was[0], q.vz - was[1])*120) }
    return most
  }
  const [me, foe] = [0, 1].map(i => [SMASH, 3].map(st => start(i, st)))
  console.log("off the mark, m/s2, against a smash and a clear:", me.map(v => v.toFixed(1)), foe.map(v => v.toFixed(1)))
  assert(me.every((v, k) => Math.abs(v - foe[k]) < .01) && Math.min(...me) > 25, "the two do not run by the same rules")
}
