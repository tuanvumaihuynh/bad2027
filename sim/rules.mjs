// Asserts the rules through the built wasm: keys, stamina, and the same treatment at both ends.
import assert from "node:assert/strict"
import { actionOf, APART, BITS } from "../web/src/actions.ts"
import { atMatchPoint, BREAK, dip, brim, isClean, keyOf, onTarget, SKILL, STROKES, PHASE, Sim } from "../web/src/sim.ts"
import { Lesson } from "../web/src/lesson.ts"
import { readFile } from "node:fs/promises"
import { sim, m, p, o, setP, setM, setS } from "./match.mjs"
import { usual } from "./usual.mjs"
const CLEAR = 3, SMASH = 5, DRIVE = 6, LIFT = 8, KILL = 10
const init = (seed = 5, level = 1) => sim.init({ seed, level, style: 0, target: 11, need: 1 })
const near = (a, b, what, eps = 1e-9) => assert(Math.abs(a - b) < eps, `${what}: ${a} against ${b}`)
const done = name => console.log("ok", name)

// ---- A level of the menu is the same thing in the game and in every check ----
for (const [i, skill] of SKILL.entries()) { init(5, i); assert.equal(m.level, skill) }
assert(SKILL.every((v, i) => !i || v > SKILL[i-1]), "each level is harder than the last")
assert.throws(() => init(5, .5), "only levels of the menu can be played")
{
  // The page: its buttons, its names, its default and what it starts a match with.
  const read = f => readFile(new URL("../web/" + f, import.meta.url), "utf8")
  const html = await read("index.html"), menu = await read("src/menu.ts")
  const names = JSON.parse(menu.match(/LEVELS = (\[.*?\])/)[1])
  assert.deepEqual(names, ["Rookie", "Pro", "Ace"])
  assert.equal(names.length, SKILL.length)
  assert.deepEqual([...html.matchAll(/data-level="(\d+)">(\w+)</g)].map(a => [+a[1], a[2]]), [...names.entries()])
  assert(menu.includes("c.level = wrap(c.level + x, LEVELS.length)"), "the keys reach every level")
  assert(menu.includes("b.onclick = () => { c.level = Number(b.dataset.level); this.changed() }"))
  assert(menu.includes('rival: "axelson", level: 0, points'), "Rookie is the default")
  // The level goes from the menu to Sim.init untouched. These lines need a DOM to run, so they are held to the letter.
  assert((await read("src/main.ts")).includes('play.start(mode === "match" ? mode : "practice", [pick(), rival()], menu.choice.level, menu.choice.points)'))
  const start = await read("src/play.ts")
  assert(start.includes('start(mode: "demo" | "match" | "practice", picks: [Pick, Pick], level = 1, target = 21) {'))
  assert(start.includes("this.sim.init({ seed: 1 + Math.floor(Math.random() * 2e9), level, style: 0, target, "))
  assert.equal(start.match(/\blevel\b/g).length, 2, "nothing else touches the level")
}
// The ring turns green by the same reach as the block has.
{
  const read = f => readFile(new URL(f, import.meta.url), "utf8"), numbers = (s, from) => s.slice(s.indexOf(from)).match(/0\.35 \+ ([\d.]+)/)[1]
  const marks = await read("../web/src/marks.ts"), blood = await read("src/main.blood")
  assert.equal(numbers(marks, "const lunge"), numbers(blood, "fn lunge"))
  assert.equal(marks.match(/SHUFFLE = ([\d.]+)/)[1], blood.match(/SHUFFLE: f64 = ([\d.]+)/)[1], "and the disc in it shows the reach of someone who stands")
}
done("one table of levels")

// ---- The same seed and keys give the same match, tick by tick ----
{
  const twin = await Sim.from(await readFile(new URL("../web/public/sim.wasm", import.meta.url)))
  const run = (salt, s) => {
    s.init({ seed: 77, level: 1, style: 0, target: 11, need: 1 })
    let k = salt, keys = 0
    const trail = []
    for (let i = 0; i < 120*90; i++) {
      if (i % 17 === 0) { k = k*16807 % 2147483647; keys = k & 511 & ~256 }
      s.step(keys)
      if (i % 30 === 0) trail.push(s.raw().slice())
    }
    return trail
  }
  const a = run(9, sim)
  assert.deepEqual(run(9, sim), a)
  assert.deepEqual(run(9, twin), a, "a second instance")
  assert.notDeepEqual(run(10, sim), a, "other keys must matter")
  assert(m.hits > 5)
  done("deterministic with keys")
}

