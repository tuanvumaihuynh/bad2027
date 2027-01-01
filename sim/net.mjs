// Soft shots stay soft, however badly they are met: near the tape or far from it, high or low,
// rushed, stretched, and late in a duel at the net. From both ends of the court.
import assert from "node:assert/strict"
import { PHASE, STROKES } from "../web/src/sim.ts"
import { m, setM, setP, setS, sim } from "./match.mjs"

const FASTEST = { net: 20, block: 20, drop: 28, chop: 28 }   // m/s off the racket; a drop comes from the back of the court
const HIGHEST = 7        // metres: high enough to be an easy kill, and still on its way over
const most = { speed: 0, top: 0 }
let shots = 0, over = 0
for (const i of [0, 1]) for (const stroke of ["net", "block", "drop", "chop"])
  for (const z of [.05, .2, .5, 1, 1.8, 2.6]) for (const y of [.4, .9, 1.4, 1.9, 2.4])
    for (const quality of [.1, .4, .7, 1]) for (const duel of [0, 2, 8]) for (const aim of [-1, 0, 1]) for (const depth of [-1, 0, 1]) {
      if (stroke === "drop" && y < 1.75) continue   // a drop is hit overhead
      if (stroke === "chop" && y < 2.3) continue   // and a chop out of a jump
      const sd = i ? -1 : 1, at = { cx: 0, cy: y, cz: sd * z }
      sim.init({ seed: 1 + shots, level: 1, style: 0, target: 11, need: 1 }); sim.two()
      setM({ phase: PHASE.RALLY, hitter: 1 - i, served: 0, rally: 4, last_stroke: STROKES.indexOf("net"), timer: 0, duel })
      setS({ x: 0, y, z: at.cz, vx: 0, vy: 0, vz: 0 })
      setP(i, { ...at, x: -sd * .4, z: at.cz + sd * .5, stroke: STROKES.indexOf(stroke), lead: .18, t: .18, hit: 0, quality, charge: 1, aim_x: aim, aim_z: depth, grade: -.2 * (1 - quality) })
      sim.versus(0, 0)
      const how = `${stroke} from end ${i}, ${z} m from the net, ${y} m high, quality ${quality}, duel ${duel}, aim ${aim} ${depth}`
      assert.equal(m.hitter, i, `not played: ${how}`); assert.equal(m.hits, 1)
      const speed = m.last_speed
      let top = 0, crossed = false
      while (m.phase === PHASE.RALLY && m.hits === 1) { top = Math.max(top, sim.shuttle.y); crossed ||= sim.shuttle.z * sd < 0; sim.versus(0, 0) }
      assert(speed <= FASTEST[stroke], `${(speed * 3.6).toFixed(0)} km/h: ${how}`)
      assert(top < HIGHEST, `${top.toFixed(1)} m up: ${how}`)
      most.speed = Math.max(most.speed, speed); most.top = Math.max(most.top, top); shots++; if (crossed) over++
    }
assert(over > shots * .6, `only ${over} of ${shots} cross the net`)
console.log(`soft shots: ${shots}, fastest ${(most.speed * 3.6).toFixed(0)} km/h, highest ${most.top.toFixed(1)} m, over the net ${(100 * over / shots).toFixed(0)}%`)

// Only the soft shots are held down. A clear and a lift met badly still go up steeply, as far as the roof over them allows.
for (const i of [0, 1]) for (const [stroke, y, least] of [["lift", .5, 1.05], ["clear", 2.4, .95]]) {
  const sd = i ? -1 : 1, at = { cx: 0, cy: y, cz: sd * 4 }
  sim.init({ seed: 5, level: 1, style: 0, target: 11, need: 1 }); sim.two()
  setM({ phase: PHASE.RALLY, hitter: 1 - i, served: 0, rally: 4, last_stroke: STROKES.indexOf("drop"), timer: 0 })
  setS({ x: 0, y, z: at.cz, vx: 0, vy: 0, vz: 0 })
  setP(i, { ...at, x: -sd * .4, z: at.cz + sd * .5, stroke: STROKES.indexOf(stroke), lead: .18, t: .18, hit: 0, quality: .4, charge: 1, aim_x: 0, aim_z: -1, grade: 0 })
  sim.versus(0, 0)
  const { vx, vy, vz } = sim.shuttle, up = Math.atan2(vy, Math.hypot(vx, vz))
  assert.equal(m.hitter, i); assert(up > least, `a ${stroke} leaves at ${up.toFixed(3)} rad`)
}
