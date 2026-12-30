import { DRAIN_MS, LEAD_MS, RUN_MS, SEND_HZ, type ToPlayer } from "../src/protocol.ts"
import { Link, type Way } from "./link.ts"
import { Meter, readReport, type Report } from "./meter.ts"

type Both = Record<Way, Report | null>
interface Side { net: string; hidden: boolean; route: string; paths: Both }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const make = $<HTMLButtonElement>("make"), again = $<HTMLButtonElement>("again"), copy = $<HTMLButtonElement>("copy")
const net = $<HTMLInputElement>("net"), code = $<HTMLInputElement>("code"), results = $("results")

let link: Link | undefined
let place = { me: "?", room: "?", peer: null as string | null }
let run: { n: number; left: number; meters: Record<Way, Meter>; hidden: boolean; route?: string; counts?: Record<Way, number>; mine?: Side; theirs?: Side; shown?: boolean } | undefined
let ended = ""
const log: string[] = []

const say = (text: string, bad = false) => { $("status").textContent = text; $("status").classList.toggle("bad", bad) }

async function create() {
  make.disabled = true
  say("Making a room…")
  try {
    const res = await fetch("/rooms", { method: "POST" })
    const reply = await res.json()
    if (!res.ok) return say(reply.why, true)
    location.hash = reply.code // reloads, then joins
  } catch { say("The server did not answer. Try again.", true) }
  finally { make.disabled = false }
}

function join() {
  const room = location.hash.slice(1).toUpperCase()
  link?.hangUp()
  if (!/^[A-Z2-9]{6}$/.test(room)) return
  $("start").hidden = true
  $("room").hidden = false
  $("roomcode").textContent = room
  say("Joining…")
  link = new Link(room, { message: hear, packet: (way, data) => run?.meters[way].take(data, performance.now()), close: closed })
}

function closed() {
  again.hidden = true
  $("start").hidden = false
  say(ended || "Not connected. The code may be wrong or used up, or the room full. Reload to try again, or make a new room.", true)
}

function hear(msg: ToPlayer) {
  if (msg.t === "hello") {
    place = { me: msg.colo, room: msg.room, peer: null }
    say("Waiting for the other computer. Send it the link.")
  } else if (msg.t === "peer") {
    place.peer = msg.colo
    run = undefined
    again.hidden = true
    say(msg.colo ? "Connecting both computers…" : "The other computer left. Waiting for it to come back.")
  } else if (msg.t === "path") {
    $("path").textContent = msg.sfu ? "" : `No connection through the SFU, so only WebSocket is measured. ${msg.why}`
    again.hidden = false
    offer(msg.left)
  } else if (msg.t === "run") measure(msg.n, msg.left)
  else if (msg.t === "report" && msg.n === run?.n) {
    const counts = (msg.data as { counts?: Record<Way, number> } | null)?.counts
    if (counts) { run.counts = { sfu: count(counts.sfu), ws: count(counts.ws) }; finish() }
    else { run.theirs = readSide(msg.data); show() }
  }
  else if (msg.t === "over") ended = msg.why
}

function offer(left: number) {
  again.disabled = !left
  again.textContent = left ? `Measure again (${left} left)` : "No measurements left in this room"
}

/** How many packets the other side says it sent, within what a run can hold. */
const count = (n: unknown) => typeof n === "number" ? Math.max(0, Math.min(SEND_HZ * RUN_MS / 1000 + 60, Math.floor(n) || 0)) : 0

async function measure(n: number, left: number) {
  const start = performance.now(), end = start + LEAD_MS + RUN_MS
  const me = run = { n, left, meters: { sfu: new Meter(n, start), ws: new Meter(n, start) }, hidden: document.hidden } as NonNullable<typeof run>
  offer(left)
  again.disabled = true
  for (let next = start + LEAD_MS; next < end; ) {
    await new Promise(done => setTimeout(done, next - performance.now()))
    if (run !== me) return
    const now = performance.now()
    link!.send("sfu", me.meters.sfu.next(now))
    link!.send("ws", me.meters.ws.next(now))
    say(`Measuring, ${Math.ceil((end - now) / 1000)} s left. Keep this tab in front on both computers.`)
    // A frame that comes late is skipped, as in the game: the next packet repeats its inputs.
    next = Math.max(next + 1000 / SEND_HZ, now)
  }
  await new Promise(done => setTimeout(done, DRAIN_MS))
  if (run !== me) return
  me.route = await link!.route()
  if (run !== me) return
  link!.say({ t: "report", n: me.n, data: { counts: { sfu: me.meters.sfu.sent, ws: me.meters.ws.sent } } })
  say("Waiting for the other computer's figures…")
  // Starting over throws unfinished figures away, so allow it only once they are clearly not coming.
  setTimeout(() => { if (run === me) offer(left) }, 5000)
  finish()
}

