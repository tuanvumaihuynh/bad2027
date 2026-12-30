// Measures one path the way the game will use it: 60 small packets a second each way, where
// every packet repeats the inputs of the 7 before it, so a lost packet only makes them later.

import { SEND_HZ } from "../src/protocol.ts"

export const REPEAT = 8 // packets that carry the same input: 16 steps at two steps a packet
const ACKS = 24 // arrivals reported back in each packet
const TICK = 10 // clock units in a millisecond
const HEAD = 8

export interface Report {
  sent: number
  got: number
  rtt50: number
  rtt95: number
  rtt99: number
  in50: number // one-way delay until an input is here in any packet, in ms
  in95: number
  in99: number
  late: number // share of inputs that took longer than 90 ms
  silence: number // longest wait between two packets, in ms
}
const KEYS: (keyof Report)[] = ["sent", "got", "rtt50", "rtt95", "rtt99", "in50", "in95", "in99", "late", "silence"]

/** A report from the other browser, or null when it is not one. */
export function readReport(data: unknown): Report | null {
  if (!data || typeof data !== "object") return null
  const from = data as Record<string, unknown>
  if (!KEYS.every(k => typeof from[k] === "number" && Number.isFinite(from[k]))) return null
  return Object.fromEntries(KEYS.map(k => [k, from[k]])) as unknown as Report
}

export function quantile(sorted: number[], q: number) {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : NaN
}

export class Meter {
  private sentAt: number[] = []
  private rtt: number[] = [] // by packet number
  private got = new Map<number, { at: number; stamp: number }>()
  private latest: { seq: number; at: number }[] = []

  private run: number
  private start: number

  constructor(run: number, start: number) {
    this.run = run
    this.start = start
  }

  /** The next packet: its number, when it left, and how long ago each recent arrival came in. */
  next(now: number) {
    const seq = this.sentAt.push(now) - 1
    const out = new DataView(new ArrayBuffer(HEAD + ACKS * 4))
    out.setUint8(0, this.run)
    out.setUint8(1, this.latest.length)
    out.setUint16(2, seq)
    out.setUint32(4, Math.round((now - this.start) * TICK))
    this.latest.forEach((a, i) => {
      out.setUint16(HEAD + i * 4, a.seq)
      out.setUint16(HEAD + i * 4 + 2, Math.min(65535, Math.round((now - a.at) * TICK)))
    })
    return out.buffer
  }

  take(data: ArrayBuffer, now: number) {
    if (data.byteLength !== HEAD + ACKS * 4) return
    const p = new DataView(data), seq = p.getUint16(2)
    if (p.getUint8(0) !== this.run || this.got.has(seq)) return
    this.got.set(seq, { at: now, stamp: p.getUint32(4) / TICK })
    this.latest.push({ seq, at: now })
    if (this.latest.length > ACKS) this.latest.shift()
    for (let i = 0; i < Math.min(ACKS, p.getUint8(1)); i++) {
      const acked = p.getUint16(HEAD + i * 4), hold = p.getUint16(HEAD + i * 4 + 2) / TICK
      if (acked < this.sentAt.length) this.rtt[acked] ??= now - this.sentAt[acked] - hold
    }
  }

  get sent() { return this.sentAt.length }

  /** `count` is how many packets the other side sent, or losses at either end would go unseen.
   *  Null when nothing came back, so a dead path is not reported as a fast one. */
  report(count: number): Report | null {
    const rtt = Object.values(this.rtt).sort((a, b) => a - b)
    const list = [...this.got].sort(([a], [b]) => a - b)
    if (!rtt.length || list.length < 2) return null

    // The two clocks differ by an unknown amount. The quickest packet took about half the
    // quickest round trip, and every other delay is measured against it. If one direction is
    // slower than the other, its delays read too low and the other's too high.
    const quickest = list.reduce((low, [, p]) => Math.min(low, p.at - p.stamp), Infinity)
    const shift = rtt[0] / 2 - quickest
    const inputs: number[] = []
    let i = 0
    for (let seq = 0; seq < count; seq++) {
      while (i < list.length && list[i][0] < seq) i++
      let at = Infinity
      for (let j = i; j < list.length && list[j][0] < seq + REPEAT; j++) at = Math.min(at, list[j][1].at)
      if (at === Infinity) { inputs.push(Infinity); continue }
      const [after, b] = list[i], [before, a] = list[i - 1] ?? [after - 1, { stamp: b.stamp - 1000 / SEND_HZ }]
      const stamp = b.stamp - (b.stamp - a.stamp) * (after - seq) / (after - before)
      inputs.push(at - stamp + shift)
    }
    inputs.sort((a, b) => a - b)

    const times = list.map(([, p]) => p.at).sort((a, b) => a - b)
    const missing = Math.max(list[0][0], count - 1 - list[list.length - 1][0]) // at the start or the end
    const silence = times.reduce((most, t, k) => k ? Math.max(most, t - times[k - 1]) : most, missing * 1000 / SEND_HZ)
    // An input that never came would be sent again by the game. 9999 marks it and survives JSON.
    const at = (sorted: number[], q: number) => Math.min(9999, Math.round(quantile(sorted, q) * 10) / 10)
    return {
      sent: this.sentAt.length, got: list.length,
      rtt50: at(rtt, 0.5), rtt95: at(rtt, 0.95), rtt99: at(rtt, 0.99),
      in50: at(inputs, 0.5), in95: at(inputs, 0.95), in99: at(inputs, 0.99),
      late: inputs.filter(t => t > 90).length / inputs.length, silence: Math.round(silence),
    }
  }
}
