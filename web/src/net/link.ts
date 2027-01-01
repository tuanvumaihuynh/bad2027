// The browser's ways to a friend: a room on the server, and a data channel through Cloudflare's
// SFU once that is set up. Which of the two is quicker changes by the hour and by the provider, so
// packets take both and whichever comes first counts. If one way fails the other goes on.
import { AWAY_MS, CHANNEL, CODE, DELIVERY, type ToPlayer, type ToRoom } from "./protocol"
import { t, told } from "../words"

const SERVER = import.meta.env.VITE_ROOMS ?? "https://bad2027-online.vumht.workers.dev"
const MATCH = 1, PING = 2, PONG = 3, AWAY = 4, MARK = 5, GOT = 6   // the first byte of a packet
// Packets that may be on their way through the room, which takes 400 at once: those of a match, with
// rare marks of our own, and with returned marks. Returned ones need room that nothing else can
// fill, or two full pages would each wait for the other.
const OPEN = 100, MARKS = 200, RETURNS = 300
const PROBE = 5000          // ms between marks while the packets of a match are held back
const REST = 500            // ms between packets to someone who is away

export interface Ears {
  room(msg: ToPlayer): void
  packet(data: ArrayBuffer, now: number): void
  away(away: boolean): void       // the friend's page went out of sight, or is back
  closed(why: string): void
}

/** Makes a room and returns its code, or throws with something to tell the player. */
export async function makeRoom(): Promise<string> {
  let reply: { code?: string, why?: string }
  try { reply = await (await fetch(`${SERVER}/rooms`, { method: "POST" })).json() } catch { throw new Error(t("The server does not answer. Check your connection and try again.")) }
  if (!reply.code || !CODE.test(reply.code)) throw new Error(reply.why ? told(reply.why) : t("The server could not make a room."))
  return reply.code
}
/** How many matches have been played anywhere, after adding the one that is over now if `played`. 0 when the server does not tell. */
export async function matches(played = false): Promise<number> {
  // It may be sent while the page closes. Without a body or headers it needs no second request to ask for leave.
  try { const n = (await (await fetch(`${SERVER}/matches`, { method: played ? "POST" : "GET", keepalive: played })).json()).matches; return Number.isSafeInteger(n) ? n : 0 } catch { return 0 }
}

export class Link {
  rtt = 0                   // ms to the friend and back, 0 until known
  own = 0                   // the part of it from here to Cloudflare, 0 until known
  playing = false           // packets of a match are due
  resting = false           // the friend is away, so few packets will do
  private sent = 0
  private ws!: WebSocket
  private pc?: RTCPeerConnection
  private channel?: RTCDataChannel
  private count = 0
  private put = 0           // packets given to the room, and how many of them are known to be through
  private through = 0
  private marked = 0        // when the last mark went out
  private owed: ArrayBuffer | null = null   // the friend's newest mark, not returned yet for want of room
  private here = false      // the friend's socket is open
  private pings: number[] = []   // when each was sent
  private ponged = -1       // the last one answered: answers come both ways, and late
  private lost = 0          // when the WebSocket broke, 0 while it works
  private known = false     // the room has let us in
  private done = false
  private timer: ReturnType<typeof setInterval>

  constructor(readonly code: string, private build: string, private on: Ears) {
    this.dial()
    this.timer = setInterval(() => this.ping(), 500)
    addEventListener("pagehide", this.hide)
  }
  // Left to itself a closed page may take minutes to be missed, and the friend would wait for it.
  private hide = () => this.ws.close()

  // Kept for the life of the tab, so that a reload leads back to the same seat.
  private get key() { return sessionStorage.getItem(this.code) ?? "" }
  private set key(key: string) { sessionStorage.setItem(this.code, key) }

  get direct() { return this.channel?.readyState === "open" }

  private dial() {
    const ws = this.ws = new WebSocket(`${SERVER.replace("http", "ws")}/rooms/${this.code}?build=${this.build}&key=${this.key}`)
    let known = false
    ws.binaryType = "arraybuffer"
    ws.onmessage = ev => {
      if (this.ws !== ws || this.done) return
      if (typeof ev.data !== "string") return this.hear(ev.data)
      const msg = JSON.parse(ev.data) as ToPlayer
      if (msg.t === "hello") { known = this.known = true; this.lost = 0; this.key = msg.key; this.through = this.put }
      // What was sent while they were gone is not on its way, and nobody returns its marks.
      if (msg.t === "peer") { if (msg.peer?.here && !this.here) this.through = this.put; this.here = !!msg.peer?.here }
      if (msg.t === "offer") this.answer(msg.e, msg.sdp).catch(() => this.say({ t: "fail", e: msg.e }))
      else if (msg.t === "channel") this.join(msg.e, msg.id)
      else if (msg.t === "over") this.end(told(msg.why))
      else this.on.room(msg)
    }
    ws.onclose = ev => {
      if (this.ws !== ws || this.done) return
      if (ev.reason === "moved") return this.end(t("This room was opened in another tab."))
      const now = performance.now()
      this.lost ||= now
      // Outside a match nothing is lost by starting over, but a short break should not need it.
      if (!known && !this.known) return this.end(t("The room does not answer. The code may be wrong, or the room closed."))
      if (now - this.lost > AWAY_MS) return this.end(t("Your connection to the room was lost."))
      setTimeout(() => { if (!this.done) this.dial() }, 700)
    }
  }

