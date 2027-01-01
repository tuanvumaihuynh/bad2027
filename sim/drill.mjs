// The drills of the machine: where its smashes and drives go, whether a ready player can reach each of them, and what counts.
import assert from "node:assert/strict"
import { Drill } from "../web/src/drill.ts"
import { Fresh } from "../web/src/net/fresh.ts"
import { PLAYERS, RACKETS } from "../web/src/roster.ts"
import { DRILLS, FLATS, pace, PLACES, SMASHES, STROKES } from "../web/src/sim.ts"
import { sim, m, p, o, setP } from "./match.mjs"
const J = 32, K = 16, L = 64, FASTEST = pace(1e3)
let seed = 1
const rnd = () => (seed = seed*16807 % 2147483647)/2147483647
const steer = () => (m.spot_x < p.x-.12 ? 1 : m.spot_x > p.x+.12 ? 2 : 0) | (m.spot_z < p.z-.12 ? 4 : m.spot_z > p.z+.12 ? 8 : 0)
const start = who => { sim.init({ seed: 77, level: 1, target: 11, need: 1 }); sim.player(0, PLAYERS[who]); sim.racket(0, RACKETS[PLAYERS[who].racket]) }
// Someone who waits where the feet go by themselves, reads the ring `react` seconds after it shows, runs in and plays `key`.
// J is tapped, the others are let go up to `off` seconds from the best moment. Below 0 `react` has the key down since the last hit, and `stuck` for ever.
function drill(who, place, speed, n, key = J, react = .25, tap = key === J, off = .03, feed = SMASHES, stuck = false) {
  start(who); seed = 5
  const r = { n, met: 0, saved: 0, x: [], past: 0, air: 0, told: 0, depth: 0, fed: 0, peak: 0, flaws: {} }, d = new Drill(feed, place)
  let since = 0, hits = 0, lands = 0, err = 0, done = false, held = false, top = 0
  while (m.lands < n) {
    const on = m.tell || m.hitter === 1 && m.phase === 1
    if (on) since += 1/120; else { since = 0; done = held = false; err = (rnd() + rnd() - 1)*off }
    let keys = react < 0 && !on ? key : 0
    if (on && since > react) {
      if (held && (tap || m.cue <= err)) done = true
      if (p.hold) held = true
      keys = (m.lock ? 0 : steer()) | (done && !stuck ? 0 : key)
    }
    r.told += m.tell
    sim.feed(keys, feed, place, speed); d.watch(m, p)
    top = m.hits === hits ? Math.max(top, sim.shuttle.y) : 0
    if (m.hits !== hits) {
      hits = m.hits
      if (!m.hitter) { r.met++; continue }
      assert(m.land_in && Math.abs(m.last_speed - speed) < .01, `fed at ${m.last_speed}, not ${speed} m/s`)
      const wide = Math.abs(o.cx + (m.land_x - o.cx)*(p.z - o.cz)/(m.land_z - o.cz) - p.x)
      r.x.push(m.land_x); r.fed++; r.air += m.land_t/n; r.past += wide/n
    }
    if (m.lands !== lands) { lands = m.lands; const { flaw } = d.landed(m, o); if (flaw) r.flaws[flaw] = (r.flaws[flaw] ?? 0) + 1; else { r.saved++; r.depth -= m.land_z; r.peak = Math.max(r.peak, top) } }
  }
  return r
}
const pc = (a, n) => `${Math.round(a/n*100)}%`.padStart(4)
// The quickest, the slowest and the tallest, who needs longest to bend.
for (const who of ["wey", "hidaya", "axelson"]) for (let place = 1; place < PLACES.length; place++) {
  const [j, k, l] = [J, K, L].map(key => drill(who, place, pace(0), 40, key)), top = drill(who, place, FASTEST, 40, J, .2)
  console.log(who.padEnd(8), PLACES[place].padEnd(7), `in the air ${j.air.toFixed(2)} s, x ${Math.min(...j.x).toFixed(1)} to ${Math.max(...j.x).toFixed(1)}, ${j.past.toFixed(2)} m from the player | reached J`, pc(j.met, j.n), "K", pc(k.met, k.n), "L", pc(l.met, l.n), "| saved J", pc(j.saved, j.n), "K", pc(k.saved, k.n), "L", pc(l.saved, l.n), "| at the fastest, reached", pc(top.met, top.n))
  for (const r of [j, k, l]) assert.equal(r.met, r.n, `${who} cannot reach every smash: ${PLACES[place]}`)
  assert(top.met > .85*top.n, "the fastest must still be within reach of a quick eye")
  assert(j.saved > .9*j.n && k.saved > .9*k.n && l.saved > .5*l.n && l.saved <= j.saved, "all three save, the counter-drive at a risk")
  assert(Math.abs(j.told/j.n/120 - .22) < .02, "it is given away as early as by a player in a match")
  const right = { Left: x => x < -1 && x > -2, Right: x => x > 1 && x < 2, Middle: x => Math.abs(x) < .4, Body: () => j.past < .1, Lines: x => Math.abs(x) > 2 && Math.abs(x) < 2.4 }[PLACES[place]]
  assert(j.x.every(right), PLACES[place] + " goes elsewhere")
  if (PLACES[place] === "Lines") assert(j.x.some(x => x < 0) && j.x.some(x => x > 0))
}
// Everyone else reaches them too.
for (const who of Object.keys(PLAYERS)) for (let place = 1; place < PLACES.length; place++) { const r = drill(who, place, pace(0), 20); assert.equal(r.met, r.n, `${who} cannot reach every smash: ${PLACES[place]}`) }
{
  // The rules of a match: a tapped lift falls short.
  const full = drill("wey", 3, pace(0), 40, K), tapped = drill("wey", 3, pace(0), 40, K, .25, true), deep = r => r.depth/r.saved
  console.log("lifts land at", deep(full).toFixed(2), "m, tapped", deep(tapped).toFixed(2), "m")
  assert(deep(full) > 5.3 && deep(tapped) < 4.4)
}
{
  // The mix goes everywhere about as often. At the body it follows someone who stands elsewhere.
  const seen = PLACES.map(() => 0)
  start("wey")
  for (let was = 0; m.lands < 300;) { sim.feed(0, SMASHES, 0); if (m.hits !== was) { was = m.hits; seen[o.grade]++ } }
  console.log("the mix:", PLACES.slice(1).map((n, i) => `${n} ${seen[i + 1]}`).join(", "))
  assert(seen.slice(1).every(n => n > 40 && n < 80))
  start("wey")
  for (let was = 0; m.lands < 20;) {
    setP(0, { x: 1.4, z: 4, vx: 0, vz: 0 }); sim.feed(0, SMASHES, 4)
    if (m.hits !== was) { was = m.hits; const x = o.cx + (m.land_x - o.cx)*(4 - o.cz)/(m.land_z - o.cz); assert(Math.abs(x - 1.4) < .1, `at the body, but ${(x - 1.4).toFixed(2)} m off`) }
  }
}
{
  // Saves, against a count of its own: only what comes down in on the far side. The run sets the speed, and a miss sets it back.
  start("yong"); seed = 9
  const d = new Drill(SMASHES), fresh = new Fresh(), want = PLACES.map(() => ({ shots: 0, on: 0, streak: 0, best: 0 }))
  let lands = 0, hits = 0, heard = 0, place = 0, key = J, out = 0, untouched = 0, fastest = 0, late = 0, side = 0
  while (m.lands < 250) {
    const raw = m.tell || m.hitter === 1 && m.phase === 1
    // Now and then one is hit so late that it goes out or into the net.
    if (p.stroke && !p.hit && p.t < .01 && rnd() < .3) setP(0, { grade: rnd() < .5 ? .3 : -.3, quality: .1 })
    sim.feed(!raw ? 0 : m.lock ? side | (Math.round(m.time*120) % 60 < 50 ? key : 0) : steer() | key, SMASHES, d.place, d.speed)
    heard += fresh.of(sim).filter(k => k.startsWith("hit")).length
    if (m.hits !== hits) {
      hits = m.hits
      if (m.hitter) { place = o.aim_z; fastest = Math.max(fastest, m.last_speed); assert(Math.abs(m.last_speed - pace(want[place].streak)) < .01) }
      // Now and then the next place is chosen with a shuttle in the air.
      if (!m.hitter && rnd() < .04) { d.turn(rnd() < .5 ? 1 : -1); late++ }
    }
    if (m.lands !== lands) {
      lands = m.lands; const w = want[place], ok = m.land_z < 0 && m.land_z > -6.73 && Math.abs(m.land_x) < 2.62 && m.hitter === 0
      w.shots++; w.streak = ok ? w.streak + 1 : 0; w.on += ok; w.best = Math.max(w.best, w.streak)
      if (!ok) { if (m.hitter) untouched++; else out++ }
      const said = d.landed(m, o); assert.equal(!said.flaw, ok); if (ok) assert.deepEqual([said.run, said.faster], [w.streak, pace(w.streak) > pace(w.streak - 1)])
      key = rnd() < .12 ? 0 : rnd() < .6 ? J : rnd() < .5 ? L : K; side = rnd() < .3 ? 2 : 0
    }
  }
  const got = PLACES.map((_, i) => { d.place = i; return { ...d.score } })
  assert.deepEqual(got, want)
  console.log(`counted ${got.reduce((n, s) => n + s.on, 0)} saves of 250, best run ${Math.max(...got.map(s => s.best))}, fastest ${Math.round(fastest*3.6)} km/h; ${untouched} not touched, ${out} out or in the net, ${late} changes of place in the air`)
  assert(out > 2 && untouched > 10 && late > 3 && fastest > pace(0))
  assert.equal(heard, m.hits, "the machine getting ready is not a hit")
  // Another feed chosen at any moment: a smash asked for as one still counts, once.
  let asked = false, due = 0, counted = 0, kind = SMASHES
  for (let i = 0, was = m.hits, down = m.lands; i < 120*200; i++) {
    if (rnd() < .01) kind = rnd() < .5 ? SMASHES : Math.floor(rnd()*6)
    const idle = !o.stroke; sim.feed(m.cue < 8 ? steer() | J : 0, kind, kind === SMASHES ? d.place : 0, kind === SMASHES ? d.speed : undefined)
    if (idle && o.stroke) asked = kind === SMASHES
    if (m.hits !== was) { was = m.hits; if (m.hitter) due += asked }
    if (m.lands !== down) { down = m.lands; counted += d.landed(m, o) !== null }
  }
  assert(counted > 20 && Math.abs(counted - due) <= 1, `${due} smashes asked for, ${counted} counted`)
  lands = m.lands
  // Other shuttles leave the saves alone, a smash in the mixed feed too.
  for (let kind = 0, n = 0; kind < 4; kind++) for (const to = m.lands + 12; m.lands < to;) { sim.feed(0, kind); if (m.lands !== n) { n = m.lands; if (m.lands > lands + 1) assert.equal(d.landed(m, o), null) } }
}
{ const d = new Drill(SMASHES, 0, true); d.score.streak = 9; assert(d.speed === pace(0) && !d.risen, "the lesson keeps its pace") }
assert.deepEqual([0, 2, 3, 21, 99].map(n => Math.round(pace(n)*3.6)), [209, 209, 216, 259, 259])

