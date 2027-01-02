// Plays machines of several kinds to `Sharpness` and looks at how sharp the picture stays. Usage: bun dev/sharpcheck.ts
import { Sharpness } from "../src/sharp"

// `card` is what the graphics card needs at two pixels a point, `rest` what anything else makes a frame take at least, in ms.
type Machine = { card: number, rest: (t: number) => number }
function run(m: Machine, seconds: number) {
  const s = new Sharpness(2), seen: { t: number, ratio: number, ms: number }[] = []
  let changes = 0
  for (let t = 0; t < seconds;) {
    const ms = Math.max(1000 / 60, m.card * (s.ratio / 2) ** 2, m.rest(t)); t += ms / 1000
    if (s.after(ms / 1000)) changes++
    seen.push({ t, ratio: s.ratio, ms })
  }
  return { end: s.ratio, changes, from: (t: number) => seen.filter(x => x.t > t) }
}
let bad = 0
const check = (what: string, ok: boolean, told: string) => { console.log(ok ? "ok  " : "BAD ", what, told); if (!ok) bad++ }
const none = () => 0

const good = run({ card: 8, rest: none }, 300)
check("a good computer stays sharp", good.end === 2 && !good.changes, `${good.end}`)
const load = run({ card: 8, rest: t => t < 1.4 ? 60 : 0 }, 60)
check("a slow start changes nothing", !load.changes, `${load.changes} changes`)
const busy = run({ card: 8, rest: t => t > 20 && t < 50 ? 28 : 0 }, 120)
check("busy for half a minute, then sharp again", busy.end === 2, `${busy.end}`)
const capped = run({ card: 8, rest: () => 1000 / 30 }, 300), blurred = capped.from(0).filter(x => x.ratio < 2).length / capped.from(0).length
check("held at 30 frames a second it stays sharp", blurred < 0.12, `${(blurred * 100).toFixed(0)}% of the frames less sharp`)
const weak = run({ card: 34, rest: none }, 600), late = weak.from(120), rough = late.filter(x => x.ms > 1000 / 52).length / late.length
check("a weak card runs smoothly", rough < 0.1, `${(rough * 100).toFixed(0)}% slow frames, ratio ${weak.end.toFixed(2)}, ${weak.changes} changes in ten minutes`)
const poor = run({ card: 120, rest: none }, 300)
check("a very weak card gets the least", poor.end < 0.95, `${poor.end.toFixed(2)}`)
process.exit(bad ? 1 : 0)
