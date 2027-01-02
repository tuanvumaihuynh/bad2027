// Plays machines of several kinds to `Sharpness` and looks at how sharp and how steady the picture stays. Usage: bun dev/sharpcheck.ts
import { Sharpness } from "../src/sharp"

// At second `t`: what the graphics card needs at two pixels a point, `fixed` of it at any size, and the processor beside it, in ms, and how often the screen shows a picture.
// With `waits` every picture is held until the screen is ready for it. Times vary by 3%, the same in every run.
interface Machine { card?: (t: number) => number, fixed?: number, busy?: (t: number) => number, hertz?: number, top?: number, waits?: boolean }
function run({ card = () => 8, fixed = 0, busy = () => 0, hertz = 60, top = 2, waits = false }: Machine, seconds: number) {
  const s = new Sharpness(top), seen: { t: number, ratio: number, ms: number }[] = [], changes: number[] = []
  let seed = 1
  const vary = () => { seed = seed * 16807 % 2147483647; return 1 + 0.06 * (seed / 2147483647 - 0.5) }
  for (let t = 0; t < seconds;) {
    const tick = 1000 / hertz, work = Math.max(fixed + (card(t) - fixed) * (s.ratio / 2) ** 2, busy(t)) * vary(), ms = waits ? Math.max(1, Math.ceil(work / tick)) * tick : Math.max(tick, work); t += ms / 1000
    if (s.after(ms / 1000)) changes.push(t)
    seen.push({ t, ratio: s.ratio, ms })
  }
  const share = (from: number, is: (x: typeof seen[0]) => boolean) => { let all = 0, yes = 0; for (const x of seen) if (x.t > from) { all += x.ms; if (is(x)) yes += x.ms } return yes / all }
  return { end: s.ratio, changes, seen: share, blurred: (from: number) => share(from, x => x.ratio < top), rough: (from: number) => share(from, x => x.ms > 1000 / 52), fps: (from: number) => { const a = seen.filter(x => x.t > from); return 1000 * a.length / a.reduce((n, x) => n + x.ms, 0) }, mean: (from: number) => { const a = seen.filter(x => x.t > from); return a.reduce((n, x) => n + x.ratio, 0) / a.length } }
}
let bad = 0
const check = (what: string, ok: boolean, told: string) => { console.log(ok ? "ok  " : "BAD ", what + ":", told); if (!ok) bad++ }
const pc = (x: number) => `${(x * 100).toFixed(1)}%`

for (const hertz of [60, 120]) { const r = run({ hertz }, 300); check(`a good computer at ${hertz} Hz stays sharp`, !r.changes.length, `${r.changes.length} changes`) }
{ const r = run({ busy: t => t < 1.4 ? 60 : 0 }, 60); check("a slow start of a second changes nothing", !r.changes.length, `${r.changes.length} changes`) }
{ const r = run({ busy: t => t > 20 && t < 50 ? 28 : 0 }, 120); check("busy for half a minute, then sharp", r.blurred(65) === 0, `${pc(r.blurred(65))} blurred afterwards`) }
// Screens and browsers that show fewer pictures, after starts of every length.
for (const hertz of [30, 48, 50]) {
  let worst = 0, most = 0
  for (let start = 0; start <= 12; start += 0.5) { const r = run({ hertz, busy: t => t < start ? 66 : 0 }, 900); worst = Math.max(worst, r.blurred(60)); most = Math.max(most, r.changes.filter(t => t > 60).length) }
  check(`${hertz} Hz is sharp after any start`, worst < 0.02 && most < 20, `at worst ${pc(worst)} blurred and ${most} changes in 14 minutes`)
}
{ const r = run({ card: () => 34 }, 600); check("a weak card runs smoothly", r.rough(60) < 0.06 && r.mean(60) > 1.3, `${pc(r.rough(60))} slow, ratio ${r.mean(60).toFixed(2)}`) }
for (const fixed of [0, 4, 6, 8]) {
  let fps = 60, least = 2
  for (let ms = 18; ms <= 40; ms += 2) { const r = run({ card: () => ms, fixed, waits: true }, 600); fps = Math.min(fps, r.fps(60)); least = Math.min(least, r.mean(60)) }
  check(`cards of 18 to 40 ms, ${fixed} of them fixed, that wait for the screen run smoothly`, fps > 54 && least > 0.9, `at worst ${fps.toFixed(1)} pictures a second and ratio ${least.toFixed(2)}`)
}
{ const r = run({ card: () => 120 }, 300); check("a very weak card gets few pixels", r.mean(60) < 0.95, `ratio ${r.mean(60).toFixed(2)}`) }
{ const r = run({ card: () => 40, busy: () => 24 }, 600); check("no fewer pixels than help", r.mean(60) > 1.3, `ratio ${r.mean(60).toFixed(2)} with a weak card and a busy processor`) }
{ const r = run({ card: t => t < 300 ? 60 : 8, busy: t => t % 60 < 0.1 ? 400 : 0 }, 900); check("a card that recovers is sharp again, in spite of a hitch a minute", r.blurred(380) < 0.02, `${pc(r.blurred(380))} blurred afterwards`) }
{ const r = run({ hertz: 30, card: t => t < 400 ? 8 : 80 }, 600); check("a card that gets slow after a long time is helped", r.mean(430) < 1.5, `ratio ${r.mean(430).toFixed(2)}`) }
{ const r = run({ hertz: 30, card: t => t < 400 ? 8 : 80, waits: true }, 700); check("also where it waits for the screen", r.seen(500, x => x.ms > 1000 / 28) < 0.06, `${pc(r.seen(500, x => x.ms > 1000 / 28))} below 30 Hz`) }
{ const r = run({ card: () => 2400 }, 300); check("a machine that hardly moves is helped too", r.end < 1, `ratio ${r.end.toFixed(2)}`) }
{ const r = run({ hertz: 30, top: 0.9 }, 300); check("few pixels to begin with stay", r.blurred(0) < 0.05, `${pc(r.blurred(0))} blurred`) }
process.exit(bad ? 1 : 0)
