// The controls of a replay, by key and by mouse: stop it, go through it step by
// step, look around and save a picture.
import { $, $$, type Screen } from "./menu"
import type { Play } from "./play"
import type { Stroke } from "./sim"
import type { Stage } from "./stage"
import { t, type Key } from "./words"

const QUIET = 2000   // the controls leave a stopped picture after this many ms without the mouse
// What the keys turn, as a drag to the side, a drag up or down, and a wheel.
const TURNS: Record<string, [number, number, number]> = { ArrowLeft: [16, 0, 0], ArrowRight: [-16, 0, 0], ArrowUp: [0, 16, 0], ArrowDown: [0, -16, 0], Equal: [0, 0, -100], NumpadAdd: [0, 0, -100], Minus: [0, 0, 100], NumpadSubtract: [0, 0, 100] }

export class Replayer {
  private at = 0      // the highlight on screen
  private stirred = 0
  private bar = $("#replay")
  private range = $<HTMLInputElement>("#replay-at")

  constructor(private play: Play, private stage: Stage, private names: Record<Stroke, Key>, private screen: () => Screen, private leave: () => void) {
    for (const b of $$("[data-replay]")) b.onclick = () => this.act(b.dataset.replay!)
    $("#repeat").onclick = () => this.repeat()
    this.range.oninput = () => { play.pauseReplay(true); play.seek(Number(this.range.value)); this.draw() }
    // The picture itself: a click stops it, a drag turns it.
    const view = $("#view")
    let moved = 0
    view.onpointerdown = e => { if (play.tape.playing && !e.button) { moved = 0; view.setPointerCapture(e.pointerId) } }
    view.onpointermove = e => { if (view.hasPointerCapture(e.pointerId)) { moved += Math.abs(e.movementX) + Math.abs(e.movementY); if (moved > 4) play.turn(e.movementX, e.movementY, 0) } }
    view.onpointerup = e => { if (view.hasPointerCapture(e.pointerId) && moved <= 4) this.act("pause") }
    view.addEventListener("wheel", e => { if (play.tape.playing) play.turn(0, 0, e.deltaY) }, { passive: true })
    for (const kind of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(kind, () => { this.stirred = performance.now() }, { passive: true })
  }

  private get alone() { return this.screen() === "clips" }
  open(at = 0) { this.at = at; this.play.watch(this.play.tape.clips[at], true) }
  private repeat() { if (this.play.canRepeat) this.play.watch(this.play.tape.latest!, false) }

  private act(what: string) {
    const { play } = this, { clips } = play.tape
    if (what === "pause") play.pauseReplay()
    else if (what === "back") play.nudge(-2)
    else if (what === "on") play.nudge(2)
    else if (what === "save") void this.save()
    else if (what === "close") { play.endReplay(); if (this.alone) this.leave() }
    else if (this.alone) this.open((this.at + (what === "next" ? 1 : clips.length - 1)) % clips.length)
    this.draw()
  }

  // Returns true when the key was for the replay. A control that has the focus keeps the keys it knows.
  key(e: KeyboardEvent): boolean {
    if (e.metaKey || e.ctrlKey || e.altKey) return false
    const { play, alone } = this, on = document.activeElement
    if (on?.matches("#repeat, [data-replay]") && (e.code === "Space" || e.code === "Enter") || on === this.range && /^(Arrow|Page|Home|End)/.test(e.code)) return true
    if (!play.tape.playing) { if (e.code !== "KeyR" || this.screen() !== "hud" || !play.canRepeat) return false; e.preventDefault(); this.repeat(); return true }
    if (this.screen() === "pause") return false
    // Someone still running when a replay starts by itself does not mean to stop it or turn it.
    const { paused } = play.tape, step = play.asked || paused || play.tape.place > 40, keys: Record<string, string> = { KeyP: "pause", KeyF: "save", Space: alone ? "pause" : "close", ...(alone && { Escape: "close", Enter: "pause", KeyW: "prev", KeyS: "next" }), ...(step && { KeyA: "back", KeyD: "on" }) }
    if (e.code === "KeyR") { play.seek(0); play.pauseReplay(false); this.draw(); return true }
    const turn = step && TURNS[e.code], what = keys[e.code]
    if (turn) { e.preventDefault(); play.turn(...turn); return true }
    if (!what) return step && e.code !== "Escape"
    e.preventDefault()
    if (!e.repeat || paused && (what === "back" || what === "on")) this.act(what)
    return true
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
    $("#replay-note").textContent = (alone ? `${t("{0} of {1}", this.at + 1, tape.clips.length)}. ` : "") + t("{0}, {1} at {2} km/h after {3} shots", c.score.join(" : "), t(this.names[c.stroke]).toLowerCase(), Math.round(c.kmh), c.shots) + (c.feint ? `. ${t("Nice feint!")}` : "")
    for (const b of $$("[data-replay=prev],[data-replay=next]")) b.hidden = !alone || tape.clips.length < 2
    $("#replay-pause").textContent = t(tape.paused ? "Play" : "Pause")
    $("#replay-close").textContent = t(alone ? "Back" : "Skip"); $("#replay-close-key").textContent = alone ? "Esc" : "Space"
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
