import { DurableObject } from "cloudflare:workers"
import type { Env } from "./env.ts"
import { DIAL_MS, DRAIN_MS, LEAD_MS, MAX_PACKET, MAX_TEXT, RUN_MS, RUNS, SEND_HZ, type ToPlayer, type ToRoom } from "./protocol.ts"
import { Sfu } from "./sfu.ts"

const DIALS = 5 // attempts to connect per room, so a page that keeps reloading cannot open sessions for ever
const RUN_PACKETS = SEND_HZ * (RUN_MS / 1000) + 60
const TEXTS = 200 // JSON messages one socket may send

interface Seat {
  ws: WebSocket
  colo: string
  greeted: boolean
  session: string
  answered: boolean
  up: boolean
  open: boolean
  packets: number // left in this run
  texts: number // left on this socket
}

/** One room, two players. It introduces them to the SFU and relays packets itself for comparison. */
export class Room extends DurableObject<Env> {
  private seats: (Seat | null)[] = [null, null]
  private ends = 0
  private runs = 0
  private running = 0 // when the current run is over
  private attempt = 0
  private path: boolean | null = null // whether the SFU works, null until known
  private where?: Promise<string>
  private sfu = new Sfu(this.env)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ends = ctx.storage.kv.get<number>("ends") ?? 0
    this.runs = ctx.storage.kv.get<number>("runs") ?? 0
    this.attempt = ctx.storage.kv.get<number>("attempt") ?? 0
  }

  async open(ends: number) {
    this.ends = ends
    this.ctx.storage.kv.put("ends", ends)
    await this.ctx.storage.setAlarm(ends)
  }

  async alarm() {
    for (const seat of this.seats) if (seat) this.drop(seat, "This room has closed.")
    this.seats = [null, null]
    this.ends = 0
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
      ws, colo: String(req.cf?.colo ?? "?"), greeted: false, session: "", answered: false, up: false, open: false, packets: 0, texts: TEXTS,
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
    if (this.attempt >= DIALS) return this.settle(this.attempt, false, "Too many reconnects. Make a new room.")
    const e = ++this.attempt
    this.ctx.storage.kv.put("attempt", e)
    this.path = null
    setTimeout(() => this.settle(e, false, "It took too long to connect."), DIAL_MS)
    await Promise.all([a, b].map(async seat => {
      Object.assign(seat, { session: "", answered: false, up: false, open: false })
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
    this.all({ t: "path", sfu, why })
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
      if (other && me.packets > 0 && Date.now() < this.running) {
        me.packets--
        post(other.ws, data)
      }
      return
    }
    if (data.length > MAX_TEXT || --me.texts < 0) return this.expel(me, "Too many messages.")
    let msg: ToRoom
    try { msg = JSON.parse(data) } catch { return this.expel(me, "That message makes no sense.") }
    if (msg?.t === "run") this.run()
    else if (msg?.t === "report") { if (other) this.send(other, { t: "report", data: msg.data }) }
    else this.ctx.waitUntil(this.negotiate(me, msg).catch(err => this.settle(msg.e, false, String(err.message))))
  }

  private async negotiate(me: Seat, msg: Exclude<ToRoom, { t: "run" | "report" }>) {
    const e = msg?.e
    if (e !== this.attempt || this.path !== null || !me.session) return
    if (msg.t === "fail") this.settle(e, false, String(msg.why).slice(0, 200))
    else if (msg.t === "answer" && !me.answered) {
      me.answered = true
      await this.sfu.answer(me.session, String(msg.sdp))
    } else if (msg.t === "up" && !me.up) {
      me.up = true
      const [a, b] = this.seats
      if (!a?.up || !b?.up) return
      const [from, to] = await this.sfu.join(a.session, b.session)
      if (e !== this.attempt) return
      this.send(a, { t: "channel", e, id: from })
      this.send(b, { t: "channel", e, id: to })
    } else if (msg.t === "open") {
      me.open = true
      if (this.seats.every(s => s?.open)) this.settle(e, true, "")
    }
  }

  private leave(me: Seat) {
    const i = this.seats.indexOf(me)
    if (i < 0) return
    this.seats[i] = null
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
