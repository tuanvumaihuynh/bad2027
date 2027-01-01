// The controls of a phone through the built wasm: one thumb runs, the other loads a shot and points at its place.
import assert from "node:assert/strict"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { STROKES } from "../web/src/sim.ts"
import { APART, BITS } from "../web/src/actions.ts"
import { own } from "../web/src/input.ts"
import { Thumbs } from "../web/src/thumbs.ts"
import { sim, m, p, o, play, pct, setM, setP, setS } from "./match.mjs"
import { done, jobOf, part, pool, total } from "./pool.mjs"
import { usual } from "./usual.mjs"
const DROP = "drop", CLEAR = "clear", SMASH = "smash", mine = () => own(sim, 0)
const WIDE = 2.47, BACK = 6.58, ok = name => console.log("ok", name)
const HIGH = { last: 3, z: 4.4, s: { y: 2.4, z: -5, vy: 14, vz: 20.5 } }, DEEP = { last: 3, z: 5.6, s: { y: 2.4, z: -5, vy: 16, vz: 23 } }, LOW = { last: 7, z: 2.4, s: { y: 1.5, z: -.9, vy: 4.2, vz: 2.1 } }, FAST = { last: 5, z: 3.4, s: { y: 2.7, z: -3.4, vy: -9, vz: 60 } }
const feed = ({ last, z, s }, { x = .3, at = x, seed = 5, two = false } = {}) => {
  sim.init({ seed, level: 1, style: 0, target: 11, need: 1 }); if (two) sim.two()
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: last, timer: 0 }); setS({ x, vx: 0, ...s }); setP(0, { x: at, z, think: 0 }); setP(1, { x: 0, z: -4 })
}
const walk = (x = m.spot_x, z = m.spot_z) => (x < p.x-.15 ? 1 : x > p.x+.15 ? 2 : 0) | (z < p.z-.15 ? 4 : z > p.z+.15 ? 8 : 0)
/** Plays one shuttle. `hands(t, k)` moves the thumbs before every step; it returns the mark as the shot was let go and as it was hit. */
function rally(from, hands, set) {
  feed(from, set); const t = new Thumbs(); let mark = null, up = 0, bits = 0
  for (let k = 0; m.phase === 1 && m.hitter && k < 600; k++) { hands(t, k); bits = t.take(mine); sim.step(bits); up = Math.max(up, p.y); if (m.lock) mark = [m.mark_x, -m.mark_z] }
  return { stroke: m.hitter ? "" : STROKES[m.last_stroke], mark, up, kmh: m.last_speed*3.6, t }
}
/** Runs to the ring, holds `shot` from `on` seconds before its time, points at `to` and lets go `off` seconds late. */
const thumb = (shot, to, { on = .5, off = 0, jump = 0, run = true, drag = on } = {}) => { let held = false, over = false, hop = jump > 0; return t => {
  t.run = run && m.cue < 8 ? walk() : 0
  if (hop && m.cue < jump) { hop = false; t.jump() }
  if (!held && !over && m.cue < on) { held = true; t.press(shot) }
  if (held && to && m.cue < drag) t.drag(shot, to)
  if (held && m.cue <= -off) { held = false; over = true; t.release(shot) }
} }

