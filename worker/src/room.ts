import { DurableObject } from "cloudflare:workers"
import {
  AWAY_MS, MAX_PACKET, MAX_TEXT, POINTS, cleanName, type Peer, type Pick, type ToPlayer, type ToRoom,
} from "../../web/src/net/protocol.ts"
import type { Env } from "./env.ts"
import { Sfu } from "./sfu.ts"

const DIALS = 12 // attempts to connect per room, so pages that keep reloading cannot open sessions for ever
const DIAL_MS = 15000
const RATE = 80 // packets a second one player may send on average
const BURST = 400
const TEXTS = 2000 // JSON messages one socket may send
const EMPTY_MS = 5 * 60000 // an empty room waits this long for someone to come back
const IDLE_MS = 15 * 60000 // and one where nobody does anything this long
const CLEANUP_MS = 60 * 60000 // how long after its end a room keeps trying to close channels

interface Channel { session: string; id: number }

interface Seat {
  key: string // lets the same player back in
  build: string
  ws: WebSocket | null // null while they are away from a match
  left: number // when that began, in ms
  pick: Pick | null
  ready: boolean
  session: string
  answered: boolean // an answer is on its way
  accepted: boolean // and the SFU took it
  up: boolean
  packets: number // that may be sent at `at`
  at: number
  texts: number // left on this socket
}

