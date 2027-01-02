// How many pixels a point of the page gets. Fewer when the graphics card cannot keep up, and more again once it can.

const SPAN = 1.5, SMOOTH = 52, LEAST = 0.8, STEP = 0.85   // seconds that are judged together, frames a second

export class Sharpness {
  ratio: number
  private top: number
  private frames = 0
  private spent = 0
  private fine = 0            // spans in a row that were smooth
  private slow = 0            // or were not
  private need = 4            // smooth spans before it tries to be sharper
  private since = Infinity    // spans since it last tried
  private rest = 0            // spans left in which fewer pixels are known not to help
  private start = { ratio: 0, fps: 0 }   // before it began to lower
  private steps = 0           // taken down since then
  constructor(top: number) { this.top = this.ratio = top }

  /** After every frame, with the seconds it took. Whether `ratio` has changed. */
  after(dt: number): boolean {
    if (dt > 0.5) return false   // the page was away
    this.frames++; this.spent += dt
    if (this.spent < SPAN) return false
    const fps = this.frames / this.spent, was = this.ratio
    this.frames = this.spent = 0; this.since++
    if (this.rest > 0) this.rest--
    if (fps >= SMOOTH) this.smooth(); else this.rough(fps)
    return this.ratio !== was
  }

  private smooth() {
    this.slow = this.steps = 0
    if (++this.fine < this.need || this.ratio >= this.top) return
    this.ratio = Math.min(this.top, this.ratio / STEP); this.fine = this.since = 0
  }

  private rough(fps: number) {
    this.fine = 0
    // Too sharp again at once: try less often, so that the picture does not go to and fro.
    if (this.since <= 3) { this.need = Math.min(64, this.need * 2); this.since = Infinity }
    // One bad moment, as while something loads, is no reason.
    if (++this.slow < 2 || this.rest > 0) return
    // Half the pixels and no faster: a busy computer or a browser that saves power is the cause. Then at least be sharp.
    if (this.steps === 2 && fps < this.start.fps * 1.12) { this.ratio = this.start.ratio; this.steps = 0; this.rest = 40; return }
    if (!this.steps) this.start = { ratio: this.ratio, fps }
    if (this.ratio > LEAST) { this.ratio = Math.max(LEAST, this.ratio * STEP); this.steps++ }
  }
}
