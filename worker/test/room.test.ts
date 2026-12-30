import assert from "node:assert/strict"
import { test } from "node:test"
import { ME, YOU, calls, code, connect, join, knock, make, mf, pause, peer, pick, sfu, start } from "./players.ts"

test("a match starts when both are ready, the same for both", async () => {
  calls.length = 0
  const room = await code(), a = await join(room), b = await join(room)
  assert.equal((await a.next("hello")).seat, 0); assert.equal((await b.next("hello")).seat, 1)
  pick(a, ME, true, 21)
  assert.equal((await peer(b, m => m.peer?.ready)).points, 21)
  pick(b, YOU, true, 11) // only the host sets the points, and nobody is ready for others than these
  assert.deepEqual((await peer(a, m => m.peer?.pick)).peer, { pick: { ...YOU, name: "" }, ready: false, here: true })
  pick(b, YOU, true, 21)
  await peer(a, m => m.peer?.ready)
  assert.ok(![...a.heard, ...b.heard].some(m => m.t === "start"), "not before the way between them is settled")
  const ids = await connect(a, b), start = await a.next("start")
  assert.deepEqual(start, await b.next("start"))
  assert.deepEqual([start.points, start.picks], [21, [{ ...ME, name: "" }, { ...YOU, name: "" }]])

  const [pub, sub] = calls.filter(c => c.path.endsWith("/datachannels/new"))
  const lossy = { dataChannelName: "match", ordered: false, maxRetransmits: 0 }
  assert.deepEqual(pub.body.dataChannels, [{ ...lossy, location: "local" }])
  assert.deepEqual(sub.body.dataChannels, [{ ...lossy, location: "remote", sessionId: pub.path.split("/")[0], canReply: true }])
  assert.notEqual(ids[0], ids[1])
  assert.ok(calls.every(c => c.auth === "Bearer secret"))

  // Played to the end: back in the room, and once more.
  a.say({ t: "done" }); await b.next("stop"); b.say({ t: "done" })
  pick(a, ME, true, 21); pick(b, YOU, true, 21)
  const again = await a.next("start")
  assert.equal(again.round, start.round + 1); assert.notEqual(again.seed, start.seed)
})

test("another number of points asks the other player again", async () => {
  const room = await code(), a = await join(room), b = await join(room)
  a.say({ t: "fail", e: (await a.next("offer")).e })
  pick(b, YOU); await peer(a, m => m.peer?.ready)
  pick(a, ME, true, 21)
  assert.equal((await peer(a, m => m.points === 21)).peer!.ready, false)
  pick(b, YOU) // sent before they saw the change
  pick(b, YOU, true, 21)
  assert.equal((await b.next("start")).points, 21)
})

test("without the SFU the room passes packets on", async () => {
  sfu.broken = true
  try {
    const room = await code(), a = await join(room), b = await join(room)
    pick(a, ME); pick(b, YOU)
    await a.next("start"); await b.next("start")
    a.ws.send(new Uint8Array([1, 2, 3])); b.ws.send(new Uint8Array([4]))
    await pause(100)
    assert.deepEqual(new Uint8Array(b.packets[0]), new Uint8Array([1, 2, 3]))
    assert.deepEqual(new Uint8Array(a.packets[0]), new Uint8Array([4]))
  } finally { sfu.broken = false }
})

test("a name reaches the other player short and clean, whatever was sent", async () => {
  const room = await code(), a = await join(room), b = await join(room)
  const shown = async (name: unknown) => { pick(a, { ...ME, name }, false); return (await peer(b, m => m.peer?.pick)).peer!.pick!.name }
  for (const [sent, name] of [
    ["  Nguyễn  Thuỳ Dương ", "Nguyễn Thuỳ Dươn"], ["Tuấn".normalize("NFD"), "Tuấn"],
    ["<img src=x onerror=alert(1)>", "<img src=x onerr"], // text, and the page shows it as such
    ["a\u0000b\u001b\n\u202ec\u200d", "ab c"], ["\u200b\u3164\u2800 ", ""], ["o" + "\u0337".repeat(50), "o\u0337\u0337"],
    ["🏸".repeat(20), "🏸".repeat(16)], [{ evil: 1 }, ""], [undefined, ""],
  ] as const) assert.equal(await shown(sent), name)
})

test("two versions of the game do not play each other", async () => {
  const room = await code(), a = await join(room), b = await join(room, { build: "b" })
  assert.match((await b.next("over")).why, /different versions/)
  assert.equal((await (await join(room)).next("hello")).seat, 1)
  await peer(a, m => m.peer)
})

test("a page that keeps coming back does not open sessions for ever", async () => {
  const room = await code(), a = await join(room), n = calls.length
  for (let i = 0; i < 14; i++) {
    const b = await join(room)
    await b.next("hello"); b.ws.close()
    await peer(a, m => m.peer); await peer(a, m => !m.peer)
  }
  assert.equal(calls.slice(n).filter(c => c.path === "new").length, 24)
  const b = await join(room)
  pick(a, ME); pick(b, YOU)
  await b.next("start") // over the WebSocket
})

test("strangers are kept out and floods are cut off", async () => {
  assert.match((await (await join("AAAAAA")).next("over")).why, /no longer open/) // never made
  assert.equal((await knock("not-a-code")).status, 404)
  const room = await code()
  for (const Origin of ["https://evil.test", "https://game.test.evil.test", "https://game-x.evil.test", ""]) assert.equal((await knock(room, {}, { Origin })).status, 403)
  const a = await join(room), b = await join(room)
  assert.match((await (await join(room)).next("over")).why, /Two players/)

  a.ws.send(new Uint8Array(257))
  assert.match((await a.next("over")).why, /more than/)
  await peer(b, m => m.peer); await peer(b, m => !m.peer)
  b.ws.send("{")
  assert.match((await b.next("over")).why, /does not know/)
  const c = await join(room)
  for (let i = 0; i < 2001; i++) c.ws.send("[]")
  assert.match((await c.next("over")).why, /more than/)
  const d = await join(room)
  for (let i = 0; i < 600; i++) d.ws.send(new Uint8Array(8))
  assert.match((await d.next("over")).why, /more than/)
  const e = await join(room)
  e.ws.send("null"); pick(e, { player: "<b>", racket: "x".repeat(99) })
  await e.next("hello")
  const f = await join(room)
  assert.deepEqual((await peer(f, m => m.peer)).peer!.pick, { player: "", racket: "", name: "" })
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