// ---- Every shot key gives its stroke ----
// Feeds a shuttle, walks to the ring, holds the key and lets go on time.
function shot(code, from) {
  init()
  setM({ phase: PHASE.RALLY, hitter: 1, last_stroke: from.last, served: 0, timer: 0 })
  setS(from.s)
  setP(0, { x: from.x, z: from.z, think: 0 })
  let held = false, loaded = 0
  for (let i = 0; i < 400 && m.phase === PHASE.RALLY; i++) {
    let bits = 0
    if (m.cue < 8 && !m.lock) bits |= (m.spot_x < p.x-.1 ? 1 : m.spot_x > p.x+.1 ? 2 : 0) | (m.spot_z < p.z-.1 ? 4 : m.spot_z > p.z+.1 ? 8 : 0)
    if (!p.stroke && m.cue < .4 && m.cue > .02) { bits |= bitOf(code); held = true }
    if (p.hold) loaded = p.hold
    sim.feed(bits, 1)
    if (m.hitter === 0) return { stroke: STROKES[m.last_stroke], cy: p.cy, depth: p.cz, loaded }
  }
  assert.fail(`${code}: no hit from ${from.name}, held ${held}`)
}
const DEEP = { name: "a clear", last: CLEAR, x: 0, z: 4, s: { x: .3, y: 2.4, z: -5, vx: 0, vy: 14, vz: 22 } }
const TIGHT = { name: "a net shot", last: 7, x: 0, z: 2.3, s: { x: .3, y: 1.5, z: -.8, vx: 0, vy: 2.2, vz: 2.6 } }
const LOOSE = { name: "a loose net shot", last: 7, x: 0, z: 1.8, s: { x: .3, y: 1.9, z: -.7, vx: 0, vy: 4.2, vz: 2.6 } }
const HARD = { name: "a smash", last: SMASH, x: -.3, z: 3.4, s: { x: .3, y: 2.7, z: -3.4, vx: 0, vy: -9, vz: 60 } }
const WANT = [
  [DEEP, c => c.cy > 1.75 && c.depth > 2.3, { J: "drop", K: "clear", L: "smash" }],
  [TIGHT, c => c.cy < 1.75 && c.depth < 2.3, { J: "net", K: "lift", L: "drive" }],
  [LOOSE, c => c.cy > 1.6 && c.depth < 1.5, { L: "kill" }],
  [HARD, c => c.cy < 1.75 && c.depth > 2.3, { J: "block", K: "lift", L: "drive" }],
]
// The bit of a key on court.
const bitOf = code => BITS[actionOf("court", code)]
for (const k of ["KeyZ", "KeyX", "KeyC"]) assert.equal(actionOf("court", k), undefined, k + " does nothing")
for (const [from, where, keys] of WANT) for (const [k, want] of Object.entries(keys)) {
  const r = shot("Key" + k, from)
  assert(where(r), `${from.name} met in the wrong place: ${JSON.stringify(r)}`)
  assert.equal(r.stroke, want, `${k} on ${from.name}`)
}
for (const [c, want] of [["J", "serveShort"], ["K", "serveHigh"]]) {
  init()
  for (let i = 0; i < 600 && !m.hits; i++) sim.step(m.timer > 1 ? bitOf("Key" + c) : 0)
  assert.equal(STROKES[m.last_stroke], want, c + " serve")
}
// Against a smash, L follows the height: too low to go flat becomes a lift, high enough is a smash of its own.
{
  const seen = {}
  for (let k = 0; k < 60; k++) for (const y of [2.7, 3.1]) {
    const from = { name: "a smash", last: SMASH, x: -.3, z: 2.4 + k*.04, s: { x: .3, y, z: -3.4, vx: 0, vy: -10 + k*.18, vz: 45 } }
    init(); setM({ phase: PHASE.RALLY, hitter: 1, last_stroke: SMASH, last_speed: 50, served: 0, timer: 0 }); setS(from.s); setP(0, { x: -.3, z: from.z, think: 0 })
    let held = false
    while (m.phase === PHASE.RALLY && m.hitter === 1) { const on = !held || m.cue > 0; held = true; sim.step(on ? BITS.smash : 0) }
    if (m.hitter) continue
    const st = STROKES[m.last_stroke]; seen[st] = (seen[st] || 0) + 1
    assert.equal(st, p.cy > 1.95 ? "smash" : p.cy > .7 ? "drive" : "lift", `L met at ${p.cy.toFixed(2)} m`)
    assert.equal(m.counter, st === "drive" ? 1 : 0, "a drive off a smash is a counter-drive")
  }
  assert(seen.drive > 5, JSON.stringify(seen))
}
// In the backhand corner a jump turns a backhand into a forehand or leaves the feet on the floor. It never
// makes a backhand in the air, nor loses a shuttle that would have been hit without it.
{
  const rnd = (seed => () => (seed = seed*16807 % 2147483647)/2147483647)(7)
  const play = (c, ahead) => {
    init(); setM({ phase: PHASE.RALLY, hitter: 1, last_stroke: CLEAR, served: 0, timer: 0 }); setS(c.s); setP(0, { x: c.x, z: c.z, think: 0, left: c.left })
    let side = 0
    while (m.phase === PHASE.RALLY && m.hitter === 1) {
      const on = m.cue < .6 && m.cue > 0, jump = on && !side && m.cue < ahead
      if (jump) side = p.cy > 1.75 && m.side < 0 ? -1 : 1
      sim.step((on ? c.key : 0) | (jump ? 128 : 0))
    }
    return { hit: m.hitter === 0, back: p.backhand && p.cy > 1.75, up: p.y > 0, side }
  }
  let tried = 0, forehands = 0
  for (let n = 0; n < 900; n++) {
    const left = n % 2, sg = left ? -1 : 1
    const c = { left, key: [16, 32, 64][n % 3], x: (rnd()*2.4 - 2)*sg, z: 4 + rnd()*2, s: { x: -.4*sg, y: 2.4, z: -5, vx: -(2.5 + rnd()*2.5)*sg, vy: 10 + rnd()*6, vz: 25 + rnd()*8 } }
    const still = play(c, 0)
    if (!still.hit || !still.back) continue
    for (const ahead of [.5, .4, .3, .2, .1]) {
      const r = play(c, ahead)
      if (r.side >= 0) continue
      tried++; forehands += r.up && !r.back
      assert(r.hit, `a jump ${ahead} s ahead loses the shuttle: ${JSON.stringify(c)}`)
      assert(!r.back || !r.up, `a backhand in the air: ${JSON.stringify(c)}`)
    }
  }
  assert(tried > 300 && forehands > .3*tried && forehands < .9*tried, `${forehands} forehands from ${tried} jumps`)
}
done("J K L in the back court, at the net, against a smash and on serve")

