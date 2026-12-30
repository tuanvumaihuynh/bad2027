import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare, Response, type Request, type WebSocket } from "miniflare"
import { options } from "../local.ts"
import type { ToPlayer } from "../src/protocol.ts"

const HOME = "http://bad.test"
const calls: { path: string; body: any; auth: string | null }[] = []
let broken = false
let made = 0 // numbers sessions and channels
let hold: { path: string; until: Promise<void> } | undefined // holds back the SFU's reply to such calls
let refuse: Response[] = [] // what the next closes get instead of success

/** Stands in for Cloudflare's SFU and records what the room asks of it. */
async function outside(req: Request) {
  const { hostname, pathname } = new URL(req.url)
  if (hostname === "www.cloudflare.com") return new Response("fl=1\ncolo=TST\n")
  const path = pathname.replace("/v1/apps/app/sessions/", ""), text = await req.text()
  calls.push({ path, body: text ? JSON.parse(text) : null, auth: req.headers.get("Authorization") })
  if (hold && path.endsWith(hold.path)) await hold.until
  if (path.endsWith("/close")) return refuse.shift() ?? Response.json({ dataChannels: JSON.parse(text).dataChannels })
  if (broken) return Response.json({ errorCode: "down" }, { status: 500 })
  if (path === "new") return Response.json({ sessionId: `s${++made}` })
  if (path.endsWith("/establish")) return Response.json({ sessionDescription: { type: "offer", sdp: "offer" } })
  if (path.endsWith("/datachannels/new")) return Response.json({ dataChannels: [{ id: ++made }] })
  return Response.json({})
}

const start = (vars = {}) => new Miniflare(options(vars, { outboundService: outside } as object))
let mf: Miniflare
before(() => { mf = start({ ROOMS_OPEN: "99", ROOMS_PER_DAY: "99" }) })
after(() => mf.dispose())

let ip = 0 // a new address each time, unless a test wants to hit the limit
const make = (on = mf, from = `10.0.0.${++ip}`) =>
  on.dispatchFetch(`${HOME}/rooms`, { method: "POST", headers: { Origin: HOME, "CF-Connecting-IP": from } })
const code = async (on = mf) => (await (await make(on)).json() as { code: string }).code