// ---- The same person by key and by thumb: how often the shuttle goes out ----
// Whatever that person does by key, a pair of thumbs does as well: it drags to the place the keys would steer to.
export const byThumb = (seed, see = mine, late = 0) => {
  const hands = usual(seed), t = new Thumbs(); let was = 0, side = 0, hits = -1
  return () => {
    const keys = hands()
    if (hits !== m.hits) { hits = m.hits; side = ((seed*(hits + 7)) % 5 < 3 ? -Math.sign(o.x || 1) : Math.sign(o.x || 1))*(.4 + .4*((seed*hits) % 97)/97) }
    t.run = m.lock && p.hold ? 0 : keys & 15
    for (const shot of [CLEAR, DROP, SMASH]) { if (keys & ~was & BITS[shot]) { t.press(shot); t.drag(shot, { x: side, z: 0 }) } if (was & ~keys & BITS[shot]) t.release(shot) }
    was = keys
    return t.take(see, late)
  }
}
const USERS = { keys: usual, thumbs: byThumb }, PARTS = 4, n = +(process.argv[2] || 80), job = jobOf(import.meta.url)
/** Matches against Pro, and how many of the shots went over a line. */
function matches({ user, n, from }) {
  const ids = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), r = { wins: 0, shots: 0, out: 0 }; let hits = 0
  const watch = { reset() { hits = 0 }, observe() { if (m.hits !== hits) { hits = m.hits; r.shots += +(hits && !m.hitter && !m.served) } }, point() { r.out += +(!m.hitter && !m.land_in && m.land_z < -.3 && !m.served) } }
  for (let g = from; g < from + n; g++) r.wins += play(87 + 47*g, 1, USERS[user](325 + 123*g), [ids[g % ids.length], ids[(g*3 + 1) % ids.length]], watch)
  return r
}
if (job) done(matches(job)); else if (import.meta.main) { rules(); await compare() }
async function compare() {
  const jobs = ["keys", "thumbs"].flatMap(user => Array.from({ length: PARTS }, (_, i) => ({ user, ...part(n, PARTS, i) }))), got = await pool(import.meta.url, jobs)
  const [keys, thumbs] = ["keys", "thumbs"].map(user => total(got.filter((_, i) => jobs[i].user === user)))
  for (const [name, r] of Object.entries({ keys, thumbs })) console.log(`${name}: ${r.wins} of ${n} matches against Pro, ${pct(r.out, r.shots)} of ${r.shots} shots out`)
  assert(thumbs.out/thumbs.shots < keys.out/keys.shots*1.3 + .01, "thumbs put far more shuttles out")
  ok("thumbs are no worse than keys")
}