// ---- Controls that run and aim at once keep the two apart ----
{
  const hold = (bits, from = DEEP) => {
    init(); setM({ phase: PHASE.RALLY, hitter: 1, last_stroke: from.last, served: 0, timer: 0 }); setS(from.s); setP(0, { x: from.x, z: from.z, think: 0 })
    while (!m.lock && m.hitter) { if (m.cue < 8) setP(0, { x: m.spot_x, z: m.spot_z }); sim.step(APART | BITS.clear) }
    const at = [m.mark_x, m.mark_z]; for (let i = 0; i < 12; i++) sim.step(APART | BITS.clear | bits)
    return [m.mark_x - at[0], m.mark_z - at[1]]
  }
  for (const [run, aim, dx, dz] of [["left", "", 0, 0], ["up", "", 0, 0], ["", "left", -1, 0], ["left", "right", 1, 0], ["down", "up", 0, -1], ["up", "down", 0, 1]]) {
    const [x, z] = hold((BITS[run] || 0) | (BITS[aim] || 0)*512)
    assert(dx ? x*dx > .2 : Math.abs(x) < 1e-9, `running ${run}, aiming ${aim}: ${x}`); assert(dz ? z*dz > .05 : Math.abs(z) < .02, `running ${run}, aiming ${aim}: ${z}`)
  }
  init(); const x0 = p.x; while (!m.hits && m.timer < 1) sim.step(APART | BITS.right*512); assert(p.aim_x === 1 && p.x === x0, "a serve is aimed the same way")
  done("run and aim apart")
}

