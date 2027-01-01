// Where the aim of a shot starts and how fast the keys move it. Keys only, through the built wasm.
import assert from "node:assert/strict"
import { PLAYERS } from "../web/src/roster.ts"
import { STROKES } from "../web/src/sim.ts"
import { sim, m, p, play, setP, setM, setS } from "./match.mjs"
const LEFT = 1, RIGHT = 2, UP = 4, CLEAR = 16, DROP = 32, SMASH = 64, LINE = 2.59, BACK = 6.7, STOP = .12
// A high shuttle to the back, or one that drops short at `x`. `aim` puts the user in the ring.
const BACKCOURT = { last: 3, z: 5.6, s: { y: 2.4, z: -5, vy: 16, vz: 23 } }, NET = { last: 7, z: 2, s: { y: 1.5, z: -.9, vy: 4.2, vz: 2.1 } }
function feed({ last, z, s }, x = 0, at = x, seed = 5) {
  sim.init({ seed, level: 1, target: 11, need: 1 })
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: last, timer: 0 }); setS({ x, vx: 0, ...s }); setP(0, { x: at, z, think: 0 }); setP(1, { x: 0, z: -4 })
}
// Loads a shot, waits for the lock and returns the mark after every step of `keys(k)`.
function aim(from, shot, keys, x = 0, secs = .8) {
  feed(from, x); let i = 0
  while (!m.lock) { sim.step(shot); if (m.cue < 8) setP(0, { x: m.spot_x, z: m.spot_z }); assert(++i < 200, "the aim never unlocks") }
  const marks = [[m.mark_x, m.mark_z]]
  for (let k = 0; k < secs*120 && !p.stroke && m.hitter; k++) { sim.step(shot | keys(k)); marks.push([m.mark_x, m.mark_z]) }
  return marks
}
const reach = (marks, i, test) => { const k = marks.findIndex(a => test(a[i])); assert(k >= 0, "the aim never gets there"); return k/120 }
const out = aim(BACKCOURT, CLEAR, () => RIGHT, 0, 1), deep = aim(BACKCOURT, CLEAR, () => UP, 0, 1), drop = aim(NET, DROP, () => RIGHT, 0, .5)
// To a good width or length, short of the lines, and from one side to the other.
const WIDE = 2.25, LONG = 6.45
let there = 0
const over = aim(BACKCOURT, CLEAR, () => { if (!there && m.mark_x > -WIDE) return LEFT; there ||= 1; return RIGHT }, 0, 1), left = over.findIndex(a => a[0] <= -WIDE), across = (over.findIndex((a, k) => k > left && a[0] >= WIDE) - left)/120
const t = { wide: reach(out, 0, v => v >= WIDE), across, long: reach(deep, 1, v => v <= -LONG), stop: reach(deep, 1, v => v <= STOP - BACK + .001), net: reach(drop, 0, v => v >= WIDE) }
console.log("aim, seconds:", Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "))
assert(t.wide < .45 && t.across < .65 && t.long > .15 && t.long < .4 && t.net < .28, "the aim is too slow")
assert(t.stop > t.long + .2, "the aim does not creep near the line")
for (const [marks, i] of [[out, 0], [deep, 1], [over, 0], [drop, 0]]) {
  const v = marks.map((a, k) => k ? Math.abs(a[i] - marks[k-1][i])*120 : 0).slice(1, -1)
  assert(v.every((x, k) => !k || k === left || x === 0 || !v[k+1] || Math.abs(x - v[k-1]) < 5), "the aim changes pace in steps")
}

// However long a key is held, the mark stays in the court, and so does every shot played well from a good spot.
// Played on the run or spent, the same shot goes out now and then.
{
  const LOW = { last: 7, z: 2.4, s: { y: 1.5, z: -.9, vy: 4.2, vz: 2.1 } }, HIGH = { last: 4, z: 3.6, s: { y: 2.4, z: -4, vy: 3, vz: 17 } }, n = 120, row = []
  const outs = (name, from, shot, key, { off = 0, stam = 1, run = 0 } = {}) => {
    let out = 0
    for (let k = 0; k < n; k++) {
      feed(from, key === UP ? (k*.618 % 1 - .5)*2.4 : 0, undefined, 1 + 7919*k); const err = off + (k*.414 % 1 - .5)*.08; let done = false
      while (m.phase === 1 && m.hitter) {
        if (m.cue < 8 && !m.lock) setP(0, { x: m.spot_x, z: m.spot_z }); setP(0, { stam }); if (run && p.stroke) setP(0, { vx: run })
        done ||= p.hold && m.cue <= err; sim.step((done ? 0 : shot) | (m.lock ? key : 0))
        if (m.lock) assert(Math.abs(m.mark_x) < LINE - STOP + 1e-9 && -m.mark_z < BACK - STOP + 1e-9, `${name}: aimed at ${m.mark_x.toFixed(2)}, ${m.mark_z.toFixed(2)}`)
      }
      assert(m.hitter || name.startsWith(STROKES[m.last_stroke]), `${name}: played a ${STROKES[m.last_stroke]}`)
      out += !m.hitter && !m.land_in && m.land_z < -.3
    }
    return out/n
  }
  for (const [name, from, shot, key] of [["clear long", BACKCOURT, CLEAR, UP], ["smash long", BACKCOURT, SMASH, UP], ["lift long", LOW, CLEAR, UP], ["clear wide", BACKCOURT, CLEAR, RIGHT], ["smash wide", BACKCOURT, SMASH, RIGHT], ["drop wide", BACKCOURT, DROP, RIGHT],
    ["net wide", LOW, DROP, RIGHT], ["lift wide", LOW, CLEAR, RIGHT], ["drive long", LOW, SMASH, UP], ["drive wide", LOW, SMASH, RIGHT], ["kill long", HIGH, SMASH, UP], ["kill wide", HIGH, SMASH, RIGHT]]) {
    const wide = key === RIGHT, well = outs(name, from, shot, key), late = outs(name, from, shot, key, { off: -.09 }), spent = outs(name, from, shot, key, { stam: .02 }), run = wide ? outs(name, from, shot, key, { run: 3.5 }) : 1
    row.push(`${name} ${[well, late, run, spent].map(v => Math.round(v*100)).join("/")}%`)
    assert(well <= (from === HIGH ? .05 : .01), `${name}: ${Math.round(well*100)}% out though played well`); assert((spent > .08 || name === "drive long") && run > .1, `${name}: tired or on the run it must stay a risk`)
    if (wide) assert(late < .6, `${name}: a late one mostly falls short instead, see timing.mjs`)
  }
  console.log("aimed as far as it goes, out when played well / late / on the run / spent:", row.join(", "))
}
// A tap moves the aim a little, and a smash starts nearer the middle of the court and early.
{
  for (const [key, i] of [[RIGHT, 0], [LEFT, 0]]) { const d = Math.abs(aim(BACKCOURT, SMASH, k => k < 7 ? key : 0, 0, .3).at(-1)[i]); assert(d > .05 && d < .3, `a tap moves the aim ${d.toFixed(2)} m`) }
  feed(BACKCOURT); while (!m.lock) sim.step(m.cue < .9 ? SMASH | (m.spot_z > p.z + .3 ? 8 : 0) : 0)
  console.log(`a smash can be aimed ${m.cue.toFixed(2)} s ahead, from ${(-m.mark_z).toFixed(2)} m past the net`)
  assert(m.cue > .55 && m.mark_z > -4.5 && m.mark_x === 0)
}
// The mark of a smash is where it lands: also short, where the net leaves it no steeper way.
for (const key of [0, 8, UP, RIGHT]) for (const jump of [0, 128]) for (const vz of [19, 23, 27]) {
  feed({ ...BACKCOURT, s: { ...BACKCOURT.s, vz } }); let i = 0
  while (m.hitter) { if (m.cue < 8 && !m.lock) setP(0, { x: m.spot_x, z: m.spot_z }); sim.step((m.cue > 0 && !p.stroke ? SMASH : 0) | (m.lock ? key : 0) | (m.cue < .12 && m.cue > .1 ? jump : 0)); assert(++i < 400) }
  assert.equal(p.stroke, 5); const off = Math.hypot(m.land_x - m.mark_x, m.land_z - m.mark_z)
  assert(off < .3, `a smash marked ${(-m.mark_z).toFixed(2)} m lands ${off.toFixed(2)} m off`)
  assert(m.last_speed*3.6 > 170, `a clean smash of ${(m.last_speed*3.6).toFixed(0)} km/h`)
}

// Met low, the net pushes a smash deep, with a jump most of all: it still lands in the court, where the mark is, and
// the first touch forward moves the mark.
{
  let low = 0, pushed = 0, longest = 0
  for (const id of ["wey", "axelson", "yong", "marinn"]) for (const vy of [2.5, 3, 3.5, 4]) for (const vz of [18, 20, 22, 24]) for (const jump of [0, 128]) for (const key of [0, UP, LEFT, RIGHT]) {
    feed({ last: 3, z: 3, s: { y: 1.8, z: -2, vy, vz } }); sim.player(0, PLAYERS[id]); let i = 0, moved = -1, held = 0, from = 0
    while (m.hitter && m.phase === 1 && ++i < 400) {
      if (m.cue < 8 && !m.lock) setP(0, { x: m.spot_x, z: m.spot_z })
      const aims = m.lock && STROKES[m.shot] === "smash" && key
      if (aims && !held++) from = m.mark_z
      sim.step((m.cue > 0 && !p.stroke ? SMASH : 0) | (aims ? key : 0) | (m.cue < .2 && m.cue > .18 ? jump : 0))
      if (moved < 0 && held && m.mark_z < from - 1e-4) moved = held
    }
    if (m.hitter || STROKES[p.stroke] !== "smash" || p.cy > 2.4) continue
    low++; longest = Math.max(longest, m.near); assert(-m.mark_z <= BACK - STOP + 1e-9, `${id}: a low smash is aimed ${(-m.mark_z).toFixed(2)} m deep`)
    assert(m.land_z > -BACK && Math.abs(m.land_z - m.mark_z) < .35, `${id}: a low smash marked ${(-m.mark_z).toFixed(2)} m lands at ${(-m.land_z).toFixed(2)} m`)
    assert(Math.abs(m.land_x) < LINE && Math.abs(m.land_x - m.mark_x) < .3, `${id}: a low smash marked ${m.mark_x.toFixed(2)} m wide lands at ${m.land_x.toFixed(2)} m`); if (key === UP && m.near > 4.4 && from > .1 - BACK) { pushed++; assert(moved > 0 && moved < 4, `${id}: forward moves the mark only at step ${moved}`) }
  }
  console.log(`${low} smashes met low, pushed up to ${longest.toFixed(2)} m deep, ${pushed} of them aimed on from there`)
  assert(low > 20 && pushed > 3)
}

// At the net a shot without a direction goes straight ahead, inside the line. From the back it starts in the middle.
for (const [from, shot] of [[NET, DROP], [NET, CLEAR], [NET, SMASH], [BACKCOURT, DROP], [BACKCOURT, CLEAR], [BACKCOURT, SMASH]]) for (const x of [-2.5, -1.6, 0, 1.2, 2.5]) {
  const marks = aim(from, shot, () => 0, x, .2), want = from === NET ? Math.max(.35 - LINE, Math.min(LINE - .35, p.cx)) : 0
  assert(Math.abs(marks.at(-1)[0] - want) < 1e-6, `from ${x} the aim starts at ${marks.at(-1)[0].toFixed(2)}`)
}
// Rolling onto another button keeps the aim, and a contact that moves does not drag an aim that has begun.
{
  feed(NET, 1.5); while (!m.lock) sim.step(DROP)
  for (let k = 0; k < 12; k++) sim.step(DROP | LEFT)
  const mark = m.mark_x
  assert(mark < .9); sim.step(CLEAR); assert.equal(p.hold, 1); assert.equal(m.mark_x, mark); setP(0, { x: .8 }); sim.step(CLEAR); assert.equal(m.mark_x, mark)
}
// Forward in the middle of a smash is the step in, not a longer smash.
{
  feed(BACKCOURT); while (!p.stroke) { if (m.cue < 8) setP(0, { x: m.spot_x, z: m.spot_z }); sim.step(m.cue > 0 ? SMASH : 0) }
  assert.equal(p.stroke, 5)
  const mark = m.mark_z; while (m.hitter) sim.step(UP); assert.equal(m.mark_z, mark); assert(p.vz < -1)
}
// Ordinary scatter keeps such a net shot in, also after a run and right beside the line.
{
  let good = 0, off = 0; const n = 400
  for (let k = 0; k < n; k++) {
    const x = (k*.618 % 1 - .5)*5, at = x + (k*.414 % 1 - .5)*2.4; feed(NET, x, at, 1 + 7919*k); let done = false
    const err = ((k*.732 % 1) - .5)*.12
    while (m.phase === 1 && m.hitter) { const run = !m.lock && m.cue < 8 ? m.spot_x < p.x - .12 ? LEFT : m.spot_x > p.x + .12 ? RIGHT : 0 : 0; done ||= p.hold && m.cue <= err; sim.step(run | (done ? 0 : DROP)) }
    if (!m.hitter) { good += m.land_in; off += Math.abs(m.land_x - p.cx) }
  }
  console.log(`straight net shots: ${(100*good/n).toFixed(1)}% in, ${(off/n).toFixed(2)} m off the straight line`)
  assert(good > .97*n && off/n < .4)
}

// Someone who runs up with the keys down and needs a tenth of a second to change over still has time to aim, both ways.
// That is about the keys, so the rival plays all-round. The real Chong Wey clears low and fast and smashes more: he leaves less
// time and wins more shuttles outright, within limits of his own. The keys go over as surely as before.
for (const styles of [{}, undefined]) {
  const rows = { drop: [], clear: [], net: [], lift: [] }, mid = a => a.sort((x, y) => x - y)[a.length >> 1]
  let shots = 0, missed = 0, turned = 0
  for (let g = 1; g <= 36; g++) {
    let hits = -1, wait = 0, to = 1, from = 0, near = 0, held = 0, done = false, t = 0, side = 0
    play(g*7919, 1, () => {
      t++
      if (!m.phase) return !m.server && m.timer > .5 && m.timer < .6 ? DROP : 0
      if (m.phase !== 1) return 0
      if (hits !== m.hits) { hits = m.hits; wait = .24; to = (g + hits) % 4 < 2 ? 1 : -1; from = near = held = side = 0; done = false }
      const go = (x, z) => (x < p.x - .12 ? LEFT : x > p.x + .12 ? RIGHT : 0) | (z < p.z - .12 ? UP : z > p.z + .12 ? 8 : 0)
      if (!m.hitter) return m.tell ? 0 : go(0, 3.4)
      if ((wait -= 1/120) > 0 || done) return 0
      if (m.lock && !from) { from = t; side = m.side }
      if (Math.hypot(m.spot_x - p.x, m.spot_z - p.z) < .3 && !near) near = t
      if (m.cue < .7 && !held) held = hits % 4 < 2 ? DROP : CLEAR
      const at = Math.min(from || Infinity, near || Infinity), k = t - at > 12 ? Math.abs(m.mark_x) > 2.3 && Math.sign(m.mark_x) === to ? 0 : to > 0 ? RIGHT : LEFT : go(m.spot_x, m.spot_z)
      if (held && m.cue <= 0) done = true
      return done ? k : k | held
    }, ["dang", "wey"], { reset() {}, point() {}, observe() {
      if (m.hits === hits || m.hitter || m.served || hits < 0 || !from) return
      shots++; turned += side && (p.backhand ? -1 : 1) !== side; rows[STROKES[m.last_stroke]]?.push([(t - from)/120, m.mark_x*to])
    } }, 11, styles)
    missed += m.whiffs
  }
  const time = Object.fromEntries(Object.entries(rows).map(([k, a]) => [k, mid(a.map(r => r[0]))])), out = Object.fromEntries(Object.entries(rows).map(([k, a]) => [k, a.filter(r => r[1] > 2).length/a.length]))
  console.log(`running with the keys down${styles ? "" : " against a fast rival"}, seconds to aim:`, Object.entries(time).map(([k, v]) => `${k} ${v.toFixed(2)} (${Math.round(out[k]*100)}% reach the side)`).join(", "), `| ${turned} other hands than shown, ${missed} missed in ${shots}`)
  assert(!turned, "taking over early costs the hand")
  if (!styles) {
    assert(time.drop >= .55 && time.clear >= .7 && time.net >= .4 && time.lift >= .4, "a fast rival leaves no time to aim")
    assert(out.drop > .7 && out.clear > .9 && out.net > .45 && out.lift > .35, "a side line is out of reach against a fast rival")
    assert(missed < .08*shots, "a fast rival wins too many shuttles outright")
    continue
  }
  assert(time.drop >= .8 && time.clear >= .8 && time.net >= .4 && time.lift >= .4, "the keys go over to aiming too late")
  // Some low shuttles come too fast for the far line; at the net half a second is just enough. Everything else leaves time for both.
  assert(out.drop > .75 && out.clear > .9 && out.net > .5 && out.lift > .35, "a side line is out of reach in time")
  assert(missed < .05*shots, "taking over early costs the shuttle")
}
// Keys that never come up do not aim at first. Then a sideways one joins in, but not one along the court.
for (const [key, moves] of [[RIGHT, true], [LEFT, true], [UP, false], [8, false]]) {
  feed(BACKCOURT); while (m.cue > 8) sim.step(0)
  setP(0, { x: m.spot_x + (key === RIGHT ? -1.8 : key === LEFT ? 1.8 : 0), z: m.spot_z + (key === UP ? 1.8 : key === 8 ? -1.8 : 0) })
  while (!m.lock) sim.step(CLEAR | key)
  const x = m.mark_x, z = m.mark_z; for (let k = 0; k < 26; k++) sim.step(CLEAR | key)
  assert(m.mark_x === x && m.mark_z === z, "a key still down aims by accident")
  for (let k = 0; k < 12; k++) sim.step(CLEAR | key)
  assert(moves ? (m.mark_x - x)*(key === RIGHT ? 1 : -1) > .1 : m.mark_z === z, "a kept key does the wrong thing")
}
console.log("ok where the aim starts and how fast it moves")
