import { DurableObject } from "cloudflare:workers"
import type { Env } from "./env.ts"
import { DIAL_MS, DRAIN_MS, LEAD_MS, MAX_PACKET, MAX_TEXT, RUN_MS, RUNS, SEND_HZ, type ToPlayer, type ToRoom } from "./protocol.ts"
import { Sfu } from "./sfu.ts"

const DIALS = 5 // attempts to connect per room, so a page that keeps reloading cannot open sessions for ever
const RUN_PACKETS = SEND_HZ * (RUN_MS / 1000) + 60
const STRAYS = 60 // packets one socket may send that no run asked for
const CLEANUP_MS = 60 * 60000 // how long after its end a room keeps trying to close channels
const TEXTS = 200 // JSON messages one socket may send

interface Channel { session: string; id: number }

interface Seat {
  ws: WebSocket
  colo: string
  greeted: boolean
  session: string
  answered: boolean // an answer is on its way
  accepted: boolean // and the SFU took it
  up: boolean
  open: boolean
  packets: number // left in this run
  strays: number // left on this socket
  texts: number // left on this socket
}

/** One room, two players. It introduces them to the SFU and relays packets itself for comparison. */
export class Room extends DurableObject<Env> {
  private seats: (Seat | null)[] = [null, null]
  private ends = 0
  private over = false // the alarm at the end has gone off
  private runs = 0
  private running = 0 // when the current run is over
  private dials = 0
  private attempt = 0 // goes up whenever the pair changes, so nothing from an older one counts
  private joining = false
  private channels: Channel[] = [] // not known to be closed
  private path: boolean | null = null // whether the SFU works, null until known
  private where?: Promise<string>
  private sfu = new Sfu(this.env)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ends = ctx.storage.kv.get<number>("ends") ?? 0
    this.runs = ctx.storage.kv.get<number>("runs") ?? 0
    this.channels = ctx.storage.kv.get<Channel[]>("channels") ?? []
    this.dials = ctx.storage.kv.get<number>("dials") ?? 0
  }

  async open(ends: number) {
    this.ends = ends
    this.over = false // a code can come up again while its old room is still in memory
    this.ctx.storage.kv.put("ends", ends)
    await this.ctx.storage.setAlarm(ends)
  }

  async alarm() {
    for (const seat of this.seats) if (seat) this.drop(seat, "This room has closed.")
    this.seats = [null, null]
    this.over = true
    this.attempt++
    await this.close(this.channels)
    if (this.channels.length && Date.now() < this.ends + CLEANUP_MS) return // saveChannels() has set another alarm
    await this.ctx.storage.deleteAll()
  }

  async fetch(req: Request) {
    if (Date.now() >= this.ends) return new Response("No such room", { status: 404 })
    const seat = this.seats.indexOf(null)
    if (seat < 0) return new Response("This room is full", { status: 409 })
    const [client, ws] = Object.values(new WebSocketPair())
    ws.binaryType = "arraybuffer"
    ws.accept()
    const me: Seat = {
      ws, colo: String(req.cf?.colo ?? "?"), greeted: false, session: "", answered: false, accepted: false, up: false, open: false,
      packets: 0, strays: STRAYS, texts: TEXTS,
    }
    this.seats[seat] = me
    ws.addEventListener("message", ev => this.hear(me, ev.data))
    ws.addEventListener("close", () => this.leave(me))
    ws.addEventListener("error", () => this.leave(me))
    this.ctx.waitUntil(this.greet(me, seat))
    return new Response(null, { status: 101, webSocket: client })
  }

  private async greet(me: Seat, seat: number) {
    this.where ??= whereAmI()
    this.send(me, { t: "hello", seat, colo: me.colo, room: await this.where, ends: this.ends })
    me.greeted = true
    const [a, b] = this.seats
    if (!a?.greeted || !b?.greeted) return // whoever is greeted last starts the connection, once
    this.send(a, { t: "peer", colo: b.colo })
    this.send(b, { t: "peer", colo: a.colo })
    await this.dial(a, b)
  }

  private async dial(a: Seat, b: Seat) {
    const e = ++this.attempt
    this.path = null
    this.joining = false
    if (this.dials >= DIALS) return this.settle(e, false, "Too many reconnects. Make a new room.")
    this.ctx.storage.kv.put("dials", ++this.dials)
    setTimeout(() => this.settle(e, false, "It took too long to connect."), DIAL_MS)
    await Promise.all([a, b].map(async seat => {
      Object.assign(seat, { session: "", answered: false, accepted: false, up: false, open: false })
      const { session, sdp } = await this.sfu.dial()
      if (e !== this.attempt) return
      seat.session = session
      this.send(seat, { t: "offer", e, sdp })
    })).catch(err => this.settle(e, false, String(err.message)))
  }

  /** Decides once per attempt whether the SFU works, then measures either way. */
  private settle(e: number, sfu: boolean, why: string) {
    if (e !== this.attempt || this.path !== null) return
    this.path = sfu
    if (!sfu) console.warn("no SFU path:", why)
    this.all({ t: "path", sfu, why, left: RUNS - this.runs })
    if (this.runs === 0) this.run()
  }

  private run() {
    const now = Date.now()
    if (this.path === null || now < this.running || this.runs >= RUNS || this.seats.includes(null)) return
    this.running = now + LEAD_MS + RUN_MS + DRAIN_MS
    this.ctx.storage.kv.put("runs", ++this.runs)
    for (const seat of this.seats) seat!.packets = RUN_PACKETS
    this.all({ t: "run", n: this.runs, left: RUNS - this.runs })
  }

  private hear(me: Seat, data: unknown) {
    const other = this.seats.find(s => s !== me)
    if (typeof data !== "string") {
      if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_PACKET) return this.expel(me, "That packet is too big.")
      // Each packet counts against the account even when it goes nowhere.
      const asked = me.packets > 0 && Date.now() < this.running
      if (asked) me.packets--
      else if (--me.strays < 0) return this.expel(me, "Too many packets.")
      if (asked && other) post(other.ws, data)
      return
    }
    if (data.length > MAX_TEXT || --me.texts < 0) return this.expel(me, "Too many messages.")
    let msg: ToRoom
    try { msg = JSON.parse(data) } catch { return this.expel(me, "That message makes no sense.") }
    if (msg?.t === "run") this.run()
    else if (msg?.t === "report") {
      if (other && msg.n === this.runs) this.send(other, { t: "report", n: msg.n, data: msg.data })
    }
    else this.ctx.waitUntil(this.negotiate(me, msg).catch(err => this.settle(msg.e, false, String(err.message))))
  }

  private async negotiate(me: Seat, msg: Exclude<ToRoom, { t: "run" | "report" }>) {
    const e = msg?.e
    if (e !== this.attempt || this.path !== null || !me.session) return
    if (msg.t === "fail") this.settle(e, false, String(msg.why).slice(0, 200))
    else if (msg.t === "answer" && !me.answered) {
      me.answered = true
      await this.sfu.answer(me.session, String(msg.sdp))
      if (e !== this.attempt) return // the seat has moved on to a new session
      me.accepted = true
      await this.join(e)
    } else if (msg.t === "up") {
      me.up = true
      await this.join(e)
    } else if (msg.t === "open") {
      me.open = true
      if (this.seats.every(s => s?.open)) this.settle(e, true, "")
    }
  }

  /** Opens the channel once both browsers are connected and the SFU has taken both answers. */
  private async join(e: number) {
    const [a, b] = this.seats
    if (e !== this.attempt || this.joining || !a?.up || !b?.up || !a.accepted || !b.accepted) return
    this.joining = true
    const open = async (session: string, asking: Promise<number>) => {
      const channel = { session, id: await asking }
      this.channels.push(channel)
      this.saveChannels()
      if (e === this.attempt) return channel.id
      await this.close([channel]) // someone left meanwhile, and others may be connected by now
      return null
    }
    const from = await open(a.session, this.sfu.publish(a.session))
    if (from === null) return
    const to = await open(b.session, this.sfu.subscribe(b.session, a.session))
    if (to === null) return
    this.send(a, { t: "channel", e, id: from })
    this.send(b, { t: "channel", e, id: to })
  }

  /** Closes these channels, not ones added meanwhile, and forgets only those that did close. */
  private async close(channels: Channel[]) {
    let list = [...channels]
    for (const wait of [0, 1000, 4000]) {
      if (wait) await scheduler.wait(wait)
      const closed = await Promise.all(list.map(c => this.sfu.close(c.session, c.id)))
      this.channels = this.channels.filter(c => !closed[list.indexOf(c)])
      this.saveChannels()
      list = list.filter((_, i) => !closed[i])
      if (!list.length) return
    }
    console.warn("channels left open:", list.length)
  }

  /** While a channel is stored an alarm is set, so a restart at any moment still ends with it closed. */
  private saveChannels() {
    if (!this.channels.length) { this.ctx.storage.kv.delete("channels"); return }
    this.ctx.storage.kv.put("channels", this.channels)
    // Until the room has closed that is the alarm which closes it, and a new one would replace it.
    // The SFU may even answer a request later, when everything stored was already cleared.
    if (!this.over) return
    this.ctx.storage.kv.put("ends", this.ends)
    void this.ctx.storage.setAlarm(Date.now() + 60000)
  }

  private leave(me: Seat) {
    const i = this.seats.indexOf(me)
    if (i < 0) return
    this.seats[i] = null
    this.attempt++
    this.ctx.waitUntil(this.close(this.channels))
    this.path = null
    this.running = 0
    this.all({ t: "peer", colo: null })
  }

  private expel(me: Seat, why: string) {
    this.drop(me, why)
    this.leave(me)
  }

  private drop(me: Seat, why: string) {
    this.send(me, { t: "over", why })
    try { me.ws.close(1000, "over") } catch { /* already closed */ }
  }

  private all(msg: ToPlayer) {
    for (const seat of this.seats) if (seat) this.send(seat, msg)
  }

  private send(seat: Seat, msg: ToPlayer) { post(seat.ws, JSON.stringify(msg)) }
}

function post(ws: WebSocket, data: string | ArrayBuffer) {
  try { ws.send(data) } catch { /* it is closing, and the close event follows */ }
}

/** The data center this object runs in: a location hint is a wish, so show where it landed. */
async function whereAmI() {
  try {
    const res = await fetch("https://www.cloudflare.com/cdn-cgi/trace", { signal: AbortSignal.timeout(2000) })
    return /^colo=(\w+)$/m.exec(await res.text())?.[1] ?? "?"
  } catch { return "?" }
}
