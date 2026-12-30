// Plays every court sound, old against new, and measures both offline through
// the same chain the game uses. `?measure=1` measures as the page opens.
import { OldSound } from "../dev/old-audio"
import { Sound } from "./audio"
import type { Stroke } from "./sim"

type Side = "old" | "new"
type Pair = { old: OldSound, new: Sound }
// Moments to call at, in seconds, so the same script runs live and offline.
type Cue = [at: number, play: () => void]
interface Item { name: string, note: string, cues(s: Pair, side: Side, power: number, far: boolean): Cue[] }

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!
// Speeds, m/s, are the slow and fast ends seen in computer matches.
const hit = (name: string, note: string, st: Stroke, slow: number, fast: number, quality = 1): Item => ({ name, note, cues: (s, side, power, far) => {
  const v = slow + (fast - slow) * power
  return [[0, () => side === "old" ? s.old.hit(v, 0, far) : s.new.hit(st, v, quality, 0, far)]]
} })
const RALLY: [gap: number, st: Stroke, speed: number, quality: number][] = [
  [0.2, "serveShort", 10, 1], [0.7, "lift", 30, 0.9], [1.3, "smash", 72, 1], [0.45, "block", 9, 0.8], [0.75, "net", 8, 1], [0.6, "lift", 26, 0.35],
  [1.2, "smash", 66, 0.9], [0.42, "drive", 28, 0.9], [0.4, "drive", 30, 1], [0.38, "drive", 31, 0.8], [0.4, "lift", 34, 1], [1.2, "drop", 19, 1], [0.9, "clear", 58, 1], [1.3, "smash", 78, 1],
]
const ITEMS: Item[] = [
  hit("Smash", "also the kill at the net", "smash", 38, 78),
  hit("Clear and lift", "also the high serve", "clear", 20, 75),
  hit("Drop", "", "drop", 14, 25),
  hit("Net shot", "also the block and short serve", "net", 5, 15),
  hit("Drive", "", "drive", 12, 31),
  hit("Mishit clear", "poor contact, quality 0.3", "clear", 20, 60, 0.3),
  hit("Mishit smash", "quality 0.3", "smash", 38, 62, 0.3),
  { name: "Swing", note: "racket through the air", cues: (s, side, power) => [[0, () => s[side].swish(power, 0)]] },
  { name: "Swing and smash", note: "timed as in a match", cues: (s, side, power, far) => [[0, () => s[side].swish(1, 0)], ...ITEMS[0].cues(s, side, power, far).map(([, f]): Cue => [0.07, f])] },
  { name: "Shuttle lands", note: "", cues: (s, side, power) => [[0, () => side === "old" ? s.old.land(0) : s.new.land(4 + 14 * power, 0)]] },
  { name: "Into the net", note: "caught by the mesh", cues: (s, side) => [[0, () => side === "old" ? s.old.net(0) : s.new.net(false, 0)]] },
  { name: "Off the tape", note: "tumbles over", cues: (s, side) => [[0, () => side === "old" ? s.old.net(0) : s.new.net(true, 0)]] },
  { name: "Fast rally", note: "14 hits with shoes and crowd", cues: (s, side) => {
    const cues: Cue[] = []; let t = 0
    RALLY.forEach(([gap, st, speed, quality], i) => {
      const x = Math.sin(i * 2.3) * 2, far = i % 2 === 1; t += gap
      cues.push([t - 0.07, () => s[side].swish(st === "smash" || st === "clear" ? 1 : 0.3, x)],
        [t, () => side === "old" ? s.old.hit(speed, x, far) : s.new.hit(st, speed, quality, x, far)], [t + 0.2, () => s[side].squeak(-x)])
      if (st === "smash") cues.push([t + 0.25, () => s[side].thud(x)])
    })
    cues.push([t + 0.4, () => { if (side === "old") s.old.land(1); else s.new.land(14, 1); s[side].cheer(1) }])
    return cues
  } },
]

const live: Pair = { old: new OldSound(), new: new Sound() }
const volume = $<HTMLInputElement>("#volume"), power = $<HTMLInputElement>("#power"), far = $<HTMLInputElement>("#far"), hall = $<HTMLInputElement>("#hall")
let timers: number[] = [], current: Side | null = null
function wake(side: Side) {
  // One hall at a time: starting a side hushes the other.
  if (current !== side) { live[side === "old" ? "new" : "old"].setVolume(0); current = side }
  live[side].start(); live[side].setVolume(volume.valueAsNumber); live[side].setMurmur(hall.checked ? 0.05 : 0)
}
function play(item: Item, side: Side, times: number) {
  timers.forEach(clearTimeout); timers = []; wake(side)
  const rally = item.name === "Fast rally"
  if (rally) live[side].setMurmur(0.05)
  for (let i = 0; i < times; i++) for (const [at, f] of item.cues(live, side, power.valueAsNumber, far.checked)) timers.push(setTimeout(f, 40 + (at + i * 0.6) * 1000))
}
volume.oninput = () => { if (current) live[current].setVolume(volume.valueAsNumber) }
hall.onchange = () => wake(current ?? "new")

