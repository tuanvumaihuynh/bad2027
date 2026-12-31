// Smashes at the side lines and what a clear is worth: how the computer copes with each.
import assert from "node:assert/strict"
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { STROKES } from "../web/src/sim.ts"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { sim, play, m, p, o, setP, setM, setS } from "./match.mjs"
import { usual } from "./usual.mjs"
const SMASH = 64, CLEAR = 16, JUMP = 128, UP = 4, AIM = 15, MEN = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), LEVELS = ["Rookie", "Pro", "Ace"]
const pc = v => Math.round(v*100) + "%"
// One overhead stroke by the user, then whatever the computer makes of it. `make` sets it up for the k-th try.
function answers(level, n, make) {
  const r = { met: 0, back: 0, wide: 0, out: 0, quality: 0, kmh: 0, strokes: {} }
  for (let k = 0; k < n; k++) {
    const { shot, foe, x, z, match = {} } = make(k)
    sim.init({ seed: 1 + k*7919, level, style: 0, target: 11, need: 1 }); sim.player(1, PLAYERS[MEN[k % MEN.length]])
    setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 8, timer: 0, ...match }); setS({ x, y: 2.6, z, vx: 0, vy: 0, vz: 0 })
    setP(0, { x: x - .15, z: z + .38, cx: x, cy: 2.6, cz: z, lead: .12, t: 0, hit: 0, charge: 1, ...shot }); setP(1, foe)
    const hits = m.hits
    while (m.phase === 1 && m.hits === hits) sim.step(0)
    r.wide += Math.abs(m.land_x)/n; r.out += 1 - m.land_in
    while (m.phase === 1 && m.hits === hits + 1) sim.step(0)
    if (m.hits < hits + 2) continue
    const st = STROKES[m.last_stroke]
    r.met++; r.back += m.land_in/n; r.quality += m.last_quality; r.strokes[st] = (r.strokes[st] || 0) + 1
    if (st === "smash") r.kmh += m.last_speed*3.6
  }
  r.quality /= r.met; r.kmh /= r.strokes.smash; r.smashed = (r.strokes.smash || 0)/r.met
  return r
}
// Clean smashes from around the user's service line and further back, at the computer near its base.
const smashes = (level, wide, habit = 0) => answers(level, 300, k => {
  const s = k % 2 ? 1 : -1, r = k*.618 % 1, q = k*.414 % 1
  return { shot: { stroke: 5, quality: .85 + .15*r, aim_x: s*wide/2.8 }, foe: { x: q*.7 - .35, z: -3.25 - .4*r }, x: 1.8*(2*r - 1), z: 3.8 + 1.6*q, match: { habit_x: habit*s, habit_s: habit } }
})
// The usual user with one idea: every smash at a side line, here from the ground.
function liner(seed) {
  const base = usual(seed); let side = 1, hits = -1
  return () => {
    let k = base()
    if (hits !== m.hits) { hits = m.hits; side = Math.sign(o.x || 1)*((seed + hits*7) % 3 ? -1 : 1) }
    if (m.shot === 5 && m.lock && !m.stale && k & (SMASH | AIM)) k = k & ~AIM | (m.mark_x < side*2.25 - .12 ? 2 : m.mark_x > side*2.25 + .12 ? 1 : 0)
    return k
  }
}
// The same, jumping into each one.
function jumper(seed) {
  const base = liner(seed), at = .06 + seed % 7*.015
  return () => base() | (p.hold === 3 && m.shot === 5 && m.cue < at ? JUMP : 0)
}
// Nothing but fast clears.
function clearer(seed) {
  const base = usual(seed)
  return () => { let k = base(); if (k & (SMASH | 32)) k = k & ~(SMASH | 32) | CLEAR; return m.shot === 3 && m.lock && !m.stale ? k & ~12 | (m.mark_z > -6.45 ? UP : 0) : k }
}
function games(level, n, player) {
  const mix = {}; let wins = 0, hits = 0, all = 0
  const watch = { reset() { hits = 0 }, point() {}, observe() { if (m.hits === hits) return; hits = m.hits; if (m.hitter && !m.served) { const st = STROKES[m.last_stroke]; mix[st] = (mix[st] || 0) + 1; all++ } } }
  for (let g = 0; g < n; g++) wins += play(87 + 47*g, level, player(325 + 123*g), [MEN[g % MEN.length], MEN[(g*3 + 1 + Math.floor(g/8)) % MEN.length]], watch)
  return { won: wins/n, drives: mix.drive/all, high: (mix.lift + mix.clear)/all }
}