// ---- Drives ----
{
  const first = pace(0, FLATS), last = pace(1e3, FLATS), places = DRILLS[FLATS].places.slice(1), flat = (who, place, speed, key, react, off, n = 30, stuck = false) => drill(who, place, speed, n, key, react, false, off, FLATS, stuck)
  const total = { beginner: [0, 0], lost: [0, 0], good: [0, 0], ready: [0, 0] }, peaks = []
  for (const who of Object.keys(PLAYERS)) for (const place of places) {
    const name = `${who}, ${PLACES[place]}`, beginner = flat(who, place, first, L, .45, .12), lost = flat(who, place, last, L, .45, .12), good = flat(who, place, last, L, .2, .03), ready = flat(who, place, last, L, -1, .03)   // the shot held since the last one
    for (const [k, r] of Object.entries({ beginner, lost, good, ready })) { total[k][0] += r.saved; total[k][1] += r.n; peaks.push(r.peak) }
    assert(beginner.saved > .75*beginner.n, `slow feet and hands cannot answer the first drives: ${name}, ${beginner.saved} of ${beginner.n} ${JSON.stringify(beginner.flaws)}`)
    assert(good.saved > .85*good.n && ready.saved > .9*ready.n, `the fastest drives are too much for a good player: ${name}, ${good.saved} and ${ready.saved} of ${good.n} ${JSON.stringify(good.flaws)}`)
    const right = { Left: x => x < -1 && x > -2.3, Right: x => x > 1 && x < 2.3, Body: () => good.past < .1 }[PLACES[place]]
    assert(beginner.x.every(right) && good.x.every(right), PLACES[place] + " goes elsewhere")
  }
  console.log(`drives: of the first, ${Math.round(first*3.6)} km/h, a beginner drives back`, pc(...total.beginner), `; of the fastest, ${Math.round(last*3.6)} km/h, the same beginner`, pc(...total.lost), ", a good player", pc(...total.good), ", or with the shot held early", pc(...total.ready), `; they peak at ${Math.max(...peaks).toFixed(1)} m at most`)
  assert(Math.max(...peaks) < 2.5, "what counts goes back flat")
  // In, but not as a drive: nothing else counts.
  for (const key of [J, K]) for (const place of places) { const r = flat("wey", place, first, key, .25, .03); assert(r.met === r.n && !r.saved && r.flaws.stroke > .9*r.n, `${key === J ? "a net shot or block" : "a lift"} counted: ${JSON.stringify(r)}`) }
  // Nor does a key that never comes up, though the game then plays the shot by itself.
  for (const react of [-1, 0]) for (const speed of [first, last]) for (const place of places) { const r = flat("wey", place, speed, L, react, .03, 30, true); assert(r.met === r.n && !r.saved && r.flaws.late > .9*r.n, `a shot never let go counted: ${JSON.stringify(r.flaws)}`) }
  // A drive hit late and without load floats. That is no counter-drive.
  const late = flat("wey", 1, pace(12, FLATS), L, .45, .12); assert(late.flaws.high > 3, `no drive floated: ${JSON.stringify(late.flaws)}`)
  // The mix knows the three places, about as often each, and a smash and a drive each count in their own drill.
  const seen = PLACES.map(() => 0), drives = new Drill(FLATS), smashes = new Drill(SMASHES); start("wey")
  for (let was = 0, down = 0; m.lands < 200;) { sim.feed(0, FLATS, 0, first); if (m.hits !== was) { was = m.hits; seen[o.grade]++; assert(m.land_in && Math.abs(m.last_speed - first) < .01) } if (m.lands !== down) { down = m.lands; assert(smashes.landed(m, o) === null && drives.landed(m, o).flaw === "missed") } }
  console.log("the mix of drives:", places.map(i => `${PLACES[i]} ${seen[i]}`).join(", ")); assert(places.every(i => seen[i] > 45) && places.reduce((n, i) => n + seen[i], 0) === 200)
  // Among mixed shuttles a drive belongs to no drill.
  for (let down = m.lands, left = 40; left;) { sim.feed(0, 0); if (m.lands !== down) { down = m.lands; if (left-- < 39) assert(drives.landed(m, o) === null && smashes.landed(m, o) === null) } }
  const around = new Drill(FLATS), went = places.map(() => (around.turn(), around.place)); around.turn(); assert.deepEqual([...went, around.place], [...places, 0]); around.turn(-1); assert.equal(around.place, 4)
  assert.deepEqual([0, 2, 3, 21, 99].map(n => Math.round(pace(n, FLATS)*3.6)), [101, 101, 112, 155, 155])
}
