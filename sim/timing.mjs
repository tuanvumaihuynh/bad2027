// What a badly timed shot costs: weight, length and height, and only far off the line itself.
import assert from "node:assert/strict"
import { PLAYERS } from "../web/src/roster.ts"
import { STROKES } from "../web/src/sim.ts"
import { sim, m, p, setM, setP, setS } from "./match.mjs"
import { done, jobOf, part, pool, total } from "./pool.mjs"
import { measure, usual } from "./usual.mjs"
const CLEAR = 16, DROP = 32, SMASH = 64, JUMP = 128, UP = 4, LEFT = 1, RIGHT = 2, OFF = [.05, .1, .16], TRIES = 300, job = jobOf(import.meta.url)
const pc = v => (100*v).toFixed(0) + "%"
// The user runs a step or two to a high shuttle, aims for a line as long as the shot is held, and lets go up to `off` s early or late.
// `least` is set when every release is that early, and `low` feeds a net shot, which makes a clear a lift.
function shots(key, aim, off, { least, low } = {}) {
  const r = { out: 0, late: { n: 0, deep: 0, kmh: 0, high: 0 }, clean: { n: 0, deep: 0, kmh: 0, high: 0 } }
  for (let k = 0; k < TRIES; k++) {
    let dice = 77 + 7919*k; const rnd = () => (dice = dice*16807 % 2147483647)/2147483647; rnd()
    const err = least ?? (rnd() + rnd() - 1)*off, side = rnd() < .5 ? 1 : -1, x = side*.8; let seen = 0, over = false
    sim.init({ seed: 1 + Math.floor(rnd()*2e9), level: 1, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS.dang); sim.player(1, PLAYERS.dang)
    setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 3, timer: 0 }); setS({ x: x*.5, y: 2.4, z: -5, vx: x*.55, vy: 14, vz: 23 + 4*rnd() }); if (low) { setM({ last_stroke: 7 }); setS({ x, y: 1.5, z: -.9, vx: 0, vy: 4.2, vz: 2.1 }) } setP(0, { x: 0, z: low ? 2.4 : 3.4, think: 0 }); setP(1, { x: 0, z: -4 })
    const keys = (aim.includes("long") ? UP : 0) | (aim.includes("side") ? side > 0 ? LEFT : RIGHT : 0)
    while (m.phase === 1 && m.hitter === 1) {
      let now = m.lock ? keys : 0; seen += 1/120
      if (seen > .22 && m.cue < 8 && !m.lock) now |= (m.spot_x < p.x - .15 ? LEFT : m.spot_x > p.x + .15 ? RIGHT : 0) | (m.spot_z < p.z - .15 ? UP : m.spot_z > p.z + .15 ? 8 : 0)
      if (seen > .22 && !over) { if (p.hold && m.cue <= err) over = true; else if (m.cue < .65) now |= key }
      if (key === DROP && m.cue < .14 && m.cue > .12) now |= JUMP
      sim.step(now)
    }
    assert.equal(STROKES[m.last_stroke], { [CLEAR]: low ? "lift" : "clear", [DROP]: "chop", [SMASH]: "smash" }[key]); r.out += !m.land_in
    const a = Math.abs(p.grade) < .04 ? r.clean : Math.abs(p.grade) > .08 ? r.late : null
    if (a) { a.n++; a.deep -= m.land_z; a.kmh += m.last_speed*3.6; a.high += m.land_t }
  }
  return r
}
if (job) done(measure(1, job.n, seed => usual(seed, job.loose), job.from))
else {
  const LOOSE = [.05, .16, .25], PARTS = 3, count = 120
  const jobs = LOOSE.flatMap(loose => Array.from({ length: PARTS }, (_, i) => ({ loose, ...part(count, PARTS, i) }))), matches = pool(import.meta.url, jobs)
  for (const [name, key] of [["clear", CLEAR], ["lift", CLEAR], ["smash", SMASH], ["chop", DROP]]) for (const aim of ["long", "side", "long side"]) {
    const by = OFF.map(off => shots(key, aim, off, { low: name === "lift" })), { clean, late } = by[2], mean = (a, f) => a[f]/a.n
    console.log(`${name} held to the ${aim}, out when up to ${OFF.join("/")} s off: ${by.map(r => pc(r.out/TRIES)).join("/")} | clean ${mean(clean, "deep").toFixed(2)} m deep, ${mean(clean, "kmh").toFixed(0)} km/h, down after ${mean(clean, "high").toFixed(2)} s; more than .08 s off ${mean(late, "deep").toFixed(2)} m, ${mean(late, "kmh").toFixed(0)} km/h, ${mean(late, "high").toFixed(2)} s`)
    by.forEach((r, i) => assert(r.out <= [.01, .04, .1][i]*TRIES, `${name} ${aim}: ${pc(r.out/TRIES)} out when at most ${OFF[i]} s off`))
    if (name !== "lift") assert(mean(late, "high") > mean(clean, "high"), `a mistimed ${name} must stay up longer`)
    if (key === CLEAR) assert(mean(late, "deep") < mean(clean, "deep") - .2, `a mistimed ${name} must fall short`)
    else assert(mean(late, "kmh") < (key === DROP ? .98 : .95)*mean(clean, "kmh"), `a mistimed ${name} must be slower`)
  }
  for (const low of [false, true]) { const wild = shots(CLEAR, "side", 0, { least: .13, low }).out/TRIES; console.log(`${low ? "lift" : "clear"} held to the side, let go .13 s early: ${pc(wild)} out`); assert(wild > .15, "far off the line it must stay a risk") }
  const got = await matches, by = LOOSE.map(loose => total(got.filter((_, i) => jobs[i].loose === loose)))
  console.log(`let go up to ${LOOSE.join("/")} s off, the usual user wins ${by.map(r => pc(r.wins/count)).join("/")} at Pro and ${by.map(r => (100*r.points/r.total).toFixed(1)).join("/")}% of the points`)
  assert(by[0].points/by[0].total > by[1].points/by[1].total + .02 && by[1].points/by[1].total > by[2].points/by[2].total + .02, "timing must be worth points")
}
