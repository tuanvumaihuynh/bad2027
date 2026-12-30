import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { calls, code, connect, join, match, ME, pause, peer, pick, YOU } from "./players.ts"

// Both wait out the time someone may stay away, so they do it together.
describe("away", { concurrency: true }, () => {
  test("who drops out of a match gets the same seat back", async () => {
    const { room, a, b, keys } = await match()
    b.ws.close()
    assert.ok((await peer(a, m => m.peer && !m.peer.here)).peer)
    assert.match((await (await join(room)).next("over")).why, /Two players/, "the seat is kept for its player")
    const back = await join(room, { key: keys[1] }), hello = await back.next("hello")
    assert.deepEqual([hello.seat, hello.playing], [1, true])
    await peer(a, m => m.peer?.here)
    back.ws.send(new Uint8Array([7])); await pause(100)
    assert.equal(a.packets.length, 1)
    await pause(10600)
    assert.ok(!a.heard.some(m => m.t === "stop"), "coming back in time saves the match")
  })

  test("who stays away ends the match and frees the seat", async () => {
    const { room, a, b, keys } = await match(), from = Date.now()
    b.ws.close()
    while (!a.heard.some(m => m.t === "stop")) { assert.ok(Date.now() - from < 13000); await pause(50) }
    assert.ok(Date.now() - from >= 10000)
    const late = await join(room, { key: keys[1] })
    assert.equal((await late.next("hello")).playing, false)
  })

  test("dropping out again gives the whole time again", async () => {
    const { room, a, b, keys } = await match()
    b.ws.close(); await pause(3000)
    const back = await join(room, { key: keys[1] })
    await back.next("hello"); back.ws.close()
    await pause(9000)
    assert.ok(!a.heard.some(m => m.t === "stop"))
    assert.equal((await (await join(room, { key: keys[1] })).next("hello")).playing, true)
  })

  test("who stays away leaves no channel behind, and the next pair gets a new one", async () => {
    const room = await code(), a = await join(room), b = await join(room), n = calls.length
    pick(a, ME); pick(b, YOU)
    const ids = await connect(a, b)
    await a.next("start"); b.ws.close()
    const closed = () => ids.filter(id => calls.slice(n).some(c => c.path.endsWith("/close") && c.body.dataChannels[0].id === id)).length
    await pause(9000); assert.equal(closed(), 0, "they may still come back")
    await pause(2000); assert.equal(closed(), 2)
    const c = await join(room)
    assert.equal((await connect(a, c)).length, 2)
  })
})