// ---- Stamina ----
// Player `i` meets the shuttle on the next step. Both ends get the same shot, turned round.
function strike(i, { n = 2, stam = 1, tank = 1, seed = 5, stroke = SMASH, stamina = 5, level = 1, charge = 1, deep = 4, y = 0, aim = 0 } = {}) {
  init(seed, level)
  const sd = i ? -1 : 1, low = stroke === DRIVE || stroke === LIFT
  const c = { cx: 0, cy: low ? 1.2 : 2.5 + y, cz: sd*(stroke === KILL ? 1 : deep) }
  setM({ phase: PHASE.RALLY, hitter: 1 - i, served: 0, rally: n - 1, last_stroke: CLEAR, timer: 0 })
  setS({ x: c.cx, y: c.cy, z: c.cz, vx: 0, vy: 0, vz: 0 })
  setP(i, { ...c, x: low ? -sd*.62 : -sd*.15, z: c.cz + sd*(low ? .55 : .38), vx: 0, vz: 0, stroke, lead: .18, t: .18, hit: 0, quality: 1, charge, stam, tank, stamina, y, aim_x: aim })
  sim.step(stroke === SMASH ? BITS.up : 0)   // the computer goes in with a smash from here, so the user does too
  const a = sim.players[i]
  assert.equal(m.hitter, i, "the shot was played")
  assert.equal(m.rally, n)
  return { cost: stam - a.stam, wear: tank - a.tank, speed: m.last_speed, x: m.land_x, z: m.land_z*sd }
}
for (const i of [0, 1]) {
  const c = Object.fromEntries([CLEAR, SMASH, DRIVE, KILL, LIFT].map(stroke => [stroke, strike(i, { stroke })]))
  assert(c[SMASH].cost > 3*c[CLEAR].cost && c[CLEAR].cost > c[LIFT].cost, "a smash costs the most breath")
  for (const r of Object.values(c)) assert(r.wear > 0 && r.wear < .1*r.cost, "every stroke takes a little of the tank")
  near(strike(i, { n: 30 }).cost, c[SMASH].cost, "the length of the rally does not change it")
  const fit = strike(i, { stamina: 9 }); assert(fit.cost < c[SMASH].cost && fit.wear < c[SMASH].wear, "staying power helps both")
  assert.equal(strike(i, { tank: 0, stam: .01 }).wear, 0)
}
done("what strokes cost")

const spread = a => Math.sqrt(a.reduce((s, v) => s + v*v, 0)/a.length - (a.reduce((s, v) => s + v, 0)/a.length)**2)
for (const stroke of [CLEAR, SMASH, DRIVE, KILL]) {
  const by = [0, 1].map(i => [1, .3, .05].map(stam => Array.from({ length: 200 }, (_, k) => strike(i, { stroke, stam, seed: 11 + 977*k }))))
  for (const [i, [fresh, tired, spent]] of by.entries()) {
    const speed = a => a.reduce((s, r) => s + r.speed, 0)/a.length, wide = a => spread(a.map(r => r.x))
    if (stroke !== CLEAR) assert(speed(fresh) > speed(tired)*1.03 && speed(tired) > speed(spent)*1.03, `player ${i}: tired ${STROKES[stroke]} must be softer`)
    assert(wide(tired) > wide(fresh)*1.2 && wide(spent) > wide(tired)*1.2, `player ${i}: tired ${STROKES[stroke]} must scatter`)
  }
  // A neutral clear is aimed 5 cm shorter by the user than by the computer, tired or not.
  const same = stroke === CLEAR ? { cost: 1e-6, wear: 1e-6, x: .02 } : { cost: 1e-6, wear: 1e-6, speed: 1e-6, x: 1e-6, z: 1e-6 }
  // A person smashes harder than the computer, see `force` in main.blood. Everything else is alike.
  if (stroke !== SMASH) by[0].forEach((a, s) => a.forEach((r, k) => { for (const f in same) near(r[f], by[1][s][k][f], `${STROKES[stroke]} ${f} for the user and the computer`, same[f]) }))
}
// A half-loaded clear or lift falls shorter still when tired.
for (const stroke of [CLEAR, LIFT]) for (const i of [0, 1]) {
  const [fresh, spent] = [1, .05].map(stam => Array.from({ length: 200 }, (_, k) => -strike(i, { stroke, stam, charge: .55, seed: 11 + 977*k }).z).reduce((s, v) => s + v, 0)/200)
  assert(fresh - spent > .15, `player ${i}: a tired ${STROKES[stroke]} must fall short, ${fresh} against ${spent}`)
}
// A person smashes harder, but a spent arm costs both the same share of it, over smashes from all over the court.
const smashes = [3, 4, 5, 5.8].flatMap(deep => [0, .4].flatMap(y => [.4, 1].flatMap(charge => [0, .8].map(aim => ({ deep, y, charge, aim })))))
const kept = [0, 1].map(i => smashes.reduce((sum, at) => { const [spent, fresh] = [0, 1].map(stam => { let v = 0; for (let k = 0; k < 12; k++) v += strike(i, { ...at, stam, seed: 11 + 977*k }).speed; return v }); return sum + spent/fresh/smashes.length }, 0))
console.log("a spent smash keeps", kept.map(v => (100*v).toFixed(1) + "%").join(" and "), "of its speed, the user's and the computer's")
near(kept[0], kept[1], "what a spent smash keeps", .015)
// Difficulty changes how well the computer plays, not what tiredness does to it.
for (const level of [0, 1, 2]) near(strike(1, { n: 20, stam: .1, level, stroke: DRIVE }).speed, strike(0, { n: 20, stam: .1, stroke: DRIVE }).speed, "level " + level, 1e-6)

