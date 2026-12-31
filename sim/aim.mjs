// Where the aim of a shot starts and how fast the keys move it. Keys only, through the built wasm.
import assert from "node:assert/strict"
import { sim, m, p, setP, setM, setS } from "./match.mjs"
const LEFT = 1, RIGHT = 2, UP = 4, CLEAR = 16, DROP = 32, SMASH = 64, LINE = 2.59, BACK = 6.7
// A high shuttle to the back, or one that drops short at `x`. `aim` puts the user in the ring.
const BACKCOURT = { last: 3, z: 5.6, s: { y: 2.4, z: -5, vy: 16, vz: 23 } }, NET = { last: 7, z: 2, s: { y: 1.5, z: -.9, vy: 4.2, vz: 2.1 } }
function feed({ last, z, s }, x = 0, at = x, seed = 5) {
  sim.init({ seed, level: 1, style: 0, target: 11, need: 1 })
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
const span = (marks, i, a, b) => reach(marks, i, v => Math.abs(v) >= b) - reach(marks, i, v => Math.abs(v) >= a)
const out = aim(BACKCOURT, CLEAR, () => RIGHT), deep = aim(BACKCOURT, CLEAR, () => UP), drop = aim(NET, DROP, () => RIGHT, 0, .5)
// From the line on one side to the line on the other.
let there = 0
const over = aim(BACKCOURT, CLEAR, () => { if (!there && m.mark_x > -LINE) return LEFT; there ||= 1; return RIGHT }, 0, 1.1), left = over.findIndex(a => a[0] <= -LINE), across = (over.findIndex((a, k) => k > left && a[0] >= LINE) - left)/120
const t = { line: reach(out, 0, v => v >= LINE), last: span(out, 0, .8*2.8, LINE), across, deep: reach(deep, 1, v => v <= -BACK), net: reach(drop, 0, v => v >= LINE) }
console.log("aim, seconds:", Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "))
assert(Math.abs(t.line - .4) < .04 && Math.abs(t.last - .09) < .025 && Math.abs(t.across - .57) < .05, "the aim is too quick or too slow")
assert(t.deep > .22 && t.net < .6*t.line, "slower near the back line, quicker at the net")
assert(out.at(-1)[0] > LINE + .1 && deep.at(-1)[1] < -BACK - .1, "holding on goes over the line")
for (const [marks, i] of [[out, 0], [deep, 1], [over, 0], [drop, 0]]) {
  const v = marks.map((a, k) => k ? Math.abs(a[i] - marks[k-1][i])*120 : 0).slice(1, -1)
  assert(v.every((x, k) => !k || k === left || x === 0 || !v[k+1] || Math.abs(x - v[k-1]) < 5), "the aim changes pace in steps")
}

// At the net a shot without a direction goes straight ahead, inside the line. From the back it starts in the middle.
for (const [from, shot] of [[NET, DROP], [NET, CLEAR], [NET, SMASH], [BACKCOURT, DROP], [BACKCOURT, CLEAR], [BACKCOURT, SMASH]]) for (const x of [-2.5, -1.6, 0, 1.2, 2.5]) {
  const marks = aim(from, shot, () => 0, x, .2), want = from === NET ? Math.max(.35 - LINE, Math.min(LINE - .35, p.cx)) : 0
  assert(Math.abs(marks.at(-1)[0] - want) < 1e-6, `from ${x} the aim starts at ${marks.at(-1)[0].toFixed(2)}`)
}
// Rolling onto another button keeps the aim, and a contact that moves does not drag an aim that has begun.
{
  feed(NET, 1.5); while (!m.lock) sim.step(DROP)
  for (let k = 0; k < 6; k++) sim.step(DROP | LEFT)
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
console.log("ok where the aim starts and how fast it moves")