const USERS = { liner, jumper, clearer }
if (!isMainThread) parentPort.postMessage(games(workerData.level, workerData.n, USERS[workerData.user]))
else {
  const run = (user, level, n) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { user, level, n } }).on("message", ok).on("error", no))
  // Whole matches take the longest: they run on their own threads beside the rest.
  const matches = Promise.all([run("liner", 1, 120), run("liner", 2, 120), run("jumper", 1, 120), run("jumper", 2, 120), run("clearer", 1, 30)])
  const back = LEVELS.map((name, level) => {
    const [middle, line, same] = [smashes(level, .6), smashes(level, 2.3), smashes(level, 2.3, .8)]
    console.log(name.padEnd(6), `returns a smash in the middle ${pc(middle.back)}, at the line ${pc(line.back)} (${line.wide.toFixed(2)} m wide), always the same line ${pc(same.back)}`, JSON.stringify(line.strokes))
    assert(line.wide > 2.2 && line.out < 9, "these must be good smashes")
    assert(same.back > line.back, "repeating yourself must help it")
    assert(middle.back > line.back + .1, "the line must stay the better place to smash at")
    return line.back
  })
  for (const [level, [lo, hi]] of [[0, .1], [.08, .28], [.32, .52]].entries()) assert(back[level] >= lo && back[level] <= hi, `${LEVELS[level]} returns ${pc(back[level])} of the smashes at the line`)

  // Clears from the back at Ace. A clean one takes the force out of its smash, a fast one catches it at the net.
  const clears = (quality, aim_z, z = -3.4) => answers(2, 400, k => ({ shot: { stroke: 3, quality, aim_z, aim_x: k % 2 ? .6 : -.6 }, foe: { x: 0, z }, x: .5*(k % 7 - 3), z: 5 }))
  const kinds = { poor: clears(.55, 0), clean: clears(1, 0), "fast, rival back": clears(1, .55), "fast, rival at the net": clears(1, .55, -2) }
  for (const [name, r] of Object.entries(kinds)) console.log(`${name} clear:`.padEnd(30), `smashed ${pc(r.smashed)} at ${r.kmh.toFixed(0)} km/h, its reply ${pc(r.quality)} clean`)
  const { poor, clean, "fast, rival back": fast, "fast, rival at the net": caught } = kinds
  assert(clean.smashed < poor.smashed - .05 && clean.kmh < .88*poor.kmh, "a clean clear must blunt the smash")
  assert(fast.quality < clean.quality - .1 && caught.quality < fast.quality - .05, "a fast clear must hurry it, most of all from the net")
  assert(caught.smashed < .7*clean.smashed)

  const [pro, ace, proUp, aceUp, only] = await matches
  for (const [name, r, up, lo, hi] of [["Pro", pro, proUp, .6, .88], ["Ace", ace, aceUp, .18, .45]]) {
    console.log(name, `loses ${pc(r.won)} of its matches to smashes at the lines, ${pc(up.won)} to jump smashes; it drives ${pc(r.drives)} and lifts or clears ${pc(r.high)}`)
    assert(r.won >= lo && r.won <= hi, `smashing at the lines wins ${pc(r.won)} at ${name}`)
    assert(up.won >= lo && up.won <= hi + .01, `jump smashes at the lines win ${pc(up.won)} at ${name}`)
  }
  assert(ace.drives > .125 && ace.high < .35, "Ace must drive, not lift everything")
  console.log("Pro loses", pc(only.won), "to nothing but fast clears")
  assert(only.won < .3, "one stroke is not a plan")
}
