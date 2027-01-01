// Fails when a taunt changes anything in a match, does not give way to the other keys, or when a dance is lost, counted
// twice or started again for a friend behind a bad network. Usage: bun dev/tauntcheck.ts
import assert from "node:assert/strict"
import { actionOf, BITS } from "../src/actions"
import { Keys } from "../src/input"
import { Duel } from "../src/net/duel"
import { PLAYERS } from "../src/roster"
import { PHASE, Sim, STEP, type PlayerState } from "../src/sim"
import { TAUNT, Taunt, taunts } from "../src/taunt"

const bytes = await Bun.file(new URL("../public/sim.wasm", import.meta.url)).arrayBuffer(), LONG = Math.round(TAUNT / STEP)
const dice = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647
const begin = (s: Sim, two: boolean, seed = 9) => { s.init({ seed, level: 2, target: 21, need: 1 }); if (two) s.two(); s.player(0, PLAYERS.mixy); s.player(1, PLAYERS.yin); return s }, fresh = async (two = false) => begin(await Sim.from(bytes), two)

// ---- The keys ----
{
  assert.deepEqual([actionOf("match", "Digit1"), actionOf("court", "Digit1"), actionOf("match", "KeyJ")], ["taunt", "feed1", "drop"])
  const keys = new Keys(); keys.press("Digit1", "match"); assert.deepEqual([keys.take(), keys.take()], [BITS.taunt, 0], "one press, however long it is held")
  const me = { stroke: 0, save: 0, down: 0, y: 0 } as PlayerState, t = new Taunt(), run = (n: number, k = 0) => { let on = 0; for (let i = 0; i < n; i++) on += t.hold(k, me) & BITS.taunt ? 1 : 0; return on }
  assert.equal(t.hold(BITS.taunt, me), BITS.taunt); assert.equal(run(600), LONG - 1, "it lasts as long as the dance")
  for (const k of [BITS.left, BITS.up, BITS.drop, BITS.clear, BITS.smash, BITS.jump, BITS.leave]) { t.hold(BITS.taunt, me); run(20); assert.equal(t.hold(k, me), k, "any key ends it at once, and is passed on"); assert.equal(run(300), 0) }
  assert.equal(t.hold(BITS.taunt | BITS.left, me), BITS.left, "who runs does not dance")
  me.stroke = 5; assert.equal(t.hold(BITS.taunt, me), 0); assert.equal(run(30), 0, "not during a stroke"); me.stroke = 0; assert.equal(run(10), 10, "but after it")
  me.stroke = 5; assert.equal(run(1), 0, "a stroke ends it")
}
// ---- The match ----
{
  const a = await fresh(), b = await fresh(), c = await fresh(true), d = await fresh(true), rnd = dice(5), at = Object.keys(a.players[0]).indexOf("prev"), prev = [6 + at, 6 + Object.keys(a.players[0]).length + at]
  let k = 0, l = 0, hits = 0, one = 0, two = 0
  for (let i = 0; i < 120 * 600; i++) {
    if (rnd() < .06) k = [0, 0, 16, 32, 64, 1, 2, 4, 8, 64 | 128, 256][Math.floor(rnd() * 11)]
    if (rnd() < .06) l = [0, 0, 16, 32, 64, 1, 2, 4, 8][Math.floor(rnd() * 9)]
    const [x, y] = [rnd() < .4 ? BITS.taunt : 0, rnd() < .4 ? BITS.taunt : 0]
    a.step(k); b.step(k | x); c.versus(k, l); d.versus(k | x, l | y)
    if (a.m.hits !== one) { one = a.m.hits; hits++ } if (c.m.hits !== two) { two = c.m.hits; hits++ }
    for (const [p, q] of [[a, b], [c, d]]) { const u = p.raw(), v = q.raw(); for (let j = 0; j < u.length; j++) if (u[j] !== v[j] && !(prev.includes(j) && (v[j] & ~BITS.taunt) === u[j])) assert.fail(`a taunt changes field ${j} at step ${i}`) }
    if (a.m.phase === PHASE.OVER) for (const s of [a, b]) begin(s, false, i); if (c.m.phase === PHASE.OVER) for (const s of [c, d]) begin(s, true, i)
  }
  assert(hits > 300, `${hits} hits`)
}
// ---- A friend behind a network ----
for (const [delay, jitter, loss, burst] of [[0, 0, 0, 0], [60, 20, .03, 120], [150, 40, .1, 200]]) {
  const worlds = [await fresh(true), await fresh(true)], view = await fresh(true), wires: { at: number, data: ArrayBuffer }[][] = [[], []], rnd = dice(3 + delay), hands = dice(77 + delay)
  let now = 0, dark = 0
  const duels = [0, 1].map(i => new Duel(worlds[i], i, 1, data => { if (now >= dark && rnd() >= loss) wires[1 - i].push({ at: now + delay + rnd() * jitter, data }) }, 0)), jigs = [new Taunt(), new Taunt()]
  const sent = [0, 0], seen = [0, 0], was = [false, false], on = [false, false], stop = [0, 0]
  for (; now < 240000; now++) {
    if (burst && rnd() < 1 / 4000) dark = now + burst
    for (const i of [0, 1]) {
      if (now % (16 + i) ) continue
      for (const w of wires[i].filter(w => w.at <= now)) duels[i].hear(w.data, now)
      wires[i] = wires[i].filter(w => w.at > now)
      duels[i].tick(now, (16 + i) / 1000, () => {
        // Presses it again and again, and now and then breaks off a dance with a key.
        if (!on[i] && hands() < 1 / 150) stop[i] = now + 300 + hands() * 3000
        const k = jigs[i].hold((hands() < 1 / 100 ? BITS.taunt : 0) | (now > stop[i] && now < stop[i] + 60 ? BITS.left : 0), duels[i].own.me), dances = (k & BITS.taunt) > 0
        if (dances && !on[i]) sent[i]++
        on[i] = dances; return k
      })
      assert(!duels[i].split, "the prints agree")
      duels[i].show(view); const sees = taunts(view.players[1]); if (sees && !was[i]) seen[1 - i]++; was[i] = sees
    }
  }
  for (const i of [0, 1]) assert(sent[i] > 20 && Math.abs(sent[i] - seen[i]) <= (on[i] ? 1 : 0), `${delay} ms: ${sent[i]} dances, and the friend saw ${seen[i]}`)
  console.log(`${delay} ms, ${loss * 100}% lost: ${sent.join(" and ")} dances, all seen once`)
}
console.log(`ok, a taunt changes nothing in the match and gives way to every key`)