// Top speed: the user runs on keys, the computer to its base, both held at one stamina.
function run(i, stam) {
  init()
  setM({ phase: PHASE.DEAD, hitter: 1 - i, timer: 0, land_x: 0 })
  setP(i, { x: 0, z: i ? -7.8 : 7.8, want_x: 0, want_z: i ? -7.8 : 7.8, slow: 0 })
  let top = 0
  for (let k = 0; k < 60; k++) { setP(i, { stam }); sim.step(i ? 0 : BITS.up); top = Math.max(top, Math.abs(sim.players[i].vz)) }
  return top
}
for (const stam of [1, .5, .3, .1, 0]) near(run(0, stam), run(1, stam), `top speed at ${stam}`, 1e-6)
near(run(0, .5), run(0, 1), "half full is still fresh")
assert(run(0, .3) < run(0, .5)*.95 && run(0, 0) < run(0, .3)*.95 && run(0, 0) > run(0, 1)*.7)
done("tired is slower, softer and wilder, alike for the user and the computer")

// Rest fills the breath up to the brim, lower and slower the emptier the tank; the next point keeps both.
for (const i of [0, 1]) {
  const time = [1, .6, .3, 0].map(tank => {
    init(); setP(i, { stam: 0, tank }); let k = 0
    while (sim.players[i].stam < .45) { sim.step(0); setP(i, { tank }); assert(++k < 120*30) }   // the user never serves
    for (let j = 0; j < 120*10; j++) { sim.step(0); setP(i, { tank }) }
    assert.equal(m.phase, PHASE.SERVE); near(sim.players[i].stam, brim({ tank }), `how far breath comes back with ${tank} in the tank`, 1e-3)
    return k
  })
  assert(time[0] === time[1] && time[1] < time[2]*.85 && time[2] < time[3]*.85, `an empty tank slows it down: ${time}`)
}
setM({ phase: PHASE.DEAD, timer: 0 })
setP(1, { tank: .5, stam: .1 })
while (m.phase === PHASE.DEAD) sim.step(0)
near(o.tank, .51, "a point brings back a hundredth of the tank")
for (let k = 0; k < 120*60; k++) sim.step(0)
near(o.tank, .51, "waiting to serve brings back no more")
assert(o.stam > .7, "and nearly all of the breath")
init()
for (const a of [p, o]) { assert.equal(a.tank, 1); assert.equal(a.stam, 1) }
// Over whole matches the tank only falls in rallies and only rises between them.
for (let g = 0; g < 12; g++) {
  init(301 + g*17)
  let tanks = [1, 1], phase = 0
  while (m.phase !== PHASE.OVER) {
    sim.auto()
    sim.players.forEach((a, i) => {
      assert(a.tank >= 0 && a.tank <= 1 && a.stam >= 0 && a.stam <= brim(a) + 1e-9)
      if (phase === m.phase) assert(phase === PHASE.RALLY ? a.tank <= tanks[i] : a.tank >= tanks[i] || a.stroke)
      tanks[i] = a.tank
    })
    phase = m.phase
  }
}
done("rest, both bars and a new match")

