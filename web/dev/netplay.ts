// Two sides of an online match over a made-up network, one of them by thumb in every other match, with hands that see only their own late picture.
// Usage: bun dev/netplay.ts [matches per network]
import assert from "node:assert/strict"
import { Duel } from "../src/net/duel"
import { Fresh } from "../src/net/fresh"
import { DELAY, print } from "../src/net/rollback"
import { PLAYER_IDS, PLAYERS, RACKETS } from "../src/roster"
import { Run } from "../src/run"
import { PHASE, Sim, STROKES } from "../src/sim"
// @ts-expect-error the harness of the simulation is plain JavaScript
import { sim as eyes } from "../../sim/match.mjs"
// @ts-expect-error
import { feinter } from "../../sim/feints.mjs"
// @ts-expect-error
import { byThumb } from "../../sim/thumbs.mjs"
// @ts-expect-error
import { usual } from "../../sim/usual.mjs"

const bytes = await Bun.file(new URL("../public/sim.wasm", import.meta.url)).arrayBuffer()
const quantile = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0 }
const games = Number(process.argv[2] ?? 3), only = process.argv[3]
const worlds = [await Sim.from(bytes), await Sim.from(bytes)], sure = [await Sim.from(bytes), await Sim.from(bytes)], picture = await Sim.from(bytes)

// Delay one way, in ms. A burst is a moment in which nothing gets through. `room` is the delay of the
// second way, which every other packet takes as well.
const NETS: { delay: number, jitter: number, loss: number, burst: number, room?: number }[] = [{ delay: 0, jitter: 0, loss: 0, burst: 0 }, { delay: 35, jitter: 15, loss: 0.01, burst: 0 }, ...[50, 100, 150, 200].map(delay => ({ delay, jitter: 20, loss: 0.03, burst: 120 })), { delay: 101, jitter: 20, loss: 0.03, burst: 120, room: 60 }, { delay: 61, jitter: 20, loss: 0.03, burst: 120, room: 100 }]

