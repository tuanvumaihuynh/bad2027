import assert from "node:assert/strict"
import { test } from "node:test"
import { Meter, quantile, readReport, type Report } from "../probe/meter.ts"

interface Net { delay: number; jitter?: number; loss?: (seq: number) => boolean; skew?: number }

/** Two meters over a made-up network, each with its own clock. */
function simulate(there: Net, back: Net, seconds = 15): [Report | null, Report | null] {
  let seed = 7
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const clock = [0, there.skew ?? 0], ends = clock.map(c => new Meter(1, c))
  const events: { at: number; run: () => void }[] = []
  for (let seq = 0; seq < seconds * 60; seq++) for (const me of [0, 1]) {
    const at = 500 + seq * 1000 / 60 + me * 5, net = me ? back : there
    events.push({ at, run: () => {
      const data = ends[me].next(at + clock[me])
      if (net.loss?.(seq)) return
      const lands = at + net.delay + random() * (net.jitter ?? 0)
      events.push({ at: lands, run: () => ends[1 - me].take(data, lands + clock[1 - me]) })
    } })
  }
  while (events.length) {
    let first = 0
    for (let i = 1; i < events.length; i++) if (events[i].at < events[first].at) first = i
    events.splice(first, 1)[0].run()
  }
  return [ends[0].report(ends[1].sent), ends[1].report(ends[0].sent)]
}
const near = (got: number, want: number, by: number) => assert.ok(Math.abs(got - want) <= by, `${got} is not ${want} ± ${by}`)

test("a steady network reads as it is, whatever the clocks say", () => {
  const [a, b] = simulate({ delay: 40, skew: 123456 }, { delay: 40 })
  for (const r of [a!, b!]) {
    assert.equal(r.got, r.sent)
    near(r.rtt50, 80, 0.5); near(r.rtt99, 80, 0.5)
    near(r.in50, 40, 0.5); near(r.in99, 40, 0.5)
    near(r.silence, 17, 1)
    assert.equal(r.late, 0)
  }
})

test("jitter shows in the slow tail", () => {
  const [a] = simulate({ delay: 30, jitter: 20 }, { delay: 30, jitter: 20 })
  near(a!.rtt50, 80, 3)
  assert.ok(a!.rtt99 > 90 && a!.rtt99 < 101)
})

test("one lost packet delays its inputs by one packet and no more", () => {
  const [, b] = simulate({ delay: 40, loss: seq => seq % 10 === 5 }, { delay: 40 })
  near(b!.got / b!.sent, 0.9, 0.001)
  near(b!.in50, 40, 0.5); near(b!.in95, 56.7, 1)
})

test("a gap longer than the repeats is reported as lost inputs", () => {
  const [, b] = simulate({ delay: 40, loss: seq => seq >= 100 && seq < 160 }, { delay: 40 })
  assert.equal(b!.in99, 9999)
  near(b!.silence, 1017, 5)
})

test("losses at the very start or end count too", () => {
  for (const lost of [(seq: number) => seq >= 600, (seq: number) => seq < 300]) {
    const [, b] = simulate({ delay: 40, loss: lost }, { delay: 40 })
    near(b!.late, 1 / 3, 0.02)
    near(b!.silence, 5000, 20)
    assert.equal(b!.in95, 9999)
  }
})

test("a slow network counts as late", () => assert.equal(simulate({ delay: 120 }, { delay: 120 })[0]!.late, 1))
test("a dead path has no report", () => assert.deepEqual(simulate({ delay: 1, loss: () => true }, { delay: 1, loss: () => true }), [null, null]))

test("only whole reports are read from the other side", () => {
  const [a] = simulate({ delay: 40 }, { delay: 40 }, 1)
  assert.deepEqual(readReport(JSON.parse(JSON.stringify({ ...a, extra: "<b>" }))), a)
  for (const bad of [null, 1, {}, { ...a, got: "9" }, { ...a, late: null }]) assert.equal(readReport(bad), null)
  assert.ok(Number.isNaN(quantile([], 0.5)))
})