// ---- What the hall reacts to: the point that may end a match, and a clean hit ----
for (const target of [11, 21]) for (let g = 0; g < 12; g++) {
  sim.init({ seed: 900 + g*13, level: 1, style: 0, target, need: 1 })
  let tense = false
  while (m.phase !== PHASE.OVER) { if (m.phase === PHASE.SERVE) tense = atMatchPoint(m); sim.auto() }
  assert(tense, "a match ends on a match point")
}
for (const [target, a, b, want] of [[11, 10, 3, 1], [11, 9, 3, 0], [11, 10, 10, 0], [11, 11, 10, 1], [11, 14, 14, 1], [21, 20, 20, 0], [21, 29, 29, 1]]) assert.equal(atMatchPoint({ target, score0: a, score1: b }), !!want, `${a}:${b}`)
{
  const at = (match, me) => isClean({ hitter: 0, served: 0, clean: .05, guard: 0, ...match }, { grade: 0, err: 0, ...me })
  assert(at() && at({}, { grade: -.05 }) && at({ clean: 0, guard: -1 }))
  assert(!at({ hitter: 1 }) && !at({ served: 1 }) && !at({}, { grade: .06 }) && !at({}, { err: .5 }) && !at({ clean: 0, guard: 0 }))
}
done("match points and clean hits")

// ---- Between points both are on their marks at once, and nobody moves until the serve is hit ----
{
  const hands = usual(41), ways = {
    computer: [() => sim.auto(), .9], user: [() => sim.step(hands()), .35],
    // Both hold keys down all the time, and tap to serve.
    friends: [() => { const tap = Math.floor(m.time*8) % 2 ? BITS.drop : 0; sim.versus(BITS.left | BITS.up | tap, BITS.right | BITS.down | tap) }, .9],
  }
  for (const [way, [step, soonest]] of Object.entries(ways)) {
    let serves = 0
    for (let g = 0; g < 12; g++) {
      sim.init({ seed: 40 + g*31, level: 1, style: 0, target: 11, need: g % 3 ? 1 : 2 }); if (way === "friends") sim.two()
      for (let was = m.phase, swung = 0; m.phase !== PHASE.OVER; was = m.phase) {
        const over = m.timer, dark = dip(m), server = sim.players[m.server]
        if (was === PHASE.SERVE) {
          const right = (m.server ? m.score1 : m.score0) % 2 ? -1 : 1, sd = m.server ? -1 : 1, other = sim.players[1 - m.server]
          assert.deepEqual([server.x, server.z, other.x, other.z].map(v => +v.toFixed(9)), [.62*right*sd, 2.55*sd, -.93*right*sd, -3.6*sd], `${way}: on the marks`)
          for (const a of sim.players) assert(!a.vx && !a.vz && !a.y, `${way}: nobody moves before the serve is hit`)
          if (server.stroke && !swung) { swung = 1; assert(m.timer > soonest, `${way}: a serve ${m.timer.toFixed(2)} s after the cut comes too soon`) }
        } else swung = 0
        if (!m.hits) assert.equal(dark, 0, "the first serve does not start in the dark")
        step()
        if (was === PHASE.SERVE && m.phase === PHASE.RALLY) { serves++; for (const a of sim.players) assert(Math.hypot(a.vx, a.vz) < .3, `${way}: still at the hit`) }
        if (was === PHASE.DEAD && m.phase !== was) { assert(over > BREAK - .01); assert.equal(dark > .9, m.phase === PHASE.SERVE, "dark round the cut, and not after the last point") }
      }
    }
    assert(serves > 130, `${way}: ${serves} serves`)
  }
  // A key still down from the rally does not serve. Pressed again, it does.
  init(); setM({ phase: PHASE.DEAD, timer: 0, server: 0 })
  while (m.phase !== PHASE.SERVE || m.timer < 1.5) sim.step(BITS.clear)
  assert.equal(p.stroke, 0); sim.step(0); sim.step(BITS.clear); sim.step(0); assert(p.stroke > 0)
  done("on the marks, and still until the serve is hit")
}