for (const net of NETS) {
  if (only && net.delay !== Number(only)) continue
  const redo: number[] = [], jumps: number[] = [], depths: number[] = [], frames: number[] = []
  let attacks = 0, met = 0, seconds = 0, waiting = 0, sounds = 0, truth = 0, extra = 0, missing = 0, leads = 0, points = 0
  for (let g = 0; g < games; g++) {
    let seed = 11 + g * 97 + net.delay
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const pair = [PLAYER_IDS[g % PLAYER_IDS.length], PLAYER_IDS[(g * 3 + 1) % PLAYER_IDS.length]]
    worlds.forEach(w => { w.init({ seed: 5 + g * 41, level: 0, style: 0, target: 11, need: 1 }); w.two(); pair.forEach((id, i) => { w.player(i, PLAYERS[id]); w.racket(i, RACKETS[PLAYERS[id].racket]) }) })
    const wires: { at: number, data: ArrayBuffer }[][] = [[], []], hands = [g % 2 ? usual(325 + 123 * g) : byThumb(325 + 123 * g, () => duels[0].own, DELAY), feinter(.5)(991 + 77 * g)]
    let now = 0, dark = -1
    const count = [0, 0], duels = [0, 1].map(i => new Duel(worlds[i], i, 7, data => {
      if (net.room && count[i]++ % 2 === 0) wires[1 - i].push({ at: now + net.room + rnd() * net.jitter, data })
      if (now < dark || rnd() < net.loss) return
      wires[1 - i].push({ at: now + net.delay + rnd() * net.jitter, data })
    }, 0))
    const prints: number[][] = [[], []], heard = [new Fresh(), new Fresh()], runs = [new Run(), new Run()], truths = [new Run(), new Run()], struck: string[][] = [[], []], real = new Set<string>()
    let hits = 0, attack = false, seen = [0, 0]
    // The second side starts late and draws at another rate.
    const start = [0, 60 + rnd() * 60], next = [...start], every = [1000 / 60, 1000 / 75]
    while (sure.some(s => s.m.phase !== PHASE.OVER) || now < 1000) {
      now += 1
      assert(now < 1.2e6, "a match must end")
      if (net.burst && rnd() < 1 / 8000) dark = now + net.burst
      for (const i of [0, 1]) {
        const d = duels[i]
        if (now < next[i]) continue
        next[i] += every[i]
        for (const w of wires[i].filter(w => w.at <= now)) d.hear(w.data, now)
        wires[i] = wires[i].filter(w => w.at > now)
        const before = worlds[i].raw().slice(), step = d.back.step, from = performance.now()
        const played = d.tick(now, every[i] / 1000, () => { eyes.restore(worlds[i].raw()); if (i) eyes.turn(); return hands[i]() })
        frames.push(performance.now() - from)
        if (d.back.depth) {
          depths.push(d.back.depth)
          const after = d.back.state(step), jump = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2])
          jumps.push(jump)
          redo.push(d.back.depth)
        }
        if (!played && now > 1500 && !d.back.free) waiting += every[i]
        // What this side hears.
        d.show(picture)
        d.showSure(sure[i]); runs[i].settle(sure[i].m, sure[i].players[0])
        for (const key of heard[i].of(picture)) if (key.startsWith("hit")) { struck[i].push(key); runs[i].strike(picture.m, picture.players[0]) }
        for (; seen[i] <= d.back.sure; seen[i]++) {
          const state = d.back.state(seen[i])
          prints[i].push(print(state))
          eyes.restore(state)
          if (i) eyes.turn()
          truths[i].settle(eyes.m, eyes.players[0])
          if (i) continue
          const m = eyes.m
          if (m.hits !== hits) {
            hits = m.hits; real.add(`hit ${m.hits} ${m.hitter}`)
            if (attack) met++
            if (attack = ["smash", "kill"].includes(STROKES[m.last_stroke])) attacks++
          }
          if (m.phase === PHASE.DEAD && m.timer === 0) { attack = false; points++ }
        }
        assert(!d.split, "the prints agree")
      }
      if (now > 5000) leads = Math.max(leads, Math.abs(duels[0].back.step - duels[1].back.step))
    }
    const both = Math.min(prints[0].length, prints[1].length)
    for (let s = 0; s < both; s++) if (prints[0][s] !== prints[1][s]) assert.fail(`the two sides differ at step ${s} of ${both}`)
    for (const i of [0, 1]) for (let n = 1; n <= hits; n++) assert.equal(runs[i].upTo(n), truths[i].upTo(n), `side ${i} counts its clean hits up to ${n} right`)
    truth += real.size * 2
    for (const [i, list] of struck.entries()) {
      sounds += list.length
      assert.equal(new Set(list).size, list.length, "no hit sounds twice")
      const turned = new Set(i ? [...real].map(k => k.replace(/.$/, d => String(1 - Number(d)))) : real)
      extra += list.filter(k => !turned.has(k)).length; missing += [...turned].filter(k => !list.includes(k)).length
    }
    seconds += now / 1000
  }
  const big = jumps.filter(j => j > 0.3).length
  console.log(`${String(net.delay).padStart(3)} ms +${net.jitter}, ${net.loss * 100}% lost | ${points} points in ${Math.round(seconds)} s | played again: median ${quantile(depths, 0.5)} most ${Math.max(0, ...depths)} steps, whole tick p99 ${quantile(frames, 0.99).toFixed(2)} ms | shuttle jumps over 30 cm: ${(big / seconds * 60).toFixed(1)} a minute, p95 of corrections ${quantile(jumps, 0.95).toFixed(2)} m | attacks met ${(100 * met / attacks).toFixed(0)}% of ${attacks} | waiting ${(waiting / 20 / seconds).toFixed(2)}% | apart at most ${leads} steps | hits heard ${sounds} of ${truth}, wrongly ${extra}, not ${missing}`)
  assert(quantile(frames, 0.99) < 1, "going back takes under a millisecond")
  if (net.delay < 200) assert(waiting / 20 / seconds < 2, "the match does not keep stopping")
}