/** Works out this side's figures, once the late packets are in and the other side has said how many it sent. */
function finish() {
  const me = run!
  if (me.route === undefined || !me.counts || me.mine) return
  me.mine = {
    net: net.value.trim(), hidden: me.hidden, route: me.route,
    paths: { sfu: me.meters.sfu.report(me.counts.sfu), ws: me.meters.ws.report(me.counts.ws) },
  }
  link!.say({ t: "report", n: me.n, data: me.mine })
  show()
}

function readSide(data: unknown): Side {
  const d = (data ?? {}) as Partial<Side>
  return {
    net: String(d.net ?? "").slice(0, 40), hidden: d.hidden === true, route: String(d.route ?? "").slice(0, 40),
    paths: { sfu: readReport(d.paths?.sfu), ws: readReport(d.paths?.ws) },
  }
}

const ms = (...v: number[]) => v.map(x => x >= 9999 ? "lost" : x.toFixed(0)).join(" / ")
const pct = (x: number) => `${(Math.max(0, x) * 100).toFixed(1)}%`

/** What the game cares about: does nearly every input arrive before the other player needs it? */
function verdict(a: Report | null, b: Report | null) {
  if (!a || !b) return "no connection"
  const slow = Math.max(a.in95, b.in95)
  if (slow <= 90) return "good to play"
  return Math.max(a.in50, b.in50) <= 90 ? "uneven: some shots would jump" : "too slow"
}

function show() {
  const { mine, theirs, n, left, shown } = run!
  if (!mine || !theirs || shown) return
  run!.shown = true
  offer(left)
  const rows: [string, (me: Report, them: Report) => string][] = [
    ["Round trip, typical / 95% / 99% (ms)", me => ms(me.rtt50, me.rtt95, me.rtt99)],
    ["Their keys reach you*, typical / 95% / 99% (ms)", me => ms(me.in50, me.in95, me.in99)],
    ["Your keys reach them*, typical / 95% / 99% (ms)", (_, them) => ms(them.in50, them.in95, them.in99)],
    ["Keys later than 90 ms*, to you / to them", (me, them) => `${pct(me.late)} / ${pct(them.late)}`],
    ["Packets lost, to you / to them", (me, them) => `${pct(1 - me.got / them.sent)} / ${pct(1 - them.got / me.sent)}`],
    ["Longest silence, to you / to them (ms)", (me, them) => ms(me.silence, them.silence)],
  ]
  const cell = (way: Way, of: (me: Report, them: Report) => string) => {
    const a = mine.paths[way], b = theirs.paths[way]
    return a && b ? of(a, b) : "–"
  }
  const table = [
    ["", "Cloudflare SFU", "WebSocket"],
    ...rows.map(([name, of]) => [name, cell("sfu", of), cell("ws", of)]),
    ["Verdict", verdict(mine.paths.sfu, theirs.paths.sfu), verdict(mine.paths.ws, theirs.paths.ws)],
  ]
  const facts = [
    `Run ${n}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    `You: ${mine.net || "unnamed network"}, via ${place.me}, ${mine.route}`,
    `Them: ${theirs.net || "unnamed network"}, via ${place.peer ?? "?"}, ${theirs.route}`,
    `Room: ${place.room}`,
  ]
  facts.push("* Estimated from the round trip, as if both directions were equally fast")
  if (mine.hidden || theirs.hidden) facts.push("A tab was in the background, so these figures are worse than the network. Measure again.")

  const box = document.createElement("article"), grid = document.createElement("table")
  for (const [i, line] of table.entries()) {
    const tr = grid.insertRow()
    for (const [j, text] of line.entries()) {
      const c = document.createElement(i && j ? "td" : "th")
      c.textContent = text
      tr.append(c)
    }
  }
  const note = document.createElement("p")
  note.textContent = facts.join(" · ")
  box.append(note, grid)
  results.prepend(box)
  log.push([...facts, ...table.slice(1).map(([name, a, b]) => `${name}: SFU ${a} | WebSocket ${b}`)].join("\n"))
  copy.hidden = false
  say("Done. Copy the results, or measure again.")
}

async function put(text: string, button: HTMLButtonElement) {
  const label = button.textContent
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = "Copied"
  } catch {
    // Some browsers refuse. Leave the text selected so it can be copied by hand.
    const area = $<HTMLTextAreaElement>("byhand")
    area.hidden = false
    area.value = text
    area.select()
    button.textContent = "Copy it from the box below"
  }
  setTimeout(() => { button.textContent = label }, 2000)
}

make.onclick = create
again.onclick = () => link?.say({ t: "run" })
copy.onclick = () => put(`BAD2027 network check\n\n${log.join("\n\n")}`, copy)
$("share").onclick = () => put(location.href, $("share") as HTMLButtonElement)
$("enter").onsubmit = ev => { ev.preventDefault(); location.hash = code.value.trim().toUpperCase() }
document.addEventListener("visibilitychange", () => { if (document.hidden && run && !run.mine) run.hidden = true })
try { net.value = localStorage.getItem("net") ?? "" } catch { /* storage is blocked */ }
net.onchange = () => { try { localStorage.setItem("net", net.value) } catch { /* storage is blocked */ } }
addEventListener("hashchange", () => location.reload())
join()