function rules() {
  // ---- The place a thumb points at is where the mark goes, and never out of the court ----
  {
    const worst = [], all = []
    for (const [name, from, shot, short, long] of [["clear", DEEP, CLEAR, 5.1, BACK], ["drop", HIGH, DROP, 1.3, 2.2], ["smash", HIGH, SMASH, 3, BACK], ["net shot", LOW, DROP, .5, 1.4], ["lift", LOW, CLEAR, 5.1, BACK]]) {
      let most = 0
      for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) for (const at of [-1, 0, 1]) {
        if (!x && !z) continue
        const r = rally(from, thumb(shot, { x, z }), { x: at }), side = x ? Math.abs(r.mark[0] - x*WIDE) : 0
        // How short a smash can be is up to the net.
        const deep = !z || shot === SMASH && z < 0 ? 0 : Math.abs(r.mark[1] - (z < 0 ? short : long)), off = Math.hypot(side, deep)
        assert(Math.abs(r.mark[0]) <= WIDE + 1e-9 && r.mark[1] <= BACK + 1e-9, `${name}: the mark left the court`)
        assert(r.stroke, `${name}: not hit`)
        most = Math.max(most, off); all.push(off)
      }
      worst.push(`${name} ${most.toFixed(2)}`)
    }
    all.sort((a, b) => a - b)
    console.log(`from the corners, in metres: median ${all[all.length >> 1].toFixed(3)}, worst ${worst.join(", ")}`)
    // Half way there is half way there, and it stands still on its place.
    for (const x of [-.5, .3]) { const r = rally(DEEP, thumb(CLEAR, { x, z: 0 }), { x: 0 }); assert(Math.abs(r.mark[0] - x*WIDE) < .05, `${x}: ${r.mark}`) }
    ok("a drag places the mark")
  }

  // ---- The thumb that runs never aims, and the one that aims never runs ----
  {
    const t = new Thumbs(); t.run = 5; t.press(CLEAR); t.drag(CLEAR, { x: 1, z: -1 }); feed(DEEP)
    assert.equal(t.take(mine) & 15, 5, "only the left thumb runs")
    for (const way of [1, 2, 4, 8, 5, 10]) {
      const hands = thumb(CLEAR), r = rally(DEEP, t => { hands(t); if (m.lock) t.run = way }, { x: 0 })
      assert(Math.abs(r.mark[0]) < .05 && Math.abs(r.mark[1] - 6) < .6, `running ${way} moved the mark to ${r.mark}`)
    }
    // Dragged far too early, the shot still goes there, and the feet still go where the left thumb says.
    feed(DEEP, { at: -1.2 }); const q = new Thumbs(); q.press(SMASH); q.drag(SMASH, { x: 1, z: 0 }); q.run = 1; const x0 = p.x
    for (let k = 0; k < 20; k++) sim.step(q.take(mine))
    assert(p.x < x0 - .2, "an early drag must not run")
    ok("each thumb does one thing")
  }

  // ---- Jump and a shot, in any order ----
  {
    const row = {}, mean = a => a.reduce((s, v) => s + v, 0)/a.length
    for (const [name, shot, want] of [["smash", SMASH, "smash"], ["chop", DROP, "chop"]]) for (const [order, jump, on] of [["none", 0, .5], ["long before", .9, .5], ["just before", .52, .48], ["just after", .45, .5], ["late", .1, .5]]) {
      const got = Array.from({ length: 24 }, (_, k) => rally(HIGH, thumb(shot, { x: k % 2 ? .8 : -.8, z: 0 }, { on, jump, off: (k % 5 - 2)*.01 }), { x: (k % 7 - 3)*.3, at: 0, seed: 5 + k }))
      const right = got.filter(r => r.stroke === (jump ? want : want === "chop" ? "drop" : want)).length
      row[`${name}, jump ${order}`] = `${right} of 24, up ${mean(got.map(r => r.up)).toFixed(2)} m, ${mean(got.map(r => r.kmh)).toFixed(0)} km/h`
      assert(right >= (order === "late" ? 0 : 23), `${name}, jump ${order}: ${got.map(r => r.stroke)}`)
    }
    console.log(Object.entries(row).map(([k, v]) => `${k}: ${v}`).join("\n"))
    ok("a jump waits for its moment")
  }

  // ---- A second finger feints, and so does a quick change of button ----
  {
    const two = (gap, both) => { let s = 0; return t => {
      t.run = m.cue < 8 ? walk() : 0
      if (!s && m.cue < .5) { s = 1; t.press(SMASH); t.drag(SMASH, { x: 1, z: 0 }) }
      if (s === 1 && m.cue < gap) { s = 2; if (!both) t.release(SMASH); t.press(DROP) }
      if (s === 2 && m.cue < -.04 || p.stroke && p.t > .06) { t.release(DROP); t.release(SMASH) }
    } }
    for (const both of [true, false]) { const r = rally(HIGH, two(.03, both), { x: 0 }); assert.equal(r.stroke, "drop"); assert(p.trick > 0, "nobody was shown a smash"); assert(r.mark[0] > 2, `the place goes along: ${r.mark}`) }
    ok("a feint with two fingers or one")
  }

  // ---- Serves ----
  for (const [shot, name] of [[DROP, "serveShort"], [CLEAR, "serveHigh"]]) for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 }); const t = new Thumbs()
    for (let k = 0; k < 400 && !m.hits; k++) {
      if (k === 60) { t.press(shot); t.drag(shot, { x, z }) }
      if (k === 62) { assert.equal(p.stroke, 0, "a press must not serve"); t.release(shot) }   // a flick: the serve waits for its mark
      sim.step(t.take(mine))
    }
    assert.equal(STROKES[m.last_stroke], name); assert(Math.abs(p.aim_x - x) < .03 && Math.abs(p.aim_z - z) < .03, `${name} to ${x} ${z}: ${p.aim_x} ${p.aim_z}`)
  }
  ok("serves go to their mark")

  // ---- A block, a shuttle flying out, a shot held for too long ----
  {
    const r = rally(FAST, (t, k) => { t.run = m.cue < 8 ? walk() : 0; if (k === 6) { t.press(DROP); t.drag(DROP, { x: -1, z: 0 }) } }, { at: -.3 })
    assert.equal(r.stroke, "block")
    // The thumb is still down: the next shuttle does not load by itself, and nothing else stays down either.
    setM({ hitter: 0 }); r.t.take(mine); setM({ hitter: 1 }); r.t.run = 0
    assert.equal(r.t.take(mine) & 255, 0, "a played shot has to be pressed again")
    // Standing right under it without a shot, it falls.
    feed({ last: 3, z: 6.6, s: { y: 2.4, z: -5, vy: 16, vz: 42 } }, { x: 0 }); const t = new Thumbs(), hits = m.hits
    while (m.phase === 1) { t.run = walk(0, 6.6); sim.step(t.take(mine)) }
    assert(m.hits === hits && m.hitter === 1 && !m.land_in && m.winner === 0 && p.stroke === 0, `a shuttle nobody plays flies out: ${JSON.stringify([m.hits - hits, m.hitter, m.land_in, m.winner, p.stroke, m.land_z])}`)
    for (const shot of [DROP, CLEAR, SMASH]) { t.press(shot); t.drag(shot, { x: 1, z: 1 }) } t.jump(); t.run = 9; t.clear()
    assert.equal(t.take(mine), APART, "nothing stays down")
    ok("blocks, lets go and forgets")
  }
}
