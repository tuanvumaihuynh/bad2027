// The last resorts: when dives, shots between the legs and behind the back happen, and what they are worth.
// The user here starts late, then runs at everything with a shot held.
// Usage: node sim/saves.mjs [matches]
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { pace, SAVES, Sim, SMASHES } from "../web/src/sim.ts"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { sim, m, o, p, play, pct, setM, setP, setS } from "./match.mjs"
import { usual } from "./usual.mjs"
const HARD = [5, 10], DROP = 32, CLEAR = 16, SMASH = 64, SHOTS = 112, AIM = 15
const to = (x, z, q = p) => (x < q.x - .1 ? 1 : x > q.x + .1 ? 2 : 0) | (z < q.z - .1 ? 4 : z > q.z + .1 ? 8 : 0)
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
// The same keys twice, with saves and without: where one began, the match without it must not have played a stroke.
// The rival smashes or drops from the back, the user stands anywhere, starts late and holds or lets go of `key`.
// With `then` that key is pressed too soon after a failed block for the first to be up.
async function replayed(key, held, stroke, n, then = 0) {
  const r = { saves: 0, stroke: 0, after: 0, lost: 0 }, plain = await Sim.from(await readFile(new URL("../web/public/sim.wasm", import.meta.url))), q = plain.players[0], f = plain.m
  let seed = 1
  const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
  for (let k = 0; k < n; k++) {
    seed = 13 + k*7919; rnd()
    const x = (rnd() - .5)*3, wait = stroke === 4 ? .45 + .5*rnd() : .45*rnd(), off = (rnd() - .5)*.06, keys = []
    sim.init({ seed: 1 + k, level: 1, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS[PLAYER_IDS[k % PLAYER_IDS.length]])
    setM({ phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, timer: 0 }); setS({ x, y: 2.7, z: -4.6, vx: 0, vy: 0, vz: 0 })
    setP(0, { x: (rnd() - .5)*3.4, z: 2 + rnd()*3.2, leave: 1 }); setP(1, { x, z: -5, cx: x, cy: 2.7, cz: -4.6, lead: .12, t: 0, hit: 0, charge: 1, quality: 1, stroke, aim_x: (rnd() - .5)*1.9 })
    plain.raw().set(sim.raw()); plain.raw()[6 + 2*Object.keys(p).length + Object.keys(m).indexOf("plain")] = 1
    let done = false, met = false, late = 0, whiffs = f.whiffs
    for (let i = 0; i < 260; i++) {
      const near = f.cue < 8, on = f.hitter === 1 && f.phase === 1 && i/120 > wait
      done ||= !held && near && f.cue <= off
      keys.push(on ? to(near ? f.spot_x : f.land_x, near ? f.spot_z : f.land_z, q) | (done || late > 7 ? 0 : key) | (late > 4 && late < 14 ? then : 0) : 0)
      const hits = f.hits
      plain.step(keys[i]); met ||= hits > 0 && f.hits > hits && f.hitter === 0
      if (late || then && f.whiffs > whiffs) late++
    }
    let saved = false, hit = false
    for (const k of keys) { const hits = m.hits; sim.step(k); saved ||= p.save > 0; hit ||= hits > 0 && m.hits > hits && m.hitter === 0 }
    r.saves += saved; r.stroke += saved && met; r.after += met && late > 4; r.lost += met && !hit && !saved
  }
  return r
}
function run(level, n) {
  const side = () => ({ n: 0, met: 0, in: 0, stays: 0, won: 0, hard: 0, rash: 0, kinds: {} }), r = { user: side(), rival: side(), plain: 0, plainWon: 0, points: 0, stam: 0 }
  let was = [0, 0], hits = 0, last = [false, false], plain = false
  const reset = () => { hits = 0; last = [false, false]; plain = false }
  const watch = {
    reset,
    observe() {
      for (const [i, [q, t]] of [[p, r.user], [o, r.rival]].entries()) {
        if (q.save > 0 && was[i] <= 0) {
          t.n++; t.kinds[SAVES[q.save]] = (t.kinds[SAVES[q.save]] || 0) + 1; t.hard += HARD.includes(m.last_stroke) || m.counter; t.rash += m.last_stroke === 10 || m.counter
        }
        was[i] = q.save
      }
      if (m.phase === 1 && m.hits !== hits) {
        hits = m.hits; const i = m.hitter, q = i ? o : p, t = i ? r.rival : r.user
        if (last[i] === true && !(q.save > 0)) { t.stays++; last[i] = 2 }
        if (q.save > 0) { t.met++; t.in += m.land_in; last[i] = true } else if (!i && !m.served) plain = true
      }
    },
    point() {
      r.points++; r.user.won += !!last[0] && m.winner === 0; r.rival.won += !!last[1] && m.winner === 1; r.rival.stays += last[1] === true && m.winner === 1
      if (plain && !last[0]) { r.plain++; r.plainWon += m.winner === 0 }
      reset(); hits = m.hits
    },
  }
  for (let g = 0; g < n; g++) play(87 + 47*g, level, chaser(325 + 123*g), [PLAYER_IDS[g % PLAYER_IDS.length], PLAYER_IDS[(g*3 + 1) % PLAYER_IDS.length]], watch)
  return r
}
// One shot by the user at a computer that stands at the back and has been sent the wrong way, `n` times.
function tricked(level, stroke, n) {
  const r = { saves: 0, met: 0, able: 0, out: 0 }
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
      if (!saved && o.save > 0) { saved = true; r.able += able(before); r.out += !m.land_in }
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
if (workerData?.key) parentPort.postMessage([await replayed(workerData.key, true, 5, 800), await replayed(workerData.key, false, 5, 800), await replayed(workerData.key, true, 4, 800), await replayed(workerData.key, false, 4, 800), await replayed(DROP, true, 5, 800, workerData.key === DROP ? 0 : workerData.key)])
else if (!isMainThread) parentPort.postMessage({ ...run(workerData.level, workerData.n), drop: tricked(workerData.level, 4, 600), smash: tricked(workerData.level, 5, 600) })
else {
  const n = Number(process.argv[2] || 120)
  const work = workerData => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData }).on("message", ok).on("error", no))
  const [again, all] = await Promise.all([Promise.all([DROP, CLEAR, SMASH].map(key => work({ key }))), Promise.all([0, 1, 2].map(level => work({ level, n })))])
  for (const [i, key] of ["J", "K", "L"].entries()) {
    const [held, tapped, drop, short, then] = again[i]
    console.log(`the same keys without saves, ${key}: at smashes ${held.stroke} of ${held.saves} saves took a stroke's place held, ${tapped.stroke} of ${tapped.saves} let go; at drops ${drop.stroke} of ${drop.saves} and ${short.stroke} of ${short.saves}; pressed after a failed block ${then.lost} of ${then.after} strokes lost, ${then.stroke} to a save`)
    // A dive that began before the second key went down is no fault.
    assert(again[i].every(r => (r === then || !r.stroke) && !r.lost), "a save took the place of an ordinary stroke")
    assert(key === "J" || then.after > 5, "these must be strokes after a failed block")
    assert(drop.saves > 3 && (key === "J" ? held.saves > 10 : !held.saves && !tapped.saves), "against a smash only J saves")
  }
  const say = t => !t.n ? "nothing" : `${(t.n/n).toFixed(1)} a match ${JSON.stringify(t.kinds)}, met ${pct(t.met, t.n)}, in ${pct(t.in, t.n)}, still in the rally after the next shot ${pct(t.stays, t.n)}, point won ${pct(t.won, t.n)}, against smashes ${t.hard}`
  for (const [level, name] of ["Rookie", "Pro", "Ace"].entries()) {
    const { drop, smash, user, rival, plain, plainWon, points } = all[level]
    console.log(name.padEnd(6), `the user saves ${say(user)}; points without a save won ${pct(plainWon, plain)} of ${plain}/${points}`)
    console.log("".padEnd(6), `the computer saves ${say(rival)}; sent the wrong way it meets ${drop.met} of 600 drops, ${drop.saves} of them like this, and ${smash.met} smashes, ${smash.saves} like this, ${drop.out + smash.out} of all flying out`)
    assert(user.n > .2*n && user.n < 2.5*n && user.met > .75*user.n && user.in > .8*user.met, "a save is a rare thing, but one that works")
    assert(user.won/user.n < plainWon/plain, "a save must not be a better way to play")
    const [lo, hi] = [[0, .2], [.05, .7], [.5, 2]][level]
    assert(rival.n >= lo*n && rival.n <= hi*n, `the computer throws itself ${(rival.n/n).toFixed(2)} times a match at ${name}`)
    assert(!rival.rash, "nobody saves a kill or a counter-drive like this")
    assert(rival.n < 20 || rival.stays > .2*rival.n && rival.stays < .6*rival.n && rival.won < .4*rival.n, "its save is a way to stay in, not a wall")
    assert.equal(drop.able + smash.able, 0, "the computer dived for one it would have hit anyway")
  }
  practice()
  for (const shot of ["drop", "smash"]) assert(all[0][shot].saves < all[1][shot].saves && all[1][shot].saves < all[2][shot].saves, "the better the computer, the more often")
}
