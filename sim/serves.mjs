// Where a serve goes: the marks tell the truth, the keys keep it inside the service court, an ordinary serve is
// safe, a daring one is a risk, and no place wins by itself. Usage: node serves.mjs [matches per level]
import assert from "node:assert/strict"
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads"
import { BITS } from "../web/src/actions.ts"
import { PLAYER_IDS, PLAYERS } from "../web/src/roster.ts"
import { PHASE, SKILL, STROKES } from "../web/src/sim.ts"
import { m, o, p, play, setM, setP, sim } from "./match.mjs"
import { usual } from "./usual.mjs"
const J = BITS.drop, K = BITS.clear, KINDS = [["serveShort", J], ["serveHigh", K]], pc = (a, b) => (b ? (a / b * 100).toFixed(1) : "-").padStart(5) + "%"
// Middle, wide, to the centre line, tight to the net or deep to the back, and the other way.
const PLACES = { middle: [0, 0], wide: [1, 0], centre: [-1, 0], edge: [0, 1], other: [0, -1] }

// An ordinary user who steers each serve to the next place in turn.
function points(level, count) {
  const ids = PLAYER_IDS.filter(id => PLAYERS[id].sex === "m"), tally = {}, all = KINDS.flatMap(([kind]) => Object.keys(PLACES).map(at => [kind, at]))
  let n = 0, now = null
  for (let g = 0; g < count; g++) {
    const hands = usual(325 + 123 * g)
    const keys = () => {
      const k = hands()
      if (m.phase !== PHASE.SERVE || m.server) return k
      if (m.timer < .02) now = all[n++ % all.length]
      const [kind, at] = now, right = p.x > 0 ? 1 : -1, short = kind === "serveShort"
      // Wide is away from the middle of the court, whichever side is served to.
      const x = -right * PLACES[at][0], z = PLACES[at][1] * (short ? -1 : 1)
      if (m.timer > 1.6) return short ? J : K
      return (p.aim_x < x - .04 ? 2 : p.aim_x > x + .04 ? 1 : 0) | (p.aim_z < z - .04 ? 4 : p.aim_z > z + .04 ? 8 : 0)
    }
    const watch = { reset() { now = null }, observe() {}, point() { if (!now) return; const t = tally[now.join(" ")] ??= { n: 0, won: 0, fault: 0, ace: 0 }; t.n++; t.won += m.winner === 0; t.fault += m.rally === 1 && m.winner === 1; t.ace += m.rally === 1 && m.winner === 0; now = null } }
    play(87 + 47 * g, level, keys, [ids[g % ids.length], ids[(g * 3 + 1 + Math.floor(g / 8)) % ids.length]], watch)
  }
  return tally
}
if (!isMainThread) parentPort.postMessage(points(workerData.level, workerData.count))
else {
  const count = Number(process.argv[2] || 80)
  const tallies = SKILL.map((_, level) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { level, count } }).on("message", ok).on("error", no)))
  const start = (seed = 5, odd = 0) => { sim.init({ seed, level: 1, style: 0, target: 11, need: 1 }); if (odd) { setM({ phase: PHASE.DEAD, server: 0, score0: 1, timer: 2.09 }); while (m.phase !== PHASE.SERVE) sim.step(0) } }
  const until = (t, keys) => { while (m.timer < t) sim.step(keys) }

  // ---- The keys: a tap is fine work, holding on takes the mark across and never out of the court ----
  for (const odd of [0, 1]) for (const [kind] of KINDS) {
    start(5, odd); until(.5, 0)
    const from = sim.serve(kind)
    assert(sim.serving && from.x * p.x < 0, "the diagonal court")
    until(.58, BITS.right | BITS.up)
    const tap = sim.serve(kind)
    assert(tap.x - from.x > .02 && tap.x - from.x < .12 && from.z - tap.z > 0 && from.z - tap.z < .12, `a tap moves it ${(tap.x - from.x).toFixed(3)} m`)
    until(1, 0); assert.deepEqual(sim.serve(kind), tap, "it stays where it was put")
    for (const keys of [1, 2, 4, 8, 5, 6, 9, 10]) {
      until(m.timer + 6, keys)
      const { x, z } = sim.serve(kind), side = x * (from.x > 0 ? 1 : -1)
      assert(side >= .1749 && side <= 2.4151 && -z >= 2.1199 && -z <= 6.5201 && m.phase === PHASE.SERVE, `${kind} aimed out of the court: ${x}, ${z}`)
    }
  }
  // Keys still down from the rally do not aim until they are pressed again, and nobody aims before they may serve.
  start(); setM({ phase: PHASE.DEAD, server: 0 }); while (m.phase !== PHASE.SERVE || m.timer < 1.2) sim.step(5)
  assert.deepEqual([p.aim_x, p.aim_z], [0, 0]); sim.step(1); for (let i = 0; i < 20; i++) sim.step(5); assert(p.aim_x === 0 && p.aim_z > 0, "only the one pressed afresh")
  start(); until(.3, 2); assert.equal(p.aim_x, 0); assert(!sim.serving)
  // Between two people each sees their own serve, and the rival's is not theirs to see.
  for (const server of [0, 1]) {
    start(); sim.two(); setM({ server })
    while (m.timer < 1.5) { const key = m.timer > .5 ? BITS.right : 0; sim.versus(server ? 0 : key, server ? key : 0) }
    assert.equal(sim.serving, !server); assert.equal([p, o][server].aim_x > .5, true, "both ends aim"); assert.equal([o, p][server].aim_x, 0); sim.turn(); assert.equal(sim.serving, !!server)
  }
  console.log("ok the keys move the mark, inside the service court only")

  // ---- The shuttle comes down on the mark, as nearly as the ring says ----
  for (const [kind, key] of KINDS) for (const [ax, az] of [[0, 0], [.7, .7], [-.7, -.7], [.7, -.7], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    let faults = 0, worst = 0, nets = 0
    const N = 300, daring = Math.max(Math.abs(ax), kind === "serveShort" ? -az : az)
    for (let seed = 1; seed <= N; seed++) {
      start(seed * 7919, seed % 2); setP(0, { aim_x: ax, aim_z: az }); until(.5, 0)
      const { x, z, stray } = sim.serve(kind); until(.52, key); while (!m.hits) sim.step(0)
      assert.equal(STROKES[m.last_stroke], kind)
      worst = Math.max(worst, Math.abs(m.land_x - x) / stray, Math.abs(m.land_z - z) / stray); faults += !m.land_in
      setP(1, { x: 9, z: -9 }); while (m.phase === PHASE.RALLY && sim.shuttle.z > -.3) sim.step(0); nets += m.nets
    }
    console.log(kind.padEnd(10), `aim ${ax} ${az}`.padEnd(14), `out ${pc(faults, N)}, net ${nets}, furthest from the mark ${worst.toFixed(2)} of its ring`)
    assert(worst < 1.15, "the ring is the real scatter"); assert.equal(nets, 0)
    if (daring <= .7) assert.equal(faults, 0, "an ordinary serve is safe"); else assert(faults >= .01 * N && faults <= .13 * N, "a daring one mostly goes in, and not always")
  }

  // ---- No place wins by itself ----
  for (const [level, wait] of tallies.entries()) {
    const tally = await wait, sum = Object.values(tally).reduce((a, t) => [a[0] + t.won, a[1] + t.n], [0, 0])
    console.log(["Rookie", "Pro", "Ace"][level], `points won on serve ${pc(...sum)} |`, Object.entries(tally).map(([k, t]) => `${k.replace("serve", "")} ${pc(t.won, t.n)} (faults ${pc(t.fault, t.n)}, untouched ${pc(t.ace, t.n)})`).join(" | "))
    for (const [k, t] of Object.entries(tally)) assert(t.won / t.n < sum[0] / sum[1] + .2 && t.won / t.n < .85 && t.ace < .15 * t.n, `${k} wins ${pc(t.won, t.n)} of its points`)
  }
}
