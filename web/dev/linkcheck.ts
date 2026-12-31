// Checks how packets travel between two pages, over made-up sockets: both ways at once, a way that
// stalls or fails, and late copies. Usage: bun dev/linkcheck.ts [seed]
import assert from "node:assert/strict"

let now = 0
const later: { at: number, run: () => void }[] = [], timers: (() => void)[] = []
const after = (ms: number, run: () => void) => { later.push({ at: now + ms, run }) }
class Socket {
  static OPEN = 1
  readyState = 1
  onmessage?: (ev: { data: unknown }) => void
  out: (data: ArrayBuffer) => void = () => {}
  constructor() { made.push(this) }
  send(data: string | ArrayBuffer | Uint8Array) { if (typeof data !== "string") this.out(new Uint8Array(data as ArrayBuffer).slice().buffer) }
  close() {}
}
const made: Socket[] = []
performance.now = () => now
Object.assign(globalThis, { WebSocket: Socket, addEventListener() {}, removeEventListener() {}, document: { hidden: false }, sessionStorage: { getItem: () => null, setItem() {} }, setInterval: (f: () => void) => timers.push(f) })
const { Link } = await import("../src/net/link")

interface Way { delay: number, dead?: boolean, stalled?: boolean }
/** Two pages with a room and a channel between them. `ways[i]` is how what page i sends travels. */
function pair(ways: { room: Way, channel: Way }[]) {
  made.length = timers.length = later.length = 0
  const got: number[][] = [[], []], links = [0, 1].map(i => new Link("ABCDEF", "x", { room() {}, away() {}, closed() {}, packet: () => { got[i].push(now) } }) as any)
  const queue: ArrayBuffer[][] = [[], []], room = [0, 0], server = [0, 1].map(() => ({ left: 400, at: 0 }))
  const flood = (i: number) => { const s = server[i]; s.left = Math.min(400, s.left + (now - s.at) * 0.08) - 1; s.at = now; assert(s.left >= 0, "the server must not take a page for a flood") }
  const pass = (i: number, data: ArrayBuffer) => after(ways[i].room.delay, () => { flood(i); room[i]++; made[1 - i].onmessage!({ data }) })
  links.forEach((l, i) => {
    made[i].out = data => { if (ways[i].room.stalled) queue[i].push(data); else if (!ways[i].room.dead) pass(i, data) }
    l.channel = { readyState: "open", send: (data: ArrayBuffer | Uint8Array) => { const copy = new Uint8Array(data as ArrayBuffer).slice().buffer; if (!ways[i].channel.dead) after(ways[i].channel.delay, () => links[1 - i].hear(copy)) } }
  })
  const run = (ms: number, frame = 1000 / 60) => {
    let next = now, ping = now
    for (const end = now + ms; now < end; now++) {
      for (let k = 0; k < later.length;) if (later[k].at <= now) later.splice(k, 1)[0].run(); else k++   // in order, as a WebSocket does
      if (now >= ping) { ping += 500; timers.forEach(f => f()) }
      if (links[0].playing && now >= next) { next += frame; for (const l of links) l.send(new Uint8Array([1, 0, 0, 0]).buffer) }
    }
  }
  return { links, got, room, ways, run, play() { links.forEach(l => { l.playing = true }) }, release(i: number) { ways[i].room.stalled = false; queue[i].splice(0).forEach(d => pass(i, d)) } }
}
const most = (at: number[], from: number) => at.filter(t => t > from).reduce((m, t, i, a) => i ? Math.max(m, t - a[i - 1]) : m, 0)

for (const [room, channel] of [[40, 55], [60, 35]]) {
  const p = pair([0, 1].map(() => ({ room: { delay: room }, channel: { delay: channel } })))
  p.run(6000)
  for (const l of p.links) assert(Math.abs(l.rtt - 2 * Math.min(room, channel)) < 6, `the quicker way counts, and late copies do not: ${l.rtt}`)
}
for (const dead of ["room", "channel"] as const) {
  const p = pair([0, 1].map(i => ({ room: { delay: 40, dead: dead === "room" && !i }, channel: { delay: 50, dead: dead === "channel" && !i } })))
  p.play(); p.run(8000)
  for (const at of p.got) assert(most(at, now - 6000) < 60, `with the ${dead} dead one way, packets go on`)
}
// The room stalls one way, in the lobby or in a match, also while the friend's channel is dead.
for (const [play, deaf, ms] of [[true, false, 15000], [true, true, 15000], [true, false, 300000], [true, true, 300000], [false, false, 300000], [true, false, 2400000]] as const) {
  const p = pair([0, 1].map(() => ({ room: { delay: 40 }, channel: { delay: 50 } })))
  if (play) p.play()
  p.run(3000); p.ways[0].room.stalled = true; p.ways[1].channel.dead = deaf; p.run(ms)
  const from = now; p.release(0); p.run(3000)
  if (play) for (const at of p.got) assert(most(at, from) < 60)
  const before = p.room[0]; p.run(1000)
  if (play) assert(p.room[0] - before > 25, "the room is used in full again once it works")
}
// The room stalls both ways, briefly on its own, or for long while a channel carries the match and then dies.
for (const [ms, alone] of [[2000, true], [4000, true], [9000, true], [520000, false], [3000000, false]] as const) {
  const p = pair([0, 1].map(() => ({ room: { delay: 40 }, channel: { delay: 50, dead: alone } })))
  if (alone) p.links.forEach(l => { l.channel.readyState = "closed" })
  p.play(); p.run(3000)
  p.ways.forEach(w => { w.room.stalled = true }); p.run(ms); p.release(0); p.release(1); p.ways.forEach(w => { w.channel.dead = true })
  const from = now + 400; p.run(6000)
  for (const at of p.got) assert(at.some(t => t > from && t < from + 100) && most(at, from) < 60, "a match goes on as soon as the room does")
}
// Anything may stall or die and come back, in any order. Once all works, both ways are in full use.
let seed = Number(process.argv[2] ?? 7)
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
for (let game = 0; game < 150; game++) {
  const p = pair([0, 1].map(() => ({ room: { delay: 20 + rnd() * 80 }, channel: { delay: 20 + rnd() * 80 } })))
  if (rnd() < 0.7) p.play()
  for (let k = 0; k < 8; k++) {
    for (const i of [0, 1]) {
      p.ways[i].channel.dead = rnd() < 0.4
      if (rnd() < 0.5) p.ways[i].room.stalled = true; else p.release(i)
    }
    p.run(rnd() ** 6 * 900000)
  }
  p.play(); for (const i of [0, 1]) { p.release(i); p.ways[i].channel.dead = true }
  p.run(1000); const from = now, before = [...p.room]; p.run(1000)
  p.got.forEach((at, i) => assert(most(at, from) < 60 && at.at(-1)! > now - 60 && p.room[i] - before[i] > 25, `game ${game}: the room alone carries the match once it works`))
}
console.log("all checks passed")
process.exit(0)
