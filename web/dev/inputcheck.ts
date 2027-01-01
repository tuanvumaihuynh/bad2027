// Plays the same shots through every source of input and fails when they come out differently, or when something
// stays held. Usage: bun dev/inputcheck.ts
import assert from "node:assert/strict"
import { BITS } from "../src/actions"
import { Keys, own } from "../src/input"
import { STROKES } from "../src/sim"
import { Thumbs } from "../src/thumbs"
// @ts-expect-error the harness of the simulation is plain JavaScript
import { sim, m, p, setM, setP, setS } from "../../sim/match.mjs"

// One pair of hands on a source: where to run, and a shot with its direction: -1 is left and long.
interface Hands { run(x: number, z: number): void, hold(shot: Shot): void, aim(x: number, z: number): void, jump(): void, letGo(shot: Shot): void, step(): number, free(): void }
type Shot = "drop" | "clear" | "smash"
function keyboard(): Hands {
  const keys = new Keys(), down = new Set<string>(), SHOT = { drop: "KeyJ", clear: "KeyK", smash: "KeyL" }
  const set = (code: string, on: boolean) => { if (on === down.has(code)) return; if (on) { down.add(code); keys.press(code) } else { down.delete(code); keys.release(code) } }
  const ways = (x: number, z: number) => { set("KeyA", x < 0); set("KeyD", x > 0); set("KeyW", z < 0); set("KeyS", z > 0) }
  return { run: ways, aim: (x, z) => ways(Math.abs(m.mark_x) < 2.2 ? x : 0, z), hold: s => set(SHOT[s], true), letGo: s => set(SHOT[s], false), jump() { set("Space", true); queueMicrotask(() => set("Space", false)) }, step: () => keys.take(), free() { down.clear(); keys.letGo() } }
}
function thumbs(): Hands {
  const t = new Thumbs(); let under: Shot = "drop"
  return {
    run(x, z) { t.run = (x < 0 ? BITS.left : x > 0 ? BITS.right : 0) | (z < 0 ? BITS.up : z > 0 ? BITS.down : 0) }, aim: (x, z) => t.drag(under, { x, z: -z }),
    hold: s => t.press(under = s), letGo: s => t.release(s), jump: () => t.jump(), step: () => t.take(() => own(sim)), free: () => t.clear(),
  }
}

const HIGH = { last: 3, z: 4.4, s: { y: 2.4, z: -5, vy: 14, vz: 20.5 } }, NET = { last: 7, z: 2.4, s: { y: 1.5, z: -.9, vy: 4.2, vz: 2.1 } }, HARD = { last: 5, z: 3.4, s: { y: 2.7, z: -3.4, vy: -9, vz: 60 } }
/** What is played against which shuttle, aimed across and long or short, and what has to come of it. */
const RALLY: { from: typeof HIGH, shot: Shot, x: number, z: number, jump?: boolean, want: string }[] = [
  { from: HIGH, shot: "clear", x: -1, z: -1, want: "clear" }, { from: HIGH, shot: "smash", x: 1, z: 0, want: "smash" }, { from: HIGH, shot: "smash", x: -1, z: 0, jump: true, want: "smash" },
  { from: HIGH, shot: "drop", x: 1, z: 0, want: "drop" }, { from: HIGH, shot: "drop", x: -1, z: 0, jump: true, want: "chop" },
  { from: NET, shot: "drop", x: 1, z: 0, want: "net" }, { from: NET, shot: "clear", x: 0, z: -1, want: "lift" }, { from: NET, shot: "smash", x: -1, z: 0, want: "drive" }, { from: HARD, shot: "drop", x: 0, z: 0, want: "block" },
]
async function play(h: Hands, { from, shot, x, z, jump }: (typeof RALLY)[0]) {
  sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 })
  setM({ phase: 1, hitter: 1, served: 0, rally: 4, last_stroke: from.last, timer: 0 }); setS({ x: .3, vx: 0, ...from.s }); setP(0, { x: -.3, z: from.z, think: 0 }); setP(1, { x: 0, z: -4 })
  let held = false, done = false, locked = 0, up = 0, mark = [0, 0]
  for (let i = 0; i < 400 && m.phase === 1 && m.hitter; i++) {
    const dx = m.spot_x - p.x, dz = m.spot_z - p.z
    if (!locked) h.run(m.cue < 8 && Math.abs(dx) > .15 ? dx : 0, m.cue < 8 && Math.abs(dz) > .15 ? dz : 0)
    if (!held && !done && m.cue < .55) { held = true; h.hold(shot) }
    if (!locked !== !m.lock) { locked = m.lock; h.run(0, 0) }
    if (held && m.lock) h.aim(x, z)
    if (jump && held && m.cue < .14) { jump = false; h.jump() }
    if (held && m.cue <= 0) { held = false; done = true; h.letGo(shot) }
    sim.step(h.step()); up = Math.max(up, p.y); if (m.lock) mark = [m.mark_x, -m.mark_z]
    await null
  }
  h.letGo(shot); h.run(0, 0)
  return { stroke: m.hitter ? "none" : STROKES[m.last_stroke], up: up > 0, side: Math.abs(mark[0]) < .7 ? 0 : Math.sign(mark[0]) }
}

// A key that is down for less than a step still counts, once.
const tap = new Keys(); tap.press("KeyL"); tap.release("KeyL")
assert.deepEqual([tap.take(), tap.take()], [BITS.smash, 0], "a short tap")

const SOURCES = { keyboard, thumbs }
for (const [name, make] of Object.entries(SOURCES)) {
  const h = make()
  for (const r of RALLY) assert.deepEqual(await play(h, r), { stroke: r.want, up: !!r.jump, side: r.x }, `${name}: ${r.jump ? "jump and " : ""}${r.shot}`)
  // However it is left, nothing stays down.
  const rest = h.step()
  h.run(1, -1); h.hold("clear"); h.hold("smash"); h.jump(); h.step(); h.free(); await null
  assert.equal(h.step(), rest, `${name}: something stays held`)
}
console.log(`ok ${RALLY.length} shots come out the same from ${Object.keys(SOURCES).join(" and ")}, and nothing stays held`)