const KEEP = "bad2027-sounds"
let kept: Record<string, Side> = {}
try { kept = JSON.parse(localStorage.getItem(KEEP) ?? "{}") } catch { /* a private window starts afresh */ }
const report = () => { $<HTMLTextAreaElement>("#choice").value = ITEMS.map(i => `${i.name}: ${kept[i.name] ?? "-"}`).join("\n") }
const button = (text: string, label: string, f: () => void) => { const b = document.createElement("button"); b.textContent = text; b.ariaLabel = label; b.onclick = f; return b }
for (const item of ITEMS) {
  const row = $<HTMLTableSectionElement>("tbody").insertRow(), name = row.insertCell(), note = document.createElement("small")
  note.textContent = item.note; name.append(item.name, note)
  for (const side of ["old", "new"] as const) {
    const cell = row.insertCell()
    cell.append(button("Play", `Play ${side} ${item.name}`, () => play(item, side, 1)))
    if (item.name !== "Fast rally") cell.append(" ", button("x6", `Play ${side} ${item.name} six times`, () => play(item, side, 6)))
  }
  const cell = row.insertCell()
  for (const side of ["old", "new"] as const) {
    const label = document.createElement("label"), radio = document.createElement("input")
    Object.assign(radio, { type: "radio", name: item.name, checked: kept[item.name] === side })
    radio.onchange = () => { kept[item.name] = side; report(); try { localStorage.setItem(KEEP, JSON.stringify(kept)) } catch { /* still shown below */ } }
    label.append(radio, ` ${side} `); cell.append(label)
  }
}
report()

const RATE = 48000, db = (v: number) => 20 * Math.log10(Math.max(1e-6, v))
async function render(item: Item, side: Side, level: number): Promise<AudioBuffer> {
  const rally = item.name === "Fast rally", c = new OfflineAudioContext(2, RATE * (rally ? 14 : 1), RATE)
  const s: Pair = { old: new OldSound(), new: new Sound() }
  s[side].volume = level; if (!rally) s[side].murmur = 0
  s[side].start(c)
  // Offline time only stops on blocks of 128 samples, so cues that share one run together.
  const at = new Map<number, (() => void)[]>()
  for (const [t, f] of item.cues(s, side, 0.8, false)) { const k = Math.round((t + 0.05) * RATE / 128); at.set(k, [...at.get(k) ?? [], f]) }
  for (const [k, fs] of at) void c.suspend(k * 128 / RATE).then(() => { fs.forEach(f => f()); void c.resume() })
  return c.startRendering()
}
// Loudness is the loudest 50 ms; length runs until 30 dB below the peak; the
// centre is the balance point of the spectrum, higher being brighter.
function study(b: AudioBuffer) {
  const l = b.getChannelData(0), r = b.getChannelData(1), n = l.length, W = RATE / 20
  let peak = 0, clipped = 0, first = -1, last = 0
  for (let i = 0; i < n; i++) { const v = Math.max(Math.abs(l[i]), Math.abs(r[i])); peak = Math.max(peak, v); if (v >= 1) clipped++ }
  for (let i = 0; i < n; i++) if (Math.max(Math.abs(l[i]), Math.abs(r[i])) > peak * 0.0316) { if (first < 0) first = i; last = i }
  let loud = 0
  for (let i = 0; i + W <= n; i += W / 4) { let e = 0; for (let j = i; j < i + W; j++) e += (l[j] * l[j] + r[j] * r[j]) / 2; loud = Math.max(loud, e / W) }
  // A plain transform of the 85 ms from the onset, up to 12 kHz.
  const N = 4096; let sum = 0, mass = 0
  for (let k = 2; k < N / 4; k += 2) {
    let re = 0, im = 0
    for (let j = 0; j < N; j++) { const v = l[Math.min(n - 1, first + j)], a = 2 * Math.PI * k * j / N; re += v * Math.cos(a); im -= v * Math.sin(a) }
    const e = re * re + im * im; sum += e * k * RATE / N; mass += e
  }
  return { peak: db(peak), clipped, loud: db(Math.sqrt(loud)), ms: (last - first) / RATE * 1000, late: first / RATE * 1000 - 50, centre: sum / mass }
}
async function measure() {
  const out = $("#report"), lines = [`${"at power 0.8, volume 0.8".padEnd(20)}      peak dB  loud dB  repeats +-dB  length ms  onset ms  centre Hz  clipped (at full volume)`]
  out.hidden = false; out.textContent = "Measuring..."
  for (const item of ITEMS) for (const side of ["old", "new"] as const) {
    const runs: ReturnType<typeof study>[] = []
    for (let i = 0; i < (item.name === "Fast rally" ? 1 : 8); i++) runs.push(study(await render(item, side, 0.8)))
    const full = study(await render(item, side, 1)), mean = (k: keyof typeof full) => runs.reduce((a, r) => a + r[k], 0) / runs.length, louds = runs.map(r => r.loud)
    lines.push(`${item.name.padEnd(20)} ${side}  ${Math.max(...runs.map(r => r.peak)).toFixed(1).padStart(7)}  ${mean("loud").toFixed(1).padStart(7)}  ${((Math.max(...louds) - Math.min(...louds)) / 2).toFixed(1).padStart(12)}  ${mean("ms").toFixed(0).padStart(9)}  ${(item.name === "Fast rally" ? "-" : mean("late").toFixed(1)).padStart(8)}  ${mean("centre").toFixed(0).padStart(9)}  ${String(full.clipped).padStart(7)}`)
    out.textContent = lines.join("\n")
  }
  out.dataset.done = "1"
}
$("#measure").onclick = () => void measure()
if (new URLSearchParams(location.search).has("measure")) void measure()
