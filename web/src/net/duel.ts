// One player's side of an online match: the clock, the packets and the picture. It knows
// nothing of the browser, so dev/netplay.ts can run both sides over a made-up network.
import { own } from "../input"
import { PHASE, STEP, type Sim } from "../sim"
import { BACK, DELAY, print, Rollback } from "./rollback"

const HEAD = 32, EVERY = 60          // bytes before the keys; steps between two prints
const SEND = 1000 / 60
const REPEAT = 16                    // steps of keys in every packet at least, so one lost packet costs nothing
const EASE = 0.07                    // seconds in which a corrected picture slides into place
// What slides: the shuttle, then both players over the floor. The places are those in sim.ts.
const SLIDE = (sim: Sim) => { const p = Object.keys(sim.players[0]).length; return [0, 1, 2, 6, 8, 6 + p, 8 + p] }

export class Duel {
  readonly back: Rollback
  rtt = 0                            // ms, smoothed; 0 until known
  split = false                      // the two machines no longer agree
  held = false                       // this side stands still, and the other waits for it
  readonly heardAt = { ms: 0 }       // when the last packet came in
  private lead = 0                   // steps this side is ahead of the other, smoothed
  private acc = 0
  private due = 0
  private acked = DELAY              // the other has my keys before this step
  private echo = { stamp: 0, at: -1 }
  private prints = new Map<number, number>()
  private theirs = { step: 0, print: 0 }
  private printed = 0
  private slide: number[]
  private off: Float64Array
  private was: Float64Array

  constructor(private world: Sim, private seat: number, private round: number, private send: (data: ArrayBuffer) => void, now: number) {
    this.back = new Rollback(world, seat)
    this.slide = SLIDE(world); this.off = new Float64Array(this.slide.length); this.was = new Float64Array(world.size)
    this.heardAt.ms = now
  }

  /** Seconds the picture lies past the last step. */
  get ahead() { return this.back.free && !this.held ? this.acc : 0 }

  /** What this player's hands go by: the match as it is now, before any easing. */
  get own() { return own(this.world, this.seat as 0 | 1) }

  hear(data: ArrayBuffer, now: number) {
    if (data.byteLength < HEAD) return
    const p = new DataView(data), count = p.getUint8(2)
    if (p.getUint8(0) !== 1 || p.getUint8(1) !== this.round || data.byteLength !== HEAD + count * 2) return
    this.heardAt.ms = now
    const step = p.getUint32(4), ack = p.getUint32(8), stamp = p.getUint16(24), echo = p.getUint16(26), hold = p.getUint16(28)
    if (ack > this.acked && ack <= this.back.step + DELAY) this.acked = ack
    this.back.hear(p.getUint32(12), Array.from({ length: count }, (_, i) => p.getUint16(HEAD + i * 2)))
    // Packets may come twice or overtake each other: only the first of the newest tells the time.
    // After a pause the stamps may have gone round.
    const newer = this.echo.at < 0 || now - this.echo.at > 1000 || stamp !== this.echo.stamp && ((stamp - this.echo.stamp) & 0xffff) < 0x8000
    if (newer) this.echo = { stamp, at: now }
    if (newer && hold !== 0xffff) {
      const rtt = ((Math.round(now) - echo) & 0xffff) - hold
      if (rtt >= 0 && rtt < 5000) {
        this.rtt = this.rtt ? this.rtt + (rtt - this.rtt) * 0.05 : Math.max(1, rtt)
        const lead = this.back.step - (step + this.rtt / 2000 / STEP)
        this.lead += (lead - this.lead) * 0.05
      }
    }
    const mark = p.getUint32(16)
    if (mark > this.theirs.step) this.theirs = { step: mark, print: p.getUint32(20) }
    this.compare()
  }

  /** Plays up to now. `keys` is asked once for every step. Returns how many steps were played. */
  tick(now: number, real: number, keys: () => number): number {
    this.was.set(this.world.raw())
    if (this.back.correct()) {
      const at = this.world.raw()
      this.slide.forEach((f, i) => { this.off[i] += this.was[f] - at[f] })
    }
    const fade = Math.exp(-real / EASE)
    this.off.forEach((v, i) => { this.off[i] = v * fade })
    // Whoever is ahead waits a little, and the other hurries a little, until both play the same moment.
    this.acc += real * (1 - Math.max(-0.04, Math.min(0.08, this.lead * 0.015)))
    let played = 0
    while (this.acc >= STEP) {
      if (this.held || !this.back.free) { this.acc = 0; break }
      this.acc -= STEP; this.back.advance(keys()); played++
    }
    for (; this.printed + EVERY <= this.back.sure; this.prints.delete(this.printed - EVERY * 8)) {
      this.printed += EVERY; this.prints.set(this.printed, print(this.back.state(this.printed)))
    }
    this.compare()
    if (now >= this.due) { this.due = Math.max(this.due + SEND, now); this.send(this.pack(now)) }
    return played
  }

  /** Copies the match into `view` as this player sees it: from the near end, corrections easing in. */
  show(view: Sim) {
    this.was.set(this.world.raw())
    // Before a serve both stand still on their marks, so there is nothing to ease in.
    if (this.world.m.phase !== PHASE.SERVE) this.slide.forEach((f, i) => { this.was[f] += this.off[i] })
    this.was[1] = Math.max(0.03, this.was[1])
    view.restore(this.was)
    if (this.seat) view.turn()
  }
  /** The same for the last moment both machines are sure of. */
  showSure(view: Sim) { view.restore(this.back.state(this.back.sure)); if (this.seat) view.turn() }

  private compare() {
    const mine = this.prints.get(this.theirs.step)
    if (mine !== undefined && mine !== this.theirs.print) this.split = true
  }

  private pack(now: number): ArrayBuffer {
    const { back } = this, from = Math.max(0, Math.min(this.acked, back.step + DELAY - REPEAT)), keys = back.keys(from).slice(0, BACK * 2 + DELAY + REPEAT)
    const p = new DataView(new ArrayBuffer(HEAD + keys.length * 2)), hold = this.echo.at < 0 ? 0xffff : Math.min(0xfffe, Math.round(now - this.echo.at))
    p.setUint8(0, 1); p.setUint8(1, this.round); p.setUint8(2, keys.length)
    p.setUint32(4, back.step); p.setUint32(8, back.known); p.setUint32(12, from)
    p.setUint32(16, this.printed); p.setUint32(20, this.prints.get(this.printed) ?? 0)
    p.setUint16(24, Math.round(now) & 0xffff); p.setUint16(26, this.echo.stamp); p.setUint16(28, hold)
    keys.forEach((k, i) => p.setUint16(HEAD + i * 2, k))
    return p.buffer
  }
}
