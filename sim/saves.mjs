// The last resorts: when dives, shots between the legs and behind the back happen, and what they are worth.
// The user here starts late, then runs at everything with a shot held.
// Usage: node sim/saves.mjs [matches]
import assert from "node:assert/strict"
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { pace, SAVES, SMASHES, STROKES } from "../web/src/sim.ts"
import { PLAYER_IDS } from "../web/src/roster.ts"
import { sim, m, o, p, play, pct, setM, setP, setS } from "./match.mjs"
import { usual } from "./usual.mjs"
const HARD = [5, 10], DROP = 32, CLEAR = 16, SHOTS = 112, AIM = 15
const to = (x, z) => (x < p.x - .1 ? 1 : x > p.x + .1 ? 2 : 0) | (z < p.z - .1 ? 4 : z > p.z + .1 ? 8 : 0)
function chaser(seed) {
  const base = usual(seed)
  let far = 0, held = 0, hits = -1, t = 0
  return () => {
    const k = base()
    if (hits !== m.hits) { hits = m.hits; far = held = t = 0 }
    t += 1/120
    if (m.phase !== 1 || m.hitter !== 1 || k & 256) return k
    if (HARD.includes(m.last_stroke) || m.counter) return k & SHOTS || k & AIM ? k & AIM | DROP : k
    if (t < .3 + (seed + hits*7) % 5 * .07) return 0
    far = m.cue > 8 ? far + 1 : 0
    if (far > 12 && !held && !p.stroke) held = m.hits % 2 ? DROP : CLEAR
    return held ? (m.cue > 0 ? held : 0) | (m.cue > 8 ? to(m.land_x, m.land_z) : k & AIM) : k
  }
}
// Whether the computer would have hit it in the ordinary way from this state.
function able(state) {
  const back = sim.raw().slice(), hits = m.hits
  sim.raw().set(state); setP(1, { save: -1 })
  while (m.phase === 1 && m.hits === hits) sim.step(0)
  const met = m.hits > hits
  sim.raw().set(back)
  return met
}
// Whether somebody who only ran on from this state and tapped as late as needed would have hit it in the ordinary way.
function ordinary(state) {
  const back = sim.raw().slice()
  let met = false
  for (const tap of [.12, .06, .02]) {
    sim.raw().set(state); const hits = m.hits
    for (let i = 0; i < 300 && !met && m.phase === 1 && m.hits === hits && !(p.save > 0); i++) {
      const near = m.cue < 8, go = to(near ? m.spot_x : m.land_x, near ? m.spot_z : m.land_z)
      sim.step(go | (near && m.cue <= tap ? DROP : 0))
      met = m.hits > hits && m.hitter === 0
    }
  }
  sim.raw().set(back)
  return met
}
function run(level, n) {
  const side = () => ({ n: 0, met: 0, in: 0, won: 0, hard: 0, ordinary: 0, kinds: {} }), r = { user: side(), rival: side(), plain: 0, plainWon: 0, points: 0, stam: 0 }
  let was = [0, 0], hits = 0, last = [false, false], plain = false, before = null
  const reset = () => { was = [0, 0]; hits = 0; last = [false, false]; plain = false; before = null }
  const watch = {
    reset,
    observe() {
      for (const [i, [q, t]] of [[p, r.user], [o, r.rival]].entries()) {
        if (q.save > 0 && was[i] <= 0) {
          t.n++; t.kinds[SAVES[q.save]] = (t.kinds[SAVES[q.save]] || 0) + 1; t.hard += HARD.includes(m.last_stroke) || m.counter
          if (!i && before) t.ordinary += ordinary(before)
        }
        was[i] = q.save
      }
      if (m.phase === 1 && m.hits !== hits) {
        hits = m.hits; const i = m.hitter, q = i ? o : p, t = i ? r.rival : r.user
        if (q.save > 0) { t.met++; t.in += m.land_in; last[i] = true } else if (!i && !m.served) plain = true
      }
      before = p.save <= 0 && m.phase === 1 && m.hitter === 1 && !p.stroke ? sim.raw().slice() : null
    },
    point() {
      r.points++; r.user.won += last[0] && m.winner === 0; r.rival.won += last[1] && m.winner === 1
      if (plain && !last[0]) { r.plain++; r.plainWon += m.winner === 0 }
      reset(); hits = m.hits
    },
  }
  for (let g = 0; g < n; g++) play(87 + 47*g, level, chaser(325 + 123*g), [PLAYER_IDS[g % 11], PLAYER_IDS[(g*3 + 1) % 11]], watch)
  return r
}
// One shot by the user at a computer that stands at the back and has been sent the wrong way, `n` times.
function tricked(level, stroke, n) {
  const r = { saves: 0, met: 0, able: 0 }
  for (let k = 0; k < n; k++) {
    const x = (k*.618 % 1 - .5)*3, q = k*.414 % 1
    sim.init({ seed: 1 + k*7919, level, style: 0, target: 11, need: 1 })
    setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 8, timer: 0 }); setS({ x, y: 2.6, z: 4.5, vx: 0, vy: 0, vz: 0 })
    setP(0, { x: x - .15, z: 4.9, cx: x, cy: 2.6, cz: 4.5, lead: .12, t: 0, hit: 0, charge: 1, stroke, quality: 1, aim_x: k % 2 ? .8 : -.8 }); setP(1, { x: 0, z: -4.4 - q })
    const hits = m.hits
    while (m.phase === 1 && m.hits === hits) sim.step(0)
    setP(1, { think: .3 + .25*q })
    let saved = false
    while (m.phase === 1 && m.hits === hits + 1) {
      const before = saved ? null : sim.raw().slice()
      sim.step(0)
      if (!saved && o.save > 0) { saved = true; r.able += able(before) }
    }
    r.saves += saved; r.met += m.hits > hits + 1
  }
  return r
}
// Practice against smashes, always late: what is left of a block that failed must not spoil the next shuttle.
function practice() {
  let late = 0, hits = 0, saves = 0, was = 0, t = 0
  sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 })
  for (let i = 0; i < 120*120; i++) {
    t = m.hitter === 1 && m.phase === 1 ? t + 1/120 : 0
    sim.feed(t > .05 + hits % 8 * .03 ? (m.cue < 8 ? to(m.spot_x, m.spot_z) : to(m.land_x, m.land_z)) | DROP : 0, SMASHES, 5, pace(20))
    late += p.save < 0 && was >= 0; saves += p.save > 0 && was <= 0; was = p.save
    if (m.hits !== hits) { hits = m.hits; if (m.hitter) assert(p.save >= 0, "a late block is still held against the user") }
  }
  console.log(`practice: ${late} blocks came too late, ${saves} saves after them`)
  assert(late > 5)
}
if (!isMainThread) parentPort.postMessage({ ...run(workerData.level, workerData.n), drop: tricked(workerData.level, 4, 600), smash: tricked(workerData.level, 5, 600) })
else {
  const n = Number(process.argv[2] || 40)
  const all = await Promise.all([0, 1, 2].map(level => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { level, n } }).on("message", ok).on("error", no))))
  const say = t => !t.n ? "nothing" : `${(t.n/n).toFixed(1)} a match ${JSON.stringify(t.kinds)}, met ${pct(t.met, t.n)}, in ${pct(t.in, t.n)}, point won ${pct(t.won, t.n)}, against smashes ${t.hard}`
  for (const [level, name] of ["Rookie", "Pro", "Ace"].entries()) {
    const { drop, smash, user, rival, plain, plainWon, points } = all[level]
    console.log(name.padEnd(6), `the user saves ${say(user)}; an ordinary stroke would have done for ${user.ordinary}; points without a save won ${pct(plainWon, plain)} of ${plain}/${points}`)
    console.log("".padEnd(6), `the computer saves ${say(rival)}; sent the wrong way it meets ${drop.met} of 600 drops, ${drop.saves} of them like this, and ${smash.met} smashes, ${smash.saves} like this`)
    assert(user.n > .2*n && user.n < 2.5*n && user.met > .85*user.n && user.in > .8*user.met, "a save is a rare thing, but one that works")
    assert.equal(user.ordinary, 0, "a save took the place of an ordinary stroke")
    assert(user.won/user.n < plainWon/plain, "a save must not be a better way to play")
    assert(!rival.hard && !smash.saves, "the computer saved a smash or a kill like this")
    assert(rival.n < .5*n && drop.saves > 2 && drop.saves < 100, "the computer does it seldom")
    assert.equal(drop.able, 0, "the computer dived for one it would have hit anyway")
  }
  practice()
  assert(all[0].drop.saves < all[1].drop.saves && all[1].drop.saves < all[2].drop.saves, "the better the computer, the more often")
}