  say(msg: ToRoom) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)) }

  /** Tells the friend that this page is out of sight or back, and may ask the same of theirs. Over the WebSocket, because it must arrive. */
  sayAway(away: boolean, ask = false) { if (this.ws.readyState === WebSocket.OPEN) { this.ws.send(new Uint8Array([AWAY, Number(away) | Number(ask) << 1])); this.put++ } }

  send(data: ArrayBuffer) {
    const now = performance.now()
    if (this.resting && now - this.sent < REST) return
    this.sent = now
    if (this.direct) this.channel!.send(data)
    // The server counts these, so only every other one goes this way. Each repeats what is missing.
    if (this.count++ % 2 === 0) this.post(data)
  }
  // A stalled WebSocket keeps all it is given and delivers it at once, which the server would take for a
  // flood. So a mark goes along now and then, the friend returns it by either way, and too many
  // packets since the last one returned hold back all but a rare mark.
  private post(data: ArrayBuffer, most = OPEN) {
    if (this.ws.readyState !== WebSocket.OPEN) return
    const now = performance.now(), out = this.put - this.through, full = out >= most
    if (!full) { this.ws.send(data); this.put++ }
    if (full ? out >= MARKS || now - this.marked < PROBE : this.put % 16) return
    const p = new DataView(new ArrayBuffer(5))
    p.setUint8(0, MARK); p.setUint32(1, ++this.put)
    this.ws.send(p.buffer); this.marked = now
  }

  private giveBack() { if (this.owed && this.put - this.through < RETURNS) { this.post(this.owed, RETURNS); this.owed = null } }

  close() { this.done = true; clearInterval(this.timer); removeEventListener("pagehide", this.hide); this.hangUp(); this.ws.close() }
  private end(why: string) { this.close(); this.on.closed(why) }
  private hangUp() { this.pc?.close(); this.pc = this.channel = undefined }

  private ping() {
    if (this.playing) return
    const p = new DataView(new ArrayBuffer(3))
    p.setUint8(0, PING); p.setUint16(1, this.pings.push(performance.now()) - 1)
    this.count = 0; this.send(p.buffer)
    void this.pc?.getStats().then(all => all.forEach(s => { if (s.type === "candidate-pair" && s.nominated && s.currentRoundTripTime) this.own = s.currentRoundTripTime * 1000 }))
  }
  private hear(data: ArrayBuffer) {
    const now = performance.now(), p = new DataView(data), kind = p.byteLength ? p.getUint8(0) : 0
    if (kind === MATCH) this.on.packet(data, now)
    else if (kind === AWAY && p.byteLength === 2) {
      if (p.getUint8(1) & 2) this.sayAway(document.hidden)
      this.on.away((p.getUint8(1) & 1) === 1)
    }
    else if (kind === MARK && p.byteLength === 5) { p.setUint8(0, GOT); if (this.direct) this.channel!.send(data); this.owed = data; this.giveBack() }
    else if (kind === GOT && p.byteLength === 5) { this.through = Math.max(this.through, Math.min(this.put, p.getUint32(1))); this.giveBack() }
    else if (kind === PING && p.byteLength === 3) { p.setUint8(0, PONG); this.count = 0; this.send(data) }
    else if (kind === PONG && p.byteLength === 3 && p.getUint16(1) > this.ponged && p.getUint16(1) < this.pings.length) {
      const rtt = now - this.pings[this.ponged = p.getUint16(1)]
      if (rtt < 5000) this.rtt = this.rtt ? this.rtt + (rtt - this.rtt) * 0.3 : Math.max(1, rtt)
    }
  }

  // ---- The data channel ----
  private async answer(e: number, sdp: string) {
    this.hangUp()
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] })
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return
      if (pc.connectionState === "connected") this.say({ t: "up", e })
      if (pc.connectionState === "failed") { this.hangUp(); this.say({ t: "fail", e }) }
    }
    await pc.setRemoteDescription({ type: "offer", sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    // The SFU takes the answer once, so wait for the addresses, but not for a dead STUN server.
    if (pc.iceGatheringState !== "complete") await new Promise<void>(done => {
      setTimeout(done, 2000)
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") done() }
    })
    if (pc === this.pc) this.say({ t: "answer", e, sdp: pc.localDescription!.sdp })
  }
  private join(e: number, id: number) {
    const channel = this.channel = this.pc?.createDataChannel(CHANNEL, { negotiated: true, id, ...DELIVERY })
    if (!channel) return
    channel.binaryType = "arraybuffer"
    channel.onmessage = ev => { if (channel === this.channel) this.hear(ev.data) }
    channel.onopen = () => { this.rtt = 0; this.say({ t: "open", e }) }
  }
}
