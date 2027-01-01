// The controls of a replay, by action and by mouse: stop it, go through it step by
// step, look around and save a picture.
import type { Action } from "./actions"
import type { Device } from "./device"
import { $, $$, type Screen } from "./menu"
import type { Play } from "./play"
import type { Stroke } from "./sim"
import type { Stage } from "./stage"
import { capOf, t, type Key } from "./words"

const QUIET = 2000   // the controls leave a stopped picture after this many ms without the mouse
// What looking around is as a drag to the side, a drag up or down, and a wheel.
const TURNS: Partial<Record<Action, [number, number, number]>> = { turnLeft: [16, 0, 0], turnRight: [-16, 0, 0], turnUp: [0, 16, 0], turnDown: [0, -16, 0], closer: [0, 0, -100], away: [0, 0, 100] }

export class Replayer {
  private at = 0      // the highlight on screen
  private stirred = 0
  private astray = false   // the finger on the glass came down for the match, just as a replay started by itself
  private bar = $("#replay")
  private range = $<HTMLInputElement>("#replay-at")

  constructor(device: Device, private play: Play, private stage: Stage, private names: Record<Stroke, Key>, private screen: () => Screen, private leave: () => void) {
    for (const b of $$("[data-replay]")) b.onclick = () => this.act(b.dataset.replay as Action)
    $("#repeat").onclick = () => this.repeat()
    this.range.oninput = () => { if (this.astray) return; play.pauseReplay(true); play.seek(Number(this.range.value)); this.draw() }
    addEventListener("pointerdown", () => { this.astray = device.touch && play.tape.playing && this.early }, { capture: true, passive: true })
    // The picture itself: a click stops it, a drag turns it.
    const view = $("#view")
    let moved = 0
    view.onpointerdown = e => { if (play.tape.playing && !e.button) { moved = 0; view.setPointerCapture(e.pointerId) } }
    view.onpointermove = e => { if (!this.astray && view.hasPointerCapture(e.pointerId)) { moved += Math.abs(e.movementX) + Math.abs(e.movementY); if (moved > 4) play.turn(e.movementX, e.movementY, 0) } }
    view.onpointerup = e => { if (view.hasPointerCapture(e.pointerId) && moved <= 4) this.act("play") }
    view.addEventListener("wheel", e => { if (play.tape.playing) play.turn(0, 0, e.deltaY) }, { passive: true })
    for (const kind of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(kind, () => { this.stirred = performance.now() }, { passive: true })
  }

  /** The highlights, not a replay in the middle of a match. */
  get alone() { return this.screen() === "clips" }
  open(at = 0) { this.at = at; this.play.watch(this.play.tape.clips[at], true) }
  repeat() { if (this.play.canRepeat) this.play.watch(this.play.tape.latest!, false) }

  /** A replay has just started by itself, and the player may still be in the middle of the point. */
  private get early() { const { asked, tape } = this.play; return !(asked || tape.paused || tape.place > 40) }

  /** Returns false for what is not meant for the replay. Only a key gives `again`: whether it is held down and repeats. */
  act(what: Action, again?: boolean): boolean {
    const { play } = this, { clips, paused } = play.tape, turn = TURNS[what], step = what === "stepBack" || what === "stepOn"
    if (what === "pause") return false
    // Someone still running does not mean to stop it or turn it.
    if (this.early && again !== undefined && (turn || step)) return true
    if (this.astray && again === undefined) return true
    if (turn) { play.turn(...turn); return true }
    if (again && !(paused && step) && what !== "rewind") return true
    if (what === "play") play.pauseReplay()
    else if (what === "rewind") { play.seek(0); play.pauseReplay(false) }
    else if (step) play.nudge(what === "stepBack" ? -2 : 2)
    else if (what === "save") void this.save()
    else if (what === "close") { play.endReplay(); if (this.alone) this.leave() }
    else if (this.alone) this.open((this.at + (what === "following" ? 1 : clips.length - 1)) % clips.length)
    this.draw()
    return true
  }

  /** Whether a control that has the focus keeps this key for itself. */
  keeps(e: KeyboardEvent) {
    const on = document.activeElement
    return on === this.range && /^(Arrow|Page|Home|End)/.test(e.key) || !!on?.matches("#repeat, [data-replay]") && (e.key === " " || e.key === "Enter")
  }

  private async save() {
    if (this.play.settle()) this.play.camera(1)
    const { clip, place } = this.play.tape, blob = await this.stage.picture()
    if (!blob) return
    const a = document.createElement("a"), url = URL.createObjectURL(blob)
    a.href = url; a.download = `bad2027-${clip!.score.join("-")}-${place}.png`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  draw() {
    const { play, alone } = this, { tape } = play, c = tape.clip
    this.bar.hidden = !c; $("#repeat").hidden = !play.canRepeat
    document.body.classList.toggle("is-stopped", !!c && tape.paused)
    if (!c) return
    $("#replay-note").textContent = (alone ? `${t("{0} of {1}", this.at + 1, tape.clips.length)}. ` : "") + t("{0}, {1} at {2} km/h after {3} shots", c.score.join(" : "), t(this.names[c.stroke]).toLowerCase(), Math.round(c.kmh), c.shots) + (c.trick ? `. ${t(c.trick)}` : "")
    for (const b of $$("[data-replay=previous],[data-replay=following]")) b.hidden = !alone || tape.clips.length < 2
    $("#replay-pause").textContent = t(tape.paused ? "Play" : "Pause")
    $("#replay-close").textContent = t(alone ? "Back" : "Skip"); $("#replay-close-key").innerHTML = capOf(alone ? "closeClips" : "close")
    this.range.max = String(tape.last)
  }
  // Follows the picture between presses.
  update() {
    const { tape } = this.play
    if (!tape.playing) return
    this.range.value = String(tape.place)
    this.range.style.setProperty("--done", `${100 * tape.place / tape.last}%`)
    if (tape.paused !== document.body.classList.contains("is-stopped")) this.draw()
    this.bar.classList.toggle("is-quiet", tape.paused && performance.now() - this.stirred > QUIET)
  }
}