// ---- A target counts only inside the lines ----
assert(onTarget({ land_in: 1, land_x: .1, land_z: -6.6 }, 0, -5.9))
assert(!onTarget({ land_in: 0, land_x: -.039, land_z: -6.75 }, 0, -5.9), "near the target, but out")
assert(!onTarget({ land_in: 1, land_x: 0, land_z: -4.9 }, 0, -5.9))
done("targets")

// ---- The first lesson: a step ends only by the shot it asks for, struck since it began ----
{
  const targets = [], play = { m: { hitter: 1, cue: .3, fit: 1, hits: 0, lands: 0, last_stroke: 0, land_in: 1 }, me: { hold: 0 }, by: 0, score: { on: 0 }, timed: false, newTarget: d => targets.push(d), hideTarget() {} }
  let card, over = 0
  const lesson = new Lesson(play, c => { card = c }, () => over++), tick = () => lesson.update(.25), at = (title, why) => assert.equal(card.title, title, why)
  const hit = (stroke, timed = true, key = 1) => { play.by = key; play.m.hits++; play.m.hitter = 0; play.m.last_stroke = STROKES.indexOf(stroke); play.timed = timed; tick() }
  const land = (on = 0, inside = 1) => { play.m.lands++; play.m.land_in = inside; play.score.on += on; tick() }
  play.m.fit = 0; lesson.start(); tick(); at("Run to the ring", "not there yet"); play.m.fit = 1; tick(); at("Hold a shot"); tick(); at("Hold a shot", "nothing is held")
  play.me.hold = 2; tick(); at("Hold a shot", "J is not K"); play.me.hold = 1; tick(); at("Let go on time")
  hit("drop", true, 2); land(); at("Let go on time", "a drop is not a clear")
  hit("clear", false); land(); at("Let go on time", "a badly timed shot does not count")
  hit("clear"); at("Let go on time", "still in the air"); land(1); at("Aim", "that shot must not finish the aiming step")
  assert.deepEqual(targets, [[5.9]], "a clear can reach the target")
  hit("clear"); land(); at("Aim"); hit("lift", true, 3); land(1); at("Aim", "a low L lifts too, but it is not K"); hit("clear"); land(1); at("Drop it short")
  // A step left while its shot is in the air: that shot hits the target, the next one misses it.
  lesson.start(); lesson.next(); lesson.next(); hit("clear"); lesson.next(); land(1); at("Aim"); hit("clear"); land(); at("Aim", "only its own shot counts"); hit("clear"); land(1); at("Drop it short")
  hit("clear"); land(); at("Drop it short", "another stroke"); hit("drop"); land(0, 0); at("Drop it short", "in the net or out")
  hit("drop"); land(); at("Smash"); hit("smash"); land(); at("Fool them")
  hit("drop"); land(); at("Fool them", "a drop that looked like one"); play.me.trick = .9; hit("smash"); land(); at("Fool them", "the smash itself"); hit("drop"); land(); at("Block a smash"); assert.equal(play.feed, 4)
  // Jumping with J makes it a chop, which is as good in both steps.
  lesson.start(); for (let i = 0; i < 4; i++) lesson.next(); hit("chop"); land(); at("Smash"); lesson.next(); hit("chop"); land(); at("Block a smash")
  hit("block"); lesson.next(); at("You are ready", "a step can be left"); land(); at("You are ready")
  lesson.next(); assert.equal(over, 1); lesson.stop(); assert(!lesson.on && card === null && play.feed === 0 && play.pace === 0)
  // The real match: K is held, then J or L tapped for a single step.
  for (const [tap, want] of [[0, 1], [32, 2], [64, 3]]) {
    init()
    let key = 0, tapped = false, i = 0
    do {
      assert(i++ < 120*20, "the shot is played")
      const dx = m.spot_x - p.x, dz = m.spot_z - p.z, come = m.hitter === 1 && m.cue < 8, now = tap && !tapped && come && m.cue < .05
      const keys = now ? 16 | tap : tapped ? 0 : come && m.cue < .3 && m.cue > (tap ? -1 : .01) ? 16 : (dx > .1 ? 2 : dx < -.1 ? 1 : 0) | (dz > .1 ? 8 : dz < -.1 ? 4 : 0)
      if (now) tapped = true
      sim.feed(keys, 1); key = keyOf(p, key)
    } while (m.hitter === 1 || m.hits < 2)   // the machine hits first
    assert.equal(key, want, "the key of the last press")
  }
  done("first lesson")
}
