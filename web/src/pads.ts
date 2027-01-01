// The controls of a phone, drawn over the court: a stick that comes to wherever the left thumb lands, three shots that
// are sticks as well, and a plain button for the jump. Fingers come in here, and `Thumbs` plays with them.
import { device } from "./device"
import { $, $$ } from "./menu"
import type { Shot, Thumbs } from "./thumbs"

const REACH = 46                          // pixels from the middle of a stick to its end
const DEAD = 0.2                          // share of that which is still the middle
const SPARE = 1.45                        // a finger this many times the size of a button away still means it
// Eight ways to run, clockwise from the right, as the bits of the directions.
const WAYS = [2, 10, 8, 9, 1, 5, 4, 6], EIGHTH = Math.PI / 4
const LAG = 0.12                          // how far past the border of a way, in radians, the thumb turns before the next one counts

interface Finger { what: string, x: number, y: number, way: number, pad: HTMLElement | null }

export class Pads {
  private fingers = new Map<number, Finger>()
  private root = $("#pads")
  private stick = $("#stick")
  private pads = $$("[data-pad]")
  private on = false
  private lit = false
  private serving = false

  constructor(private thumbs: Thumbs) {
    const { root } = this
    root.addEventListener("pointerdown", e => { e.preventDefault(); root.setPointerCapture(e.pointerId); this.down(e.pointerId, e.clientX, e.clientY) })
    root.addEventListener("pointermove", e => this.move(e.pointerId, e.clientX, e.clientY))
    for (const kind of ["pointerup", "lostpointercapture"] as const) root.addEventListener(kind, e => this.up(e.pointerId))
    // The phone has taken the fingers for something else, so nothing that they held is meant.
    root.addEventListener("pointercancel", () => this.clear())
    // Without this a phone selects, magnifies, scrolls or zooms. The last finger off the glass leaves nothing down, whatever was missed.
    for (const kind of ["touchstart", "touchmove"]) root.addEventListener(kind, e => { if (e.cancelable) e.preventDefault() }, { passive: false })
    for (const kind of ["touchend", "touchcancel"] as const) addEventListener(kind, e => { if (!e.touches.length && this.fingers.size) this.clear() }, { passive: true })
    // A browser makes no click of a tap while another finger is down, so the pause would not answer a thumb on the stick.
    let several = false
    addEventListener("touchstart", e => { several = e.touches.length > 1 || several && e.touches.length > 0 }, { capture: true, passive: true })
    addEventListener("touchend", e => {
      const { clientX: x, clientY: y } = e.changedTouches[0], b = several && e.target instanceof Element && e.target.closest("button")
      if (b && b.contains(document.elementFromPoint(x, y))) { if (e.cancelable) e.preventDefault(); b.click() }
      if (!e.touches.length) several = false
    }, { passive: false })
    for (const kind of ["contextmenu", "gesturestart"]) addEventListener(kind, e => { if (device.touch) e.preventDefault() })
    addEventListener("blur", () => this.clear())
  }

  clear() { for (const id of [...this.fingers.keys()]) this.up(id); this.thumbs.clear() }

  /** Once a frame. Off court the controls are gone, and so is every finger on them. `serving` is a serve of one's own. */
  update(on: boolean, serving: boolean) {
    if (on !== this.on) { this.on = on; this.root.hidden = !on; this.clear() }
    const lit = this.thumbs.armed
    if (lit !== this.lit) { this.lit = lit; $("[data-pad=jump]").classList.toggle("is-armed", lit) }
    if (serving !== this.serving) { this.serving = serving; this.root.classList.toggle("is-serving", serving) }
  }

  // The button a finger means: the nearest one, as long as it is near enough.
  private at(x: number, y: number, spare: number) {
    let best: HTMLElement | null = null, least = spare
    for (const pad of this.pads) { const r = pad.getBoundingClientRect(), d = Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) / (r.width / 2); if (d < least) { least = d; best = pad } }
    return best
  }
  private down(id: number, x: number, y: number) {
    this.up(id)
    const pad = this.at(x, y, SPARE), what = pad?.dataset.pad ?? (x < innerWidth * 0.45 ? "run" : "")
    // One finger to a stick.
    if (!what || what !== "jump" && [...this.fingers.values()].some(f => f.what === what)) return
    this.fingers.set(id, { what, x, y, way: -1, pad }); pad?.classList.add("is-down")
    if (what === "run") { this.stick.classList.remove("is-idle"); this.stick.style.translate = `${x}px ${y}px`; this.knob(this.stick, 0, 0) }
    else if (what === "jump") this.thumbs.jump()
    else { this.knob(pad!, 0, 0); this.thumbs.press(what as Shot) }
  }
  private move(id: number, x: number, y: number) {
    const f = this.fingers.get(id)
    if (!f) return
    // From the jump straight on to a shot, without lifting the thumb.
    if (f.what === "jump") { const pad = this.at(x, y, 1); if (pad && pad !== f.pad) this.down(id, x, y); return }
    let dx = x - f.x, dy = y - f.y
    const far = Math.hypot(dx, dy), { thumbs } = this
    if (f.what === "run") {
      // The stick comes along when the thumb goes past its end, so turning round never takes a long way.
      if (far > REACH) { const over = 1 - REACH / far; f.x += dx * over; f.y += dy * over; dx -= dx * over; dy -= dy * over; this.stick.style.translate = `${f.x}px ${f.y}px` }
      if (far < REACH * DEAD) f.way = -1
      else {
        const turn = Math.atan2(dy, dx), off = f.way < 0 ? 9 : Math.abs(Math.atan2(Math.sin(turn - f.way * EIGHTH), Math.cos(turn - f.way * EIGHTH)))
        if (off > EIGHTH / 2 + LAG) f.way = (Math.round(turn / EIGHTH) + 8) % 8
      }
      thumbs.run = f.way < 0 ? 0 : WAYS[f.way]; this.knob(this.stick, dx, dy)
      return
    }
    const k = Math.min(1, far / REACH), push = k < DEAD ? 0 : (k - DEAD) / (1 - DEAD)
    // A full push to a corner of the square that the court is, not only to the circle of the stick.
    const square = far ? push / Math.max(Math.abs(dx), Math.abs(dy)) : 0
    thumbs.drag(f.what as Shot, { x: dx * square, z: -dy * square })
    this.knob(f.pad!, dx * k * REACH / (far || 1), dy * k * REACH / (far || 1))
  }
  private up(id: number) {
    const f = this.fingers.get(id)
    if (!f) return
    this.fingers.delete(id); f.pad?.classList.remove("is-down")
    if (f.what === "run") { this.thumbs.run = 0; this.stick.classList.add("is-idle"); this.stick.style.translate = ""; this.knob(this.stick, 0, 0) } else if (f.what !== "jump") this.thumbs.release(f.what as Shot)
  }
  private knob(of: HTMLElement, x: number, y: number) { of.style.setProperty("--x", `${x}px`); of.style.setProperty("--y", `${y}px`) }
}
