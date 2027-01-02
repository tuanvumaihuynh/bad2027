// How many pixels a point of the page gets. Fewer when the graphics card cannot keep up, and more again once it can.
// Every change is a trial: after a span it stays or is taken back, by what it did to the speed. So neither a busy
// processor nor a screen or browser that shows fewer frames leaves the picture blurred for nothing.

const SPAN = 1.5, PEEK = 0.5, SMOOTH = 52   // seconds judged together, and while it tries to be sharper, which may jerk; frames a second
const LEAST = 0.8, STEP = 0.85
const SOON = 3, SELDOM = 32, HARDLY = 256                 // spans between trials, which get rarer as they fail

export class Sharpness {
  ratio: number
  private top: number
  private frames = 0
  private spent = 0
  private gap = false
  private slow = 0    // spans in a row that were not smooth
  private trial: { from: number, fps: number } | null = null
  private up = { wait: SOON, left: SOON }
  private down = { wait: SOON, left: 0, fps: 0 }   // `fps` is the speed at which fewer pixels did not help
  constructor(top: number) { this.top = this.ratio = top }

  /** After every frame, with the seconds it took. Whether `ratio` has changed. */
  after(dt: number): boolean {
    // One long frame is a page that was away. More of them are a very slow machine.
    const away = dt > 0.5 && !this.gap
    this.gap = dt > 0.5
    if (away) { this.frames = this.spent = 0; return false }
    this.frames++; this.spent += dt
    if (this.spent < (this.trial && this.ratio > this.trial.from ? PEEK : SPAN)) return false
    const fps = this.frames / this.spent, was = this.ratio
    this.frames = this.spent = 0
    // What was measured during a trial says nothing about the ratio it goes back to.
    if (this.judge(fps)) this.next(fps)
    return this.ratio !== was
  }

  /** Whether the ratio stays as it was measured. */
  private judge(fps: number): boolean {
    const t = this.trial, { up, down } = this
    this.trial = null
    if (fps >= SMOOTH) { this.slow = 0; down.wait = SOON; down.left = 0 } else this.slow++
    up.left--; down.left--
    if (!t) return true
    if (this.ratio > t.from) {
      if (fps >= SMOOTH || fps > t.fps * 0.94) { up.wait = SOON; return true }
      up.left = up.wait = Math.min(SELDOM, up.wait * 2)
    } else {
      if (fps >= SMOOTH || fps > t.fps * 1.06) return true
      down.left = down.wait = Math.min(HARDLY, down.wait * 2); down.fps = fps
    }
    this.ratio = t.from
    return false
  }

  private next(fps: number) {
    const { up, down } = this, from = this.ratio
    // One bad span, as while something loads, is no reason. Slower than when it last did not help, it may help now.
    if (this.slow > 1 && from > LEAST && (down.left <= 0 || fps < down.fps * 0.85)) {
      // Where every picture waits for the screen, a small step can bring nothing and a big one twice the speed: each failure makes the next one bigger.
      this.ratio = Math.max(LEAST, from * STEP ** Math.min(5, 1 + Math.log2(down.wait / SOON))); up.left = Math.max(up.left, up.wait)
    } else if (this.slow !== 1 && from < this.top && up.left <= 0) { this.ratio = Math.min(this.top, from / STEP); up.left = up.wait }
    else return
    this.trial = { from, fps }
  }
}
