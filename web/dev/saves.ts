// Sets up the moments in which a save is all that is left, for film strips and checks.
import { SAVES, STROKES, type Sim, type Stroke } from "../src/sim.ts"
import { PLAYERS, type PlayerId } from "../src/roster.ts"

interface Moment { stroke: Stroke, from: [number, number, number], aim: [number, number], me: Record<string, number>, wait: number, key: number }
// The rival hits from here. The user starts to run `wait` seconds after it, a little too late for an ordinary stroke.
export const MOMENTS: Record<string, Moment> = {
  "dive right": { stroke: "smash", from: [0, 2.7, -4.6], aim: [-0.75, 0], me: { x: 0, z: 3.6 }, wait: 0.16, key: 32 },
  "dive left": { stroke: "smash", from: [0, 2.7, -4.6], aim: [0.75, 0], me: { x: 0, z: 3.6 }, wait: 0.16, key: 32 },
  "dive forwards": { stroke: "drop", from: [0, 2.5, -5], aim: [0, 0], me: { x: 0.2, z: 5.6 }, wait: 0.46, key: 32 },
  "legs": { stroke: "clear", from: [0, 2.6, -5], aim: [-0.3, 0.9], me: { x: 0, z: 2 }, wait: 0.51, key: 16 },
  "behind": { stroke: "smash", from: [0, 2.7, -4.6], aim: [0, 0], me: { x: 0, z: 2.4, vx: -4 }, wait: 0.1, key: 32 },
}
// The computer's own, at a smash from here, seen from its end of the court: whoever is filmed or checked is always player 0.
const RIVAL: Record<string, number> = { "dive rival left": -1, "dive rival right": 1 }
export const ALL = [...Object.keys(MOMENTS), ...Object.keys(RIVAL)]
const RUSH = [5, 10]

/** Starts the moment and returns the keys of its user, asked before every step. `mirror` swaps left and right. */
export function setUp(sim: Sim, what: string, id: PlayerId, seed = 1, late = 0) {
  const { stroke, from: [fx, fy, fz], aim, me: at, wait, key } = MOMENTS[what], p = sim.players[0], m = sim.m
  const mirror = PLAYERS[id].hand === "left" ? -1 : 1, names = Object.keys(p), rest = Object.keys(m), raw = () => sim.raw()
  sim.init({ seed: 1 + seed * 7919, level: 1, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS[id]); sim.player(1, PLAYERS.dang)
  const set = (base: number, all: string[], v: Record<string, number>) => { for (const k in v) raw()[base + all.indexOf(k)] = v[k] }
  set(0, ["x", "y", "z", "vx", "vy", "vz"], { x: fx * mirror, y: fy, z: fz, vx: 0, vy: 0, vz: 0 })
  set(6, names, { ...at, x: at.x * mirror, vx: (at.vx ?? 0) * mirror, leave: 1 })
  set(6 + names.length, names, { x: fx * mirror, z: fz - 0.38, cx: fx * mirror, cy: fy, cz: fz, lead: 0.12, t: 0, hit: 0, charge: 1, quality: 1, stroke: STROKES.indexOf(stroke), aim_x: aim[0] * mirror, aim_z: aim[1] })
  set(6 + 2 * names.length, rest, { phase: 1, hitter: 0, served: 0, rally: 4, last_stroke: 8, timer: 0 })
  const hits = m.hits
  let since = 0
  return () => {
    if (m.phase !== 1 || m.hits !== hits + 1) return 0
    if ((since += 1 / 120) <= wait + late) return 0
    const x = m.cue < 8 ? m.spot_x : m.land_x, z = m.cue < 8 ? m.spot_z : m.land_z, rush = RUSH.includes(m.last_stroke)
    return (x < p.x - 0.12 ? 1 : x > p.x + 0.12 ? 2 : 0) | (z < p.z - 0.12 ? 4 : z > p.z + 0.12 ? 8 : 0) | (rush || m.cue > 0 && (m.cue > 8 || m.cue < 0.8) ? key : 0)
  }
}
/** Starts one of `ALL` and returns what plays a step of it. */
export function begin(sim: Sim, what: string, id: PlayerId, seed = 1, late = 0) {
  if (!RIVAL[what]) { const keys = setUp(sim, what, id, seed, late); return () => sim.step(keys()) }
  // Most smashes it meets on its feet, and some it never sees: the next one it dives for is looked for.
  const names = Object.keys(sim.players[0]), rest = Object.keys(sim.m), world = new Float64Array(sim.size), way = RIVAL[what] * (PLAYERS[id].hand === "left" ? -1 : 1)
  const set = (base: number, all: string[], v: Record<string, number>) => { for (const k in v) sim.raw()[base + all.indexOf(k)] = v[k] }
  for (let n = 1000 * seed, found = 0; n < 1000 * seed + 9999; n++) {
    const deep = 4.4 + n * 0.618 % 1.2, x = (n * 0.414 % 1 - 0.5) * 2
    sim.init({ seed: 1 + n * 7919, level: 2, style: 0, target: 11, need: 1 }); sim.player(0, PLAYERS.dang); sim.player(1, PLAYERS[id])
    set(0, ["x", "y", "z", "vx", "vy", "vz"], { x, y: 2.7, z: deep, vx: 0, vy: 0, vz: 0 })
    set(6, names, { x, z: deep + 0.38, cx: x, cy: 2.7, cz: deep, lead: 0.12, t: 0, hit: 0, charge: 1, quality: 1, stroke: STROKES.indexOf("smash"), aim_x: -way * 0.85 })
    set(6 + 2 * names.length, rest, { phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: 8, timer: 0 })
    sim.save(world)
    while (sim.m.phase === 1 && !sim.players[1].save) sim.step(0)
    if (sim.players[1].save !== 1 || found++ < Math.round(late * 100) + 2) continue
    sim.restore(world); sim.turn()
    return () => { sim.turn(); sim.step(0); sim.turn() }
  }
  throw Error(`${id} never dives: ${what}`)
}
/** The save that is being played, or "". */
export const saving = (sim: Sim, i = 0) => SAVES[Math.max(0, sim.players[i].save)]
