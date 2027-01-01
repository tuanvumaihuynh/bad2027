import assert from "node:assert/strict"
import { test } from "node:test"
import { HOME, mf, start } from "./players.ts"

const ask = (method: string, from: string, on = mf, Origin = HOME, path = "/matches") => on.dispatchFetch(HOME + path, { method, headers: { Origin, "CF-Connecting-IP": from } })
const total = async (method: string, from: string, on = mf) => (await (await ask(method, from, on)).json() as { matches: number }).matches

test("each report adds one match, and reading adds none", async () => {
  const on = start({ MATCHES_BASE: "40" })
  try {
    assert.deepEqual([await total("GET", "a", on), await total("POST", "a", on), await total("POST", "b", on), await total("GET", "b", on)], [40, 41, 42, 42])
    await Promise.all(Array.from({ length: 20 }, (_, i) => ask("POST", `c${i}`, on)))
    assert.equal(await total("GET", "a", on), 62)
  } finally { await on.dispose() }
})

test("only our pages may ask, and only these two things", async () => {
  const before = await total("GET", "d")
  for (const origin of ["https://evil.test", ""]) for (const method of ["GET", "POST"]) assert.equal((await ask(method, "e", mf, origin)).status, 403)
  for (const [method, path] of [["DELETE", "/matches"], ["POST", "/matches/9"], ["POST", "/matches/a/b"]]) assert.equal((await ask(method, "e", mf, HOME, path)).status, 404)
  const res = await ask("GET", "d")
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), HOME)
  assert.equal((await res.json() as { matches: number }).matches, before)
})

test("one address cannot push the number up, and may still read it", async () => {
  const before = await total("GET", "f"), status = []
  for (let i = 0; i < 14; i++) status.push((await ask("POST", "g")).status)
  assert.ok(status.includes(429), status.join())
  assert.equal(await total("GET", "g"), before + status.filter(s => s === 200).length)
})