/** One room, two players: who they are, when they start, and how their browsers reach each other. */
export class Room extends DurableObject<Env> {
  private seats: (Seat | null)[] = [null, null]
  private code = ""
  private ends = 0
  private over = false // the room has closed
  private points = POINTS[0]
  private playing = false
  private round = 0
  private dials = 0
  private attempt = 0 // goes up whenever the connection is made anew, so nothing from an older one counts
  private joining = false
  private settled = true // the current attempt has worked or failed
  private channels: Channel[] = [] // not known to be closed
  private touched = Date.now()
  private sfu = new Sfu(this.env)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const { kv } = ctx.storage
    this.ends = kv.get<number>("ends") ?? 0
    this.code = kv.get<string>("code") ?? ""
    this.channels = kv.get<Channel[]>("channels") ?? []
    this.dials = kv.get<number>("dials") ?? 0
  }

  async open(code: string, ends: number) {
    this.code = code
    this.ends = ends
    this.over = false // a code can come up again while its old room is still in memory
    this.ctx.storage.kv.put("code", code)
    this.ctx.storage.kv.put("ends", ends)
    await this.ctx.storage.setAlarm(Math.min(ends, Date.now() + EMPTY_MS))
  }

  /** Goes off at the end of the room, and before that whenever it may have been left alone. */
  async alarm() {
    const now = Date.now(), someone = this.seats.some(s => s?.ws)
    if (!this.over && now < this.ends && someone && (this.playing || now < this.touched + IDLE_MS)) {
      await this.ctx.storage.setAlarm(Math.min(this.ends, now + EMPTY_MS))
      return
    }
    if (!this.over) {
      this.over = true
      this.attempt++
      this.ends = Math.min(this.ends, now)
      for (const seat of this.seats) if (seat) this.drop(seat, now < this.touched + IDLE_MS ? "This room has reached its time limit." : "The room closed because nothing happened for a while.")
      this.seats = [null, null]
      await this.env.LOBBY.getByName("lobby").free(this.code)
    }
    await this.close(this.channels)
    if (this.channels.length && now < this.ends + CLEANUP_MS) return // saveChannels() has set another alarm
    await this.ctx.storage.deleteAll()
  }

  async fetch(req: Request) {
    const { searchParams } = new URL(req.url), key = searchParams.get("key"), build = searchParams.get("build") ?? ""
    const [client, ws] = Object.values(new WebSocketPair())
    ws.binaryType = "arraybuffer"
    ws.accept()
    // A browser cannot read why a WebSocket was refused, so it is let in and told.
    const refuse = (why: string) => {
      post(ws, JSON.stringify({ t: "over", why } satisfies ToPlayer))
      ws.close(1000, "refused")
      return new Response(null, { status: 101, webSocket: client })
    }
    if (this.over || Date.now() >= this.ends) return refuse("This room is no longer open. Ask for a new link.")
    let seat = key ? this.seats.findIndex(s => s?.key === key) : -1
    const back = seat >= 0
    if (!back) seat = this.seats.indexOf(null)
    if (seat < 0) return refuse("Two players are already in this room.")
    const other = this.seats[1 - seat]
    if (other && other.build !== build) return refuse("You two have different versions of the game. Reload the page on both computers.")

    const old = this.seats[seat]
    const me: Seat = old ?? {
      key: crypto.randomUUID(), build, ws: null, left: 0, pick: null, ready: false,
      session: "", answered: false, accepted: false, up: false, packets: BURST, at: Date.now(), texts: 0,
    }
    const was = me.ws
    me.ws = ws
    me.texts = TEXTS
    this.seats[seat] = me
    this.touched = Date.now()
    if (was) try { was.close(1000, "moved") } catch { /* already closed */ }
    ws.addEventListener("message", ev => { if (me.ws === ws) this.hear(me, ev.data) })
    for (const type of ["close", "error"] as const) ws.addEventListener(type, () => { if (me.ws === ws) this.leave(me) })
    this.send(me, { t: "hello", seat, key: me.key, playing: this.playing })
    this.tell()
    this.ctx.waitUntil(this.dial())
    return new Response(null, { status: 101, webSocket: client })
  }

  // ---- The way between the two browsers ----

  /** Connects both to the SFU, whenever two are here. Until that works the room passes packets on. */
  private async dial() {
    const [a, b] = this.seats, e = ++this.attempt
    this.ctx.waitUntil(this.close(this.channels))
    this.joining = false
    this.settled = true
    if (!a?.ws || !b?.ws || this.dials >= DIALS) return this.begin()
    this.settled = false
    this.ctx.storage.kv.put("dials", ++this.dials)
    setTimeout(() => this.settle(e), DIAL_MS)
    await Promise.all([a, b].map(async seat => {
      Object.assign(seat, { session: "", answered: false, accepted: false, up: false })
      const { session, sdp } = await this.sfu.dial()
      if (e !== this.attempt) return
      seat.session = session
      this.send(seat, { t: "offer", e, sdp })
    })).catch(err => this.settle(e, err))
  }

  /** The attempt is over, well or badly: a match may start. */
  private settle(e: number, err?: Error) {
    if (e !== this.attempt || this.settled) return
    if (err) console.warn("no SFU path:", err.message)
    this.settled = true
    this.begin()
  }

  private async negotiate(me: Seat, msg: Extract<ToRoom, { e: number }>) {
    const { e } = msg
    if (e !== this.attempt || !me.session) return
    // A channel that breaks later asks for a new one with the same word.
    if (msg.t === "fail") { if (this.settled) await this.dial(); else this.settle(e, new Error("a browser found no route")) }
    else if (msg.t === "answer" && !me.answered) {
      me.answered = true
      await this.sfu.answer(me.session, String(msg.sdp))
      if (e !== this.attempt) return // the seat has moved on to a new session
      me.accepted = true
      await this.join(e)
    } else if (msg.t === "up") {
      me.up = true
      await this.join(e)
    } else if (msg.t === "open") this.settle(e)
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
    if (!list.length) return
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

  // ---- The players ----

  private hear(me: Seat, data: unknown) {
    const now = Date.now(), other = this.seats.find(s => s !== me)
    if (typeof data !== "string") {
      me.packets = Math.min(BURST, me.packets + (now - me.at) * RATE / 1000)
      me.at = now
      if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_PACKET || --me.packets < 0) return this.expel(me, "Your browser sent more than a match needs.")
      if (other?.ws) post(other.ws, data)
      return
    }
    this.touched = now
    if (data.length > MAX_TEXT || --me.texts < 0) return this.expel(me, "Your browser sent more than a match needs.")
    let msg: ToRoom
    try { msg = JSON.parse(data) } catch { return this.expel(me, "Your browser sent something this room does not know.") }
    if (msg?.t === "pick") this.choose(me, msg)
    else if (msg?.t === "done") this.stop(me)
    else if (typeof msg?.e === "number") this.ctx.waitUntil(this.negotiate(me, msg).catch(err => this.settle(msg.e, err)))
  }

  private choose(me: Seat, msg: Extract<ToRoom, { t: "pick" }>) {
    if (this.playing) return
    const name = (v: unknown) => /^\w{1,20}$/.test(String(v)) ? String(v) : ""
    me.pick = { player: name(msg.pick?.player), racket: name(msg.pick?.racket), name: cleanName(msg.pick?.name) }
    // The guest is ready for the points they saw. Those may have changed while this was on its way.
    me.ready = msg.ready === true && (me === this.seats[0] || msg.points === this.points)
    if (me === this.seats[0] && POINTS.includes(msg.points) && msg.points !== this.points) {
      this.points = msg.points
      const other = this.seats[1]
      if (other) other.ready = false // they agreed to something else
    }
    this.tell()
    this.begin()
  }

  /** Starts a match when both are ready and it is settled how their packets travel. */
  private begin() {
    const [a, b] = this.seats
    if (this.playing || !this.settled || !a?.ws || !b?.ws || !a.ready || !b.ready || !a.pick || !b.pick) return
    this.playing = true
    a.ready = b.ready = false
    this.round = this.round % 255 + 1
    const [seed] = crypto.getRandomValues(new Uint32Array(1))
    this.all({ t: "start", round: this.round, seed: 1 + seed % 2e9, points: this.points, picks: [a.pick, b.pick] })
  }

  private stop(by: Seat | null) {
    if (!this.playing) return
    this.playing = false
    for (const seat of this.seats) if (seat && seat !== by) this.send(seat, { t: "stop" })
    if (this.seats.some(s => s && !s.ws)) this.cut()
    this.seats = this.seats.map(s => s?.ws ? s : null)
    this.tell()
  }

  /** Someone's socket has closed. In a match their seat is kept for a while. */
  private leave(me: Seat) {
    me.ws = null
    const gone = Date.now()
    this.touched = me.left = gone
    if (this.playing && this.seats.some(s => s?.ws)) {
      this.tell()
      setTimeout(() => { if (!me.ws && this.seats.includes(me) && me.left === gone) this.stop(me) }, AWAY_MS + 500)
      return
    }
    this.playing = false
    this.seats = this.seats.map(s => s === me || !s?.ws ? null : s)
    this.cut()
    this.tell()
    if (!this.seats.some(Boolean) && !this.over) void this.ctx.storage.setAlarm(Math.min(this.ends, gone + EMPTY_MS))
  }

  /** One of the two is gone for good, so the way between them is of no more use. */
  private cut() {
    this.attempt++
    this.settled = true
    this.ctx.waitUntil(this.close(this.channels))
  }

  private expel(me: Seat, why: string) {
    this.drop(me, why)
    if (this.playing) this.stop(me)
    this.leave(me)
  }

  private drop(me: Seat, why: string) {
    this.send(me, { t: "over", why })
    try { me.ws?.close(1000, "over") } catch { /* already closed */ }
  }

  /** Tells both who sits opposite. */
  private tell() {
    this.seats.forEach((seat, i) => {
      const o = this.seats[1 - i], peer: Peer | null = o && { pick: o.pick, ready: o.ready, here: !!o.ws }
      if (seat) this.send(seat, { t: "peer", peer, points: this.points })
    })
  }

  private all(msg: ToPlayer) {
    for (const seat of this.seats) if (seat) this.send(seat, msg)
  }

  private send(seat: Seat, msg: ToPlayer) { if (seat.ws) post(seat.ws, JSON.stringify(msg)) }
}

function post(ws: WebSocket, data: string | ArrayBuffer) {
  try { ws.send(data) } catch { /* it is closing, and the close event follows */ }
}
