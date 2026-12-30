import assert from "node:assert/strict"
import { test } from "node:test"
import { Response } from "miniflare"
import { calls, code, connect, join, pause, peer, sfu, start } from "./players.ts"

test("no channel is asked for before the SFU has taken both answers", async () => {
  let go = () => {}
  sfu.hold = { path: "/renegotiate", until: new Promise(done => { go = done }) }
  try {
    const n = calls.length, room = await code(), b = await join(room), c = await join(room)
    for (const p of [b, c]) {
      const { e } = await p.next("offer")
      p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
    }
    await pause(100)
    const asked = () => calls.slice(n).filter(x => x.path.endsWith("/datachannels/new")).length
    assert.equal(asked(), 0)
    go()
    await Promise.all([b.next("channel"), c.next("channel")])
    assert.equal(asked(), 2)
  } finally { go(); sfu.hold = undefined }
})

test("what an earlier pair still waited for does not touch the next pair", async () => {
  for (const path of ["/renegotiate", "/datachannels/new", "/datachannels/close"]) {
    let go = () => {}
    const old = sfu.hold = { path, until: new Promise<void>(done => { go = done }) }
    try {
      const room = await code(), a = await join(room), b = await join(room), n = calls.length
      for (const p of [a, b]) {
        const { e } = await p.next("offer")
        p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
      }
      if (path.endsWith("close")) { await Promise.all([a.next("channel"), b.next("channel")]); b.ws.close() }
      while (!calls.slice(n).some(c => c.path.endsWith(path))) await pause(5)
      if (!path.endsWith("close")) b.ws.close()
      await peer(a, m => !m.peer)
      sfu.hold = undefined
      const c = await join(room), ids = await connect(a, c)
      go()
      await old.until
      await pause(100)
      const closed = [...new Set(calls.slice(n).filter(x => x.path.endsWith("/close")).map(x => x.body.dataChannels[0].id))]
      assert.ok(!ids.some(id => closed.includes(id)), "the new pair's channels stay open")
      assert.equal(closed.length, { "/renegotiate": 0, "/datachannels/new": 1, "/datachannels/close": 2 }[path], "and the old ones are closed")
    } finally { go(); sfu.hold = undefined }
  }
})

test("a channel that will not close is tried again", async () => {
  const room = await code(), a = await join(room), b = await join(room), ids = await connect(a, b)
  const n = calls.length
  // Neither a refused secret nor an error inside a good reply means the channel is gone.
  sfu.refuse = [
    Response.json({ errorCode: "unauthorized" }, { status: 401 }),
    Response.json({ dataChannels: [{ id: ids[1], errorCode: "internal_error" }] }),
  ]
  b.ws.close()
  await pause(1500)
  assert.deepEqual(calls.slice(n).filter(c => c.path.endsWith("/close")).map(c => c.body.dataChannels[0].id), [...ids, ...ids])
})

test("a channel that is already gone is not closed again", async () => {
  const room = await code(), a = await join(room), b = await join(room), ids = await connect(a, b)
  const n = calls.length
  sfu.refuse = [
    Response.json({ dataChannels: [{ id: ids[0], errorCode: "close_track_error" }] }),
    Response.json({ errorCode: "session_error" }, { status: 410 }),
  ]
  b.ws.close()
  await pause(1500)
  assert.equal(calls.slice(n).filter(c => c.path.endsWith("/close")).length, 2)
})

test("a channel that arrives after the room has closed is closed too", async () => {
  const brief = start({ ROOM_MINUTES: "0.01" })
  let go = () => {}
  sfu.hold = { path: "/datachannels/new", until: new Promise(done => { go = done }) }
  try {
    const room = await code(brief), [a, b] = [await join(room, {}, brief), await join(room, {}, brief)], n = calls.length
    for (const p of [a, b]) {
      const { e } = await p.next("offer")
      p.say({ t: "answer", e, sdp: "answer" }); p.say({ t: "up", e })
    }
    assert.match((await a.next("over")).why, /time limit/)
    assert.match((await (await join(room, {}, brief)).next("over")).why, /no longer open/)
    go()
    const closes = () => calls.slice(n).filter(c => c.path.endsWith("/close")).length
    for (let i = 0; i < 100 && !closes(); i++) await pause(20)
    assert.equal(closes(), 1)
  } finally { go(); sfu.hold = undefined; await brief.dispose() }
})
