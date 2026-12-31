// How long the legs take, and how smoothly they start again after a hit. Keys only, through the built wasm.
import assert from "node:assert/strict"
import { sim, m, p, setP, setM, setS } from "./match.mjs"
const W = 4, S = 8, SMASH = 5, NET = 7, CLEAR = 3
// The user meets the shuttle at (0, cy, cz) after a swing of 0.18 s, then `keys(t)` runs, t seconds from the hit.
function after(stroke, cz, keys, { stam = 1, jump = false, x = 0, me = {}, until = () => false, secs = 2.5 } = {}) {
  sim.init({ seed: 5, level: 0, style: 0, target: 11, need: 1 })
  const low = stroke === NET, c = { cx: x, cy: low ? 1.3 : 2.5 + (jump ? .5 : 0), cz }
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 8, timer: 0 })
  setS({ x, y: c.cy, z: cz, vx: 0, vy: 0, vz: 0 }); setP(1, { x: 3.4, z: -6.5 })
  setP(0, { ...c, x: x - (low ? .62 : .15), z: cz + (low ? .55 : .38), y: jump ? .35 : 0, vy: jump ? 2.1 : 0, stroke, lead: .18, t: 0, hit: 0, quality: 1, charge: 1, stam, ...me })
  const trail = []
  let hit = -1
  for (let k = 0; k < 120*secs; k++) {
    const t = hit < 0 ? (k - 21)/120 : (k - hit)/120
    sim.step(keys(t)); setP(0, { stam }); setP(1, { think: 9 })   // the rival never moves
    if (hit < 0 && m.hitter === 0) hit = k
    trail.push({ t: hit < 0 ? t : (k - hit)/120, x: p.x, z: p.z, vx: p.vx, vz: p.vz, y: p.y })
    if (hit >= 0 && until()) break
  }
  assert(hit >= 0, "the shot was hit")
  return trail
}
const time = (stroke, cz, to, keys, opt = {}) => after(stroke, cz, keys, { ...opt, until: () => cz > to ? p.z <= to : p.z >= to }).at(-1).t
// From where a smash at the back is hit it is 4.2 m to the net; from a net shot 2.2 m to the middle.
const toNet = (keys, opt) => time(SMASH, 5.5, 1.68, keys, opt), run = t => (t > 0 ? W : 0), into = () => W
const t = {
  smash: toNet(run), into: toNet(into), jump: toNet(run, { jump: true }), jumpInto: toNet(into, { jump: true }), tired: toNet(run, { stam: 0 }),
  clear: time(CLEAR, 5.5, 3.48, run), net: time(NET, 1, 3.75, t => (t > 0 ? S : 0)),
}
console.log("seconds from the hit:", Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "))
// An average player: quick enough to get in behind a smash, but a jump, tired legs and a heavy hit still cost something.
assert(t.smash > 1.1 && t.smash < 1.3 && t.net > .5 && t.net < .7 && t.clear < .8, "the legs are too slow or too fast")
assert(t.into < t.smash - .1 && t.jumpInto < t.jump - .1, "going in with the smash must gain a step")
assert(t.jump > t.smash + .03 && t.tired > t.smash + .2 && t.smash > time(CLEAR, 5.5, 1.68, run) + .03, "effort must cost time")

// The legs answer a key: seconds to nine tenths of full speed, to a stop, and to the same speed the other way.
{
  const v = [], still = { stroke: 0, vx: 0, vz: 0 }, steps = (key, test) => { let k = 0; while (!test()) { sim.step(key); assert(++k < 120, "the legs do not answer") } return k/120 }
  sim.init({ seed: 5, level: 0, style: 0, target: 11, need: 1 }); setM({ phase: 2, hitter: 1 }); setP(0, { ...still, x: 0, z: 6 })
  for (let k = 0; k < 60; k++) { sim.step(W); v.push(-p.vz) }
  const top = v.at(-1), go = v.findIndex(x => x > .9*top)/120, stop = steps(0, () => Math.abs(p.vz) < .05); setP(0, { vz: -top })
  const turn = steps(S, () => p.vz > .9*top)
  console.log(`legs answer: start ${go.toFixed(2)}, stop ${stop.toFixed(2)}, turn round ${turn.toFixed(2)} s, top ${top.toFixed(1)} m/s`)
  assert(go < .18 && stop < .2 && turn < .36, "starts, stops and turns are late")
}

// No brake after a hit: whoever keeps running only gets faster, and the push comes back without a jerk.
for (const [name, stroke, cz, key, jump] of [["smash", SMASH, 5.5, W], ["jump smash", SMASH, 5.5, W, true], ["clear", CLEAR, 5.5, W], ["net shot", NET, 1, S]]) {
  const run = after(stroke, cz, () => key, { jump, secs: 1.2 }).filter(q => q.t >= 0), v = run.map(q => q.vz*(key === W ? -1 : 1)), top = Math.max(...v), on = v.findIndex(x => x > top - .2)
  assert(v.every((x, i) => !i || x >= v[i-1] - 1e-9), `running on after a ${name} is braked`)
  if (jump) continue   // the feet push at once on landing, which is a step up and not a jerk
  const push = v.slice(0, on).map((x, i, a) => i ? (x - a[i-1])*120 : NaN).slice(1)
  assert(push.length > 8 && push.every((a, i) => !i || Math.abs(a - push[i-1]) < 1), `the legs jerk after a ${name}`)
}
// A diagonal gets no more push than a straight line.
{
  const speed = keys => { const q = after(CLEAR, 5.5, t => (t > 0 ? keys : 0), { secs: .4 }).at(-1); return Math.hypot(q.vx, q.vz) }
  assert(Math.abs(speed(W | 1) - speed(W)) < .05, "a diagonal starts quicker")
}
// Going in moves the body a little at the hit, never away from the shuttle.
for (const jump of [false, true]) {
  const [still, into] = [0, W].map(k => after(SMASH, 5.5, () => k, { jump, secs: .3 }).find(q => q.t >= 0))
  assert(still.z - into.z > .08 && still.z - into.z < .2 && into.vz < still.vz - .8, `the fall into the smash is ${(still.z - into.z).toFixed(2)} m at ${into.vz.toFixed(1)} m/s`)
}

// ---- Drifting back to the base ----
const rest = (stroke, cz, keys = () => 0, opt = {}) => after(stroke, cz, keys, { secs: 2.2, ...opt })
{
  const clear = rest(CLEAR, 5.5), net = rest(NET, 1), smash = rest(SMASH, 5.5), end = a => a.at(-1).z, fast = a => Math.max(...a.filter(q => q.t > 0).map(q => Math.hypot(q.vx, q.vz)))
  console.log("waits after a clear, a smash and a net shot at", [clear, smash, net].map(a => end(a).toFixed(2)).join(" "), "m, drifts at", fast(clear).toFixed(1), "m/s")
  assert(end(clear) < 4 && end(clear) > end(smash) + .2 && end(smash) > end(net) + .4 && end(net) > 2.3, "the base must follow the shot")
  assert(fast(clear) < 2.6, "the drift is a walk back, not a run")
  // A key takes over in the same step, and the place chosen by running is kept.
  const cut = rest(CLEAR, 5.5, t => (t > .5 && t < .8 ? S : 0)), at = cut.findIndex(q => q.t > .5)
  assert(cut[at-1].vz < -1 && cut[at+1].vz > cut[at-1].vz + .2, "a key must turn the drift at once")
  assert(Math.abs(end(cut) - cut.find(q => q.t > 1.2).z) < .01, "the drift pulls the player off the place they ran to")
  // A key still down from aiming at the hit is no such choice.
  assert(end(rest(CLEAR, 5.5, t => (t < .1 ? W : 0))) < 4)
  // Shift, a served shuttle and the rival's stroke leave the feet alone.
  assert(end(rest(CLEAR, 5.5, t => (t > 0 ? 256 : 0))) > 5.5)
  sim.init({ seed: 5, level: 0, style: 0, target: 11, need: 1 })
  while (m.phase === 0 || m.hits < 1) sim.step(!m.server && m.timer > 1 ? 32 : 0)
  if (!m.hitter) { const z = p.z; for (let k = 0; k < 40 && !m.hitter; k++) sim.step(0); assert(Math.abs(p.z - z) < .05, "a serve is no rally shot to drift after") }
}
console.log("ok running times, no brake after a hit, going in, and the drift back")
