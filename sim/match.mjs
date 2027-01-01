import { readFile } from "node:fs/promises"
import { Sim, STROKES } from "../web/src/sim.ts"
import { PLAYERS, RACKETS, STYLES } from "../web/src/roster.ts"
export const sim = await Sim.from(await readFile(new URL("../web/public/sim.wasm", import.meta.url)))
export const { m, players: [p, o] } = sim
// Writes fields by name, to set up a situation.
const BODY = ["x", "y", "z", "vx", "vy", "vz"], P = Object.keys(p), M = Object.keys(m)
const write = (names, from, v) => { for (const k in v) { if (!names.includes(k)) throw Error("no field " + k); sim.raw()[from + names.indexOf(k)] = v[k] } }
export const setS = v => write(BODY, 0, v), setP = (i, v) => write(P, 6 + i*P.length, v), setM = v => write(M, 6 + 2*P.length, v)
// Where the computer plays a character it has the style of that character, as in the game; `styles` can replace them.
export function play(seed, level, keys, pair = [], stats, target = 11, styles = STYLES) {
  stats?.reset()
  sim.init({ seed, level, target, need: 1 })
  pair.forEach((id, i) => {
    sim.player(i, PLAYERS[id])
    sim.racket(i, RACKETS[PLAYERS[id].racket])
    if (i || !keys) sim.style(i, styles[id] ?? {})
  })
  let ticks = 0
  while (m.phase !== 3) {
    if (++ticks > 500000) throw Error("stuck " + seed + " "+JSON.stringify(m))
    if (keys) sim.step(keys())
    else sim.auto()
    stats?.observe()
    if (m.phase === 2 && m.timer === 0) {
      if (sim.raw().some(x => !Number.isFinite(x))) throw Error("nonfinite " + seed)
      stats?.point()
    }
  }
  return m.games0
}
export const pct = (n, d) => (100 * n / d).toFixed(1) + "%"
export function report() {
  const rallies = [], mix = {}, ends = {}
  let hits = 0, nets = 0, bh = 0, whiffs = 0
  function observe() {
    if (m.hits && m.hits !== hits) {
      hits = m.hits
      nets = m.nets
      whiffs = m.whiffs
      const st = STROKES[m.last_stroke], a = sim.players[m.hitter]
      mix[st] = (mix[st] || 0) + 1
      if (a.cy > 1.75 && a.backhand) bh++
    }
  }
  function point() {
    rallies.push(m.rally)
    const end = !m.land_in ? m.nets > nets ? "net" : "out" : m.whiffs > whiffs ? "forced" : "winner"
    ends[end] = (ends[end] || 0) + 1
  }
  function line() {
    rallies.sort((a,b) => a-b)
    return ["points", rallies.length, "longest", rallies.at(-1), "median", rallies[rallies.length >> 1], "p90", rallies[Math.floor(.9*rallies.length)], "overhead BH", bh, JSON.stringify(mix), JSON.stringify(ends)].join(" ")
  }
  return { rallies, observe, point, line, print: () => console.log(line()), reset() { hits = 0 } }
}