class Player {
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
const knock = (room: string, headers = {}, on = mf) =>
  on.dispatchFetch(`${HOME}/rooms/${room}`, { headers: { Origin: HOME, Upgrade: "websocket", "CF-Connecting-IP": `10.0.1.${++ip}`, ...headers } })
async function join(room: string, on = mf) {
  const res = await knock(room, {}, on)
  assert.equal(res.status, 101)
  return new Player(res.webSocket!)
}

/** Takes both players through the SFU handshake, up to the open channel. */
async function connect(a: Player, b: Player) {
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

test("the page is served with a strict policy", async () => {
  const page = await mf.dispatchFetch(`${HOME}/probe`)
  assert.match(await page.text(), /network check/)
  assert.match(page.headers.get("Content-Security-Policy")!, /default-src 'none'/)
  assert.equal((await mf.dispatchFetch(`${HOME}/probe.js`)).status, 200)
  assert.equal((await mf.dispatchFetch(`${HOME}/`)).status, 404)
})

test("two players connect through one lossy channel and get packets both ways", async () => {
  calls.length = 0
  const room = await code(), a = await join(room), hello = await a.next("hello")
  assert.equal(hello.seat, 0); assert.equal(hello.room, "TST")
  const b = await join(room)
  assert.equal((await b.next("hello")).seat, 1)
  const ids = await connect(a, b)
  assert.equal((await a.next("path")).sfu, true)
  assert.deepEqual(await b.next("run"), { t: "run", n: 1, left: 2 })
  await a.next("run")

  const [pub, sub] = calls.filter(c => c.path.endsWith("/datachannels/new"))
  const lossy = { dataChannelName: "input", ordered: false, maxRetransmits: 0 }
  assert.deepEqual(pub.body.dataChannels, [{ ...lossy, location: "local" }])
  assert.deepEqual(sub.body.dataChannels, [{ ...lossy, location: "remote", sessionId: pub.path.split("/")[0], canReply: true }])
  assert.notEqual(ids[0], ids[1])
  assert.ok(calls.every(c => c.auth === "Bearer secret"))

  a.ws.send(new Uint8Array([1, 2, 3])); b.ws.send(new Uint8Array([4]))
  a.say({ t: "report", n: 1, data: { x: 1 } })
  assert.deepEqual(await b.next("report"), { t: "report", n: 1, data: { x: 1 } })
  b.say({ t: "report", n: 1, data: 2 }); await a.next("report")
  assert.deepEqual(new Uint8Array(b.packets[0]), new Uint8Array([1, 2, 3]))
  assert.deepEqual(new Uint8Array(a.packets[0]), new Uint8Array([4]))

  // Asking again during a run does nothing, so one room cannot measure without end.
  a.say({ t: "run" }); a.say({ t: "report", n: 2, data: "of another run" })
  a.say({ t: "report", n: 1, data: 3 }); assert.equal((await b.next("report")).data, 3)
  assert.ok(!b.heard.some(m => m.t === "run"))

  b.ws.close()
  assert.equal((await a.next("peer")).colo !== null, true) // from when b joined
  assert.equal((await a.next("peer")).colo, null)
  const again = await join(room)
  assert.equal((await again.next("hello")).seat, 1)
  const closed = calls.filter(c => c.path.endsWith("/datachannels/close"))
  assert.deepEqual(closed.map(c => c.body.dataChannels[0].id), ids)
  await connect(a, again)
  assert.deepEqual(await again.next("path"), { t: "path", sfu: true, why: "", left: 2 })
})

test("no channel is asked for before the SFU has taken both answers", async () => {
  let go = () => {}
  hold = { path: "/renegotiate", until: new Promise(done => { go = done }) }
  try {
    const n = calls.length, room = await code(), b = await join(room), c = await join(room)
    for (const p of [b, c]) {
      const { e } = await p.next("offer")
      p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
    }
    b.say({ t: "report", n: 0, data: 0 }); await c.next("report")
    c.say({ t: "report", n: 0, data: 0 }); await b.next("report")
    const asked = () => calls.slice(n).filter(x => x.path.endsWith("/datachannels/new")).length
    assert.equal(asked(), 0)
    go()
    await Promise.all([b.next("channel"), c.next("channel")])
    assert.equal(asked(), 2)
  } finally { go(); hold = undefined }
})

test("what an earlier pair still waited for does not touch the next pair", async () => {
  for (const path of ["/renegotiate", "/datachannels/new", "/datachannels/close"]) {
    let go = () => {}
    const old = hold = { path, until: new Promise<void>(done => { go = done }) }
    try {
      const room = await code(), a = await join(room), b = await join(room), n = calls.length
      for (const p of [a, b]) {
        const { e } = await p.next("offer")
        p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
      }
      if (path.endsWith("close")) { await Promise.all([a.next("channel"), b.next("channel")]); b.ws.close() }
      while (!calls.slice(n).some(c => c.path.endsWith(path))) await new Promise(done => setTimeout(done, 5))
      if (!path.endsWith("close")) b.ws.close()
      while ((await a.next("peer")).colo) { /* until b has left */ }
      hold = undefined
      const c = await join(room), ids = await connect(a, c)
      assert.equal((await c.next("path")).sfu, true)
      go()
      await old.until
      await new Promise(done => setTimeout(done, 100))
      const closed = calls.slice(n).filter(x => x.path.endsWith("/close")).map(x => x.body.dataChannels[0].id)
      assert.ok(!ids.some(id => closed.includes(id)), "the new pair's channels stay open")
      assert.equal(closed.length, { "/renegotiate": 0, "/datachannels/new": 1, "/datachannels/close": 2 }[path], "and the old ones are closed")
    } finally { go(); hold = undefined }
  }
})

test("a channel that will not close is tried again", async () => {
  const room = await code(), a = await join(room), b = await join(room), ids = await connect(a, b)
  await a.next("path")
  const n = calls.length
  // Neither a refused secret nor an error inside a good reply means the channel is gone.
  refuse = [
    Response.json({ errorCode: "unauthorized" }, { status: 401 }),
    Response.json({ dataChannels: [{ id: ids[1], errorCode: "internal_error" }] }),
  ]
  b.ws.close()
  await new Promise(done => setTimeout(done, 1500))
  assert.deepEqual(calls.slice(n).filter(c => c.path.endsWith("/close")).map(c => c.body.dataChannels[0].id), [...ids, ...ids])
})

test("a channel that is already gone is not closed again", async () => {
  const room = await code(), a = await join(room), b = await join(room), ids = await connect(a, b)
  await a.next("path")
  const n = calls.length
  refuse = [
    Response.json({ dataChannels: [{ id: ids[0], errorCode: "close_track_error" }] }),
    Response.json({ errorCode: "session_error" }, { status: 410 }),
  ]
  b.ws.close()
  await new Promise(done => setTimeout(done, 1500))
  assert.equal(calls.slice(n).filter(c => c.path.endsWith("/close")).length, 2)
})

test("a channel that arrives after the room has closed is closed too", async () => {
  const brief = start({ ROOM_MINUTES: "0.01" })
  let go = () => {}
  hold = { path: "/datachannels/new", until: new Promise(done => { go = done }) }
  try {
    const room = await code(brief), [a, b] = [await join(room, brief), await join(room, brief)], n = calls.length
    for (const p of [a, b]) {
      const { e } = await p.next("offer")
      p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
    }
    assert.match((await a.next("over")).why, /closed/)
    assert.equal((await knock(room, {}, brief)).status, 404)
    go()
    const closes = () => calls.slice(n).filter(c => c.path.endsWith("/close")).length
    for (let i = 0; i < 100 && !closes(); i++) await new Promise(done => setTimeout(done, 20))
    assert.equal(closes(), 1)
  } finally { go(); hold = undefined; await brief.dispose() }
})

test("after too many reconnects a pair still gets the WebSocket", async () => {
  const room = await code(), a = await join(room)
  for (let i = 0; i < 6; i++) {
    const b = await join(room), first = i < 5 ? await b.next("offer") : await b.next("path")
    if (first.t === "path") assert.match(first.why, /Too many/)
    b.ws.close()
    while ((await a.next("peer")).colo) { /* until b has left */ }
  }
})

test("a refused or failing SFU still leaves the WebSocket", async () => {
  broken = true
  try {
    const room = await code(), a = await join(room), b = await join(room)
    const path = await a.next("path")
    assert.equal(path.sfu, false); assert.match(path.why, /down/)
    await b.next("run")
  } finally { broken = false }

  const room = await code(), a = await join(room), b = await join(room)
  const { e } = await a.next("offer")
  a.say({ t: "fail", e: e - 1, why: "old" }); a.say({ t: "fail", e, why: "blocked" })
  assert.deepEqual(await b.next("path"), { t: "path", sfu: false, why: "blocked", left: 3 })
})

test("strangers are kept out and floods are cut off", async () => {
  assert.equal((await knock("AAAAAA")).status, 404) // never made
  assert.equal((await knock("not-a-code")).status, 404)
  const room = await code()
  assert.equal((await knock(room, { Origin: "https://evil.test" })).status, 403)
  const a = await join(room), b = await join(room)
  assert.equal((await knock(room)).status, 409)

  await a.next("offer")
  a.ws.send(new Uint8Array(100)) // no run yet, so it goes nowhere
  a.say({ t: "report", n: 0, data: 0 }); await b.next("report")
  assert.equal(b.packets.length, 0)
  a.ws.send(new Uint8Array(257))
  assert.match((await a.next("over")).why, /too big/)
  await b.next("peer"); assert.equal((await b.next("peer")).colo, null)
  b.ws.send("{")
  assert.match((await b.next("over")).why, /no sense/)
  const c = await join(room)
  for (let i = 0; i < 201; i++) c.say({ t: "run" })
  assert.match((await c.next("over")).why, /Too many messages/)
  const d = await join(room)
  for (let i = 0; i < 61; i++) d.ws.send(new Uint8Array(8))
  assert.match((await d.next("over")).why, /Too many packets/)
})

test("one address cannot make rooms without end", async () => {
  const status = []
  for (let i = 0; i < 7; i++) status.push((await make(mf, "10.9.9.9")).status)
  assert.ok(status.includes(429), status.join())
})

test("open rooms and rooms a day are capped for everyone together", async () => {
  const few = start({ ROOMS_OPEN: "2" }), day = start({ ROOMS_PER_DAY: "3" })
  try {
    const [open, made] = await Promise.all([few, day].map(async on => {
      const got = []
      for (let i = 0; i < 4; i++) got.push((await make(on)).status)
      return got
    }))
    assert.deepEqual(open, [200, 200, 503, 503])
    assert.deepEqual(made, [200, 200, 200, 503])
  } finally { await Promise.all([few.dispose(), day.dispose()]) }
})
