// Keeps the last seconds of play and shows them again in slow motion.
import { STEP, type Sim } from "./sim"

const LENGTH = 330, SHOWN = 250, RATE = 0.38

export class Tape {
  private frames: Float64Array[]
  private at = 0
  private filled = 0
  private back: Float64Array
  private from = 0
  private n = 0
  private i = 0
  playing = false
  side = 1

  constructor(private sim: Sim) {
    this.frames = Array.from({ length: LENGTH }, () => new Float64Array(sim.size))
    this.back = new Float64Array(sim.size)
  }
  clear() { this.at = this.filled = 0; this.playing = false }
  record() { this.sim.save(this.frames[this.at]); this.at = (this.at + 1) % LENGTH; this.filled = Math.min(LENGTH, this.filled + 1) }
  get fresh() { return this.i < 3 }

  play() {
    this.n = Math.min(this.filled, SHOWN)
    this.sim.save(this.back)
    this.from = (this.at - this.n + LENGTH * 2) % LENGTH
    this.i = 0; this.side = this.sim.m.land_x > 0 ? 1 : -1; this.playing = true
    this.sim.restore(this.frames[this.from])
  }
  stop(drop = false) { if (!drop) this.sim.restore(this.back); this.playing = false }
  // Moves on by real time and returns how far the picture lies past the last step, or -1 at the end.
  step(dt: number): number {
    this.i += dt * RATE / STEP
    if (this.i >= this.n - 1) return -1
    this.sim.restore(this.frames[(this.from + Math.floor(this.i)) % LENGTH])
    return (this.i % 1) * STEP
  }
  static readonly RATE = RATE
}
