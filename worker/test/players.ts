// What the room tests share: a Worker of their own, a stand-in for the SFU, and players.
import assert from "node:assert/strict"
import { after } from "node:test"
import { Miniflare, Response, type Request, type WebSocket } from "miniflare"
import { options } from "../local.ts"
import type { ToPlayer } from "../../web/src/net/protocol.ts"

export const HOME = "https://game.test"
export const calls: { path: string; body: any; auth: string | null }[] = []
let made = 0 // numbers sessions and channels
/** How the stand-in for the SFU behaves. */
export const sfu = {
  broken: false,
  hold: undefined as { path: string; until: Promise<void> } | undefined, // holds back the reply to such calls
  refuse: [] as Response[], // what the next closes get instead of success
}

/** Stands in for Cloudflare's SFU and records what the room asks of it. */
async function outside(req: Request) {
  const { pathname } = new URL(req.url)
  const path = pathname.replace("/v1/apps/app/sessions/", ""), text = await req.text()
  calls.push({ path, body: text ? JSON.parse(text) : null, auth: req.headers.get("Authorization") })
  if (sfu.hold && path.endsWith(sfu.hold.path)) await sfu.hold.until
  if (path.endsWith("/close")) return sfu.refuse.shift() ?? Response.json({ dataChannels: JSON.parse(text).dataChannels })
  if (sfu.broken) return Response.json({ errorCode: "down" }, { status: 500 })
  if (path === "new") return Response.json({ sessionId: `s${++made}` })
  if (path.endsWith("/establish")) return Response.json({ sessionDescription: { type: "offer", sdp: "offer" } })
  if (path.endsWith("/datachannels/new")) return Response.json({ dataChannels: [{ id: ++made }] })
  return Response.json({})
}

export const start = (vars = {}) => new Miniflare(options(vars, { outboundService: outside } as object))
export const mf = start({ ROOMS_OPEN: "99", ROOMS_PER_DAY: "99" })
after(() => mf.dispose())

let ip = 0 // a new address each time, unless a test wants to hit the limit
export const make = (on = mf, from = `10.0.0.${++ip}`) =>
  on.dispatchFetch(`${HOME}/rooms`, { method: "POST", headers: { Origin: HOME, "CF-Connecting-IP": from } })
export const code = async (on = mf) => (await (await make(on)).json() as { code: string }).code

export class Player {
  heard: ToPlayer[] = []
  packets: ArrayBuffer[] = []
  ws: WebSocket
  private wake = () => {}
  constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener("message", ev => {
      if (typeof ev.data === "string") this.heard.push(JSON.parse(ev.data))
      else this.packets.push(ev.data as ArrayBuffer)
      this.wake()
    })
    ws.accept()
  }
  say(msg: object) { this.ws.send(JSON.stringify(msg)) }
  /** Takes the next message of this kind, skipping none that matter: order is kept per kind. */
  async next<T extends ToPlayer["t"]>(t: T): Promise<Extract<ToPlayer, { t: T }>> {
    const stop = AbortSignal.timeout(5000)
    for (;;) {
      const i = this.heard.findIndex(m => m.t === t)
      if (i >= 0) return this.heard.splice(i, 1)[0] as Extract<ToPlayer, { t: T }>
      stop.throwIfAborted()
      await new Promise<void>(done => { this.wake = done; setTimeout(done, 100) })
    }
  }
}
export const knock = (room: string, { key = "", build = "a" } = {}, headers = {}, on = mf) =>
  on.dispatchFetch(`${HOME}/rooms/${room}?build=${build}&key=${key}`, { headers: { Origin: HOME, Upgrade: "websocket", "CF-Connecting-IP": `10.0.1.${++ip}`, ...headers } })
export async function join(room: string, as = {}, on = mf) {
  const res = await knock(room, as, {}, on)
  assert.equal(res.status, 101)
  return new Player(res.webSocket!)
}
export const ME = { player: "one", racket: "red" }, YOU = { player: "two", racket: "blue" }
export const pick = (p: Player, who: object, ready = true, points = 11) => p.say({ t: "pick", pick: who, ready, points })
export const pause = (ms: number) => new Promise(done => setTimeout(done, ms))
/** Waits until the player across is as `is` says. */
export async function peer(p: Player, is: (msg: Extract<ToPlayer, { t: "peer" }>) => unknown) {
  for (;;) { const msg = await p.next("peer"); if (is(msg)) return msg }
}
/** Two in a match that goes over the WebSocket. */
export async function match(on = mf) {
  const room = await code(on), a = await join(room, {}, on), b = await join(room, {}, on)
  a.say({ t: "fail", e: (await a.next("offer")).e })
  pick(a, ME); pick(b, YOU)
  return { room, a, b, start: await a.next("start"), other: await b.next("start"), keys: [(await a.next("hello")).key, (await b.next("hello")).key] }
}

/** Takes both players through the SFU handshake, up to the open channel. */
export async function connect(a: Player, b: Player) {
  for (const p of [a, b]) {
    const { e } = await p.next("offer")
    p.say({ t: "answer", e, sdp: "answer" })
    p.say({ t: "up", e })
  }
  const ids = []
  for (const p of [a, b]) {
    const { e, id } = await p.next("channel")
    ids.push(id)
    p.say({ t: "open", e })
  }
  return ids
}

