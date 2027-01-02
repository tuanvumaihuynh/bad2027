// One session on court: a match against the computer or a friend, or practice against
// the shuttle machine. It steps the simulation, draws it and reports what happened.
import * as THREE from "three"
import { ownScene, sceneFor, type Athlete } from "./athlete"
import type { Sound } from "./audio"
import { Burst } from "./burst"
import type { Cast } from "./cast"
import { own, type Source } from "./input"
import { Machine } from "./machine"
import { Bars, END, Marks, SIDE } from "./marks"
import { Drill, type Result } from "./drill"
import type { Duel } from "./net/duel"
import { Fresh } from "./net/fresh"
import { DELAY } from "./net/rollback"
import { PLAYERS, RACKETS, STYLES, type PlayerId, type RacketId } from "./roster"
import { Run } from "./run"
import { HELD, Shuttle } from "./shuttle"
import { atMatchPoint, dip, FLATS, isClean, keyOf, onTarget, PHASE, Sim, SMASHES, STEP, STROKES, type PlayerState, type Stroke } from "./sim"
import type { Stage } from "./stage"
import { Streak } from "./streak"
import { Tape, type Clip } from "./tape"
import { View } from "./view"
import { Taunt } from "./taunt"
import { t, type Key } from "./words"

export interface Pick { player: PlayerId, racket: RacketId, name?: string }   // `name` is what a person calls themselves, online only
export type Tone = "" | "good" | "bad"
export interface Hooks {
  say(text: string, tone: Tone, small: boolean): void
  speed(kmh: number, mine: boolean): void
  board(): void
  over(): void
  replay(): void   // a replay began or ended
}
export const FEEDS = ["Mixed", "High", "Short", "Flat", "Smash", "Backhand"] as const, SPEEDS = [1, 0.75, 0.5]
const FEATS: Key[] = ["What a dive!", "Between the legs!", "Behind the back!"]
const BIG = ["smash", "clear", "kill", "chop"]
const FLAT: Stroke[] = ["smash", "kill", "drive"]
const MOCKS = 0.25   // how often the computer dances after a fine point of its own
const BEAT = 1.05   // seconds between two beats of the heart

export class Play {
  readonly m: Sim["m"]
  readonly me: Sim["players"][0]
  mode: "demo" | "match" | "practice" | "online" = "demo"
  picks: [Pick, Pick] = [{ player: "wey", racket: "voltrix" }, { player: "dang", racket: "ninety" }]
  feed = 0
  pace = 0
  by = 0                      // the key that gave my last shot, in practice
  private key = 0
  timed = false               // my last shot was let go on time and from the right place
  private run = new Run()
  private row = 0             // such shots in a row, up to the last one drawn
  private beat = 0
  readonly score = { shots: 0, on: 0, streak: 0, best: 0 }
  readonly drills: Partial<Record<number, Drill>> = { [FLATS]: new Drill(FLATS), [SMASHES]: new Drill(SMASHES) }   // by their place in FEEDS
  athletes!: [Athlete, Athlete]
  private layer = new THREE.Group()   // everything but the players and the hall
  private shuttle: Shuttle
  private burst: Burst
  private streaks: Streak[]
  private marks: Marks
  private bars: Bars
  private machine: Machine
  readonly tape: Tape
  private acc = 0
  private slow = 0
  private replayed = true
  private good = false        // the last point was won by a fine shot
  private fooled = -1         // the hit with which the rival was last sent the wrong way
  private rescued = -1        // the hit with which I last saved a shuttle that was out of reach, and how
  private feat = 0
  private snap = false        // the camera cuts back to the match instead of travelling
  private held = false        // the replay waits at its end instead of returning to the match
  private duel: Duel | null = null
  // What is certain. Online the picture runs ahead on a guess, so points are called from here.
  private sure: Sim
  private fresh = new Fresh()
  private want = -1           // the step of the replay to go to
  private look = { yaw: 0, pitch: 0, zoom: 1 }
  private drawn = 0
  private time = 0            // of the match in the last frame, and for how long it has stood still
  private stalled = 0
  private taunt = new Taunt()  // mine
  private mocked = false      // the computer has won a fine point, and dances until the next serve
  private seen = { lands: 0, phase: -1, serve: true, swing: [0, 0], locked: false, mine: false }

  constructor(private sim: Sim, private stage: Stage, private cast: Cast, private sound: Sound, private input: Source, private hooks: Hooks) {
    this.m = sim.m; this.me = sim.players[0]; this.sure = sim
    const s = this.layer; stage.scene.add(s)
    this.shuttle = new Shuttle(s); this.burst = new Burst(s); this.streaks = [new Streak(s), new Streak(s)]
    this.marks = new Marks(s); this.bars = new Bars(s); this.machine = new Machine(s); this.tape = new Tape(sim)
  }

  /** My own serve is up to me now. */
  get serving() { return this.m.phase === PHASE.SERVE && this.m.server === 0 && this.me.stroke === 0 }
  /** The match both are sure of: the score and the end come from here. */
  get told() { return this.sure.m }

  start(mode: "demo" | "match" | "practice", picks: [Pick, Pick], level = 1, target = 21) {
    this.sim.init({ seed: 1 + Math.floor(Math.random() * 2e9), level, target, need: mode === "demo" ? 9 : 1 })
    picks.forEach((p, i) => { this.sim.player(i as 0 | 1, PLAYERS[p.player]); this.sim.racket(i as 0 | 1, RACKETS[p.racket]); if (mode === "demo" || mode === "match" && i) this.sim.style(i, STYLES[p.player] ?? {}) })
    this.duel = null; this.sure = this.sim
    this.begin(mode, picks)
  }
  // A match against a friend. `duel` runs it, and `sim` only holds the picture.
  online(picks: [Pick, Pick], duel: Duel, sure: Sim) {
    this.duel = duel; this.sure = sure
    duel.show(this.sim); duel.showSure(sure)
    this.begin("online", picks)
  }
  private begin(mode: Play["mode"], picks: [Pick, Pick]) {
    this.mode = mode; this.picks = picks; this.layer.visible = true
    this.athletes = [this.cast.get(picks[0].player, 0, picks[0].racket), this.cast.get(picks[1].player, 1, picks[1].racket)]
    this.cast.show(...(mode === "practice" ? [this.athletes[0]] : this.athletes))
    this.machine.root.visible = mode === "practice"; this.shuttle.arrow.value = Number(mode !== "demo")
    this.seen = { lands: 0, phase: -1, serve: true, swing: [0, 0], locked: false, mine: false }; this.fresh = new Fresh()
    this.taunt = new Taunt(); this.mocked = false
    this.acc = this.slow = this.drawn = this.row = this.stage.punch = 0; this.run = new Run(); this.replayed = true
    Object.assign(this.score, { shots: 0, on: 0, streak: 0, best: 0 }); for (const d of Object.values(this.drills)) this.drills[d!.feed] = new Drill(d!.feed, d!.place)
    this.tape.clear(); this.fooled = this.rescued = -1; this.seat(); this.marks.hide(); this.marks.landed.visible = this.marks.target.visible = false
    if (mode === "practice") { this.sim.feed(0, this.feed); this.newTarget([1.5, 4.4, 5.9]); this.aims() }
    this.place(); this.input.clear(); this.hooks.replay()
  }
  // Clears the court for a menu that shows players of its own.
  leave() { this.layer.visible = false; this.tape.stop(true); this.seat(); this.cast.show(); this.hooks.replay() }
  // Nobody sits between the camera of a replay and the play. Everyone is back when it ends.
  private seat(umpire = true, judge = true) { this.stage.arena.umpire.visible = umpire; this.stage.arena.judge.visible = judge }
  // From the walk-on to the court: the view cuts to both on their marks.
  take() { this.place(); this.draw(STEP, 0, true); this.snap = true; this.camera(STEP); this.input.clear() }
  // Brings it back after such a menu.
  resume() { if (!this.layer.visible) { this.layer.visible = true; this.cast.show(...this.athletes); this.place() } }
  private place() { this.sim.players.forEach((p, i) => { const a = this.athletes[i], danced = i ? 0 : this.tape.dancing; if (this.m.phase === PHASE.SERVE) a.arrive(p, sceneFor(this.sim, i as 0 | 1), danced); else a.place(p.x, p.z, danced) }); this.shuttle.reset(this.sim.shuttle, true); this.shuttle.shine(this.golden); this.burst.clear(); this.streaks.forEach(s => s.clear()) }

  // ---- Replays ----
  watch(clip: Clip, hold: boolean) {
    this.tape.play(clip); this.held = hold; this.want = 0; this.look = { yaw: 0, pitch: 0, zoom: 1 }
    this.place(); this.drawn = this.m.hits; this.hooks.replay()
  }
  // The last point can be seen again until the next rally starts.
  get canRepeat() { return this.mode === "match" && !this.tape.playing && !!this.tape.latest && this.replayed && (this.m.phase === PHASE.DEAD || this.m.phase === PHASE.SERVE) }
  endReplay() { this.tape.stop(); this.seat(); this.snap = true; this.place(); this.drawn = this.m.hits; this.input.clear(); this.hooks.replay() }
  // Someone who stops the picture wants to look at it, so it no longer runs off by itself.
  pauseReplay(on = !this.tape.paused) {
    if (!on && this.tape.place >= this.tape.last) this.seek(0)
    this.tape.paused = on; this.held ||= on
  }
  seek(step: number) { this.want = Math.max(0, Math.min(this.tape.last, Math.round(step))) }
  nudge(by: number) { this.pauseReplay(true); this.seek((this.want < 0 ? this.tape.place : this.want) + by) }
  turn(dx: number, dy: number, wheel: number) {
    const l = this.look
    l.yaw -= dx * 0.006; l.pitch = Math.max(-0.35, Math.min(1.2, l.pitch + dy * 0.005)); l.zoom = Math.max(0.35, Math.min(2.2, l.zoom * Math.exp(wheel * 0.001)))
  }
  // Draws the step last asked for, if the picture is not there yet.
  settle(): boolean { if (this.want < 0) return false; this.jump(this.want); this.want = -1; return true }
  // Players carry their movement from step to step, so a jump starts a little earlier and runs up to its step.
  private jump(to: number) {
    const { tape } = this, from = Math.max(0, to - 90)
    tape.show(from); this.place(); this.drawn = this.m.hits
    for (let i = from; i <= to; i++) { tape.show(i); this.draw(STEP, 0, false) }
  }

  // Short, middle and deep targets suit the drop, the smash and the clear.
  private depths: number[] = []
  newTarget(depths = this.depths) {
    this.depths = depths   // the ones after it lie as deep
    const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]
    this.marks.target.position.set(pick([-1.75, 0, 1.75]), 0.014, -pick(depths)); this.marks.target.visible = true
  }

  /** The drill that is on, if the machine does not just feed. */
  get drill() { return this.drills[this.feed] }
  /** Sets what the machine sends. A drill chosen again goes to the next place. */
  choose(feed: number) {
    if (this.feed === feed) this.drill?.turn()
    this.feed = feed; this.aims()
  }
  // In a drill any good return that lands in counts, so there is nothing to aim at.
  private aims() { this.marks.target.visible = !this.drill }

  hideTarget() { this.marks.target.visible = false }

  // Says which line the shot missed, and by how much.
  private verdict(): string {
    const m = this.told, near = m.hitter === 0 ? -m.land_z : m.land_z
    if (near < 0.3) return t("Into the net")
    if (m.served > 0.5) return t("Service fault")
    const wide = Math.abs(m.land_x) - SIDE, long = near - END, cm = (v: number) => Math.max(1, Math.round(v * 100))
    return wide > long ? t("Out, {0} cm wide", cm(wide)) : t("Out, {0} cm long", cm(long))
  }

  // A feint is worth the point when the rival never got to it, or only got it back to be put away.
  private get sold() { const m = this.told; return m.winner === 0 && this.fooled >= 0 && m.hits - this.fooled <= 2 }
  // A save is weak, so the point it leads to takes another shot or two.
  private get back() { const m = this.told; return m.winner === 0 && this.rescued >= 0 && m.hits - this.rescued <= 4 }
  private get trick() { return this.sold ? "Nice feint!" : this.back ? FEATS[this.feat] : "" }
  private praise(what: Key) { return this.row > 1 ? `${t(what)} ×${this.row}` : t(what) }
  private get golden() { return this.mode !== "demo" && this.m.phase === PHASE.RALLY && isClean(this.m, this.me) }

  private struck() {
    const m = this.m, me = this.me, s = this.sim.shuttle, st = STROKES[m.last_stroke], mine = m.hitter === 0, hard = st === "smash" || st === "kill", practice = this.mode === "practice"
    this.shuttle.reset(s); this.run.strike(m, me)
    if (practice && !mine) { this.sound.launch(m.last_speed, s.x); this.machine.fire(); this.marks.landed.visible = false }
    else {
      this.sound.hit(st, m.last_speed, m.last_quality, s.x, !mine)
      // A touch of hit-stop: the harder the hit, the longer it holds. A smash gets hardly any: it has to look as fast as it is.
      this.slow = hard ? 0.015 : Math.min(0.06, 0.008 + m.last_speed * 0.0008)
      if (hard && !practice) this.stage.shake = mine ? 0.55 : 0.35
      // A hard smash that comes back makes the hall gasp.
      if (this.run.answers(m.hits) > 45 && !practice) this.sound.gasp(Math.min(1, 0.35 + m.rally / 24), true)
    }
    if (mine && this.mode !== "demo" && m.served < 0.5) {
      // Only the computer can be sent the wrong way. A friend sees it with their own eyes.
      if (this.mode === "match" && this.sim.players[1].fooled > 0) this.fooled = m.hits
      if (me.save > 0) { this.rescued = m.hits; this.feat = me.save - 1; if (!practice) this.sound.gasp(0.6, true) }
      this.timed = isClean(m, me); this.row = this.run.upTo(m.hits)
      if (this.timed) { this.sound.sweet(st, s.x, this.row); if (!hard) this.slow *= 1.5; this.stage.punch = hard ? 1.6 : 0.5 }
    }
    if (st === "smash" && this.mode !== "demo" && (mine || !practice)) this.hooks.speed(m.last_speed * 3.6, mine)
    // How a shot was hit is told in practice only. In a match a clean one is heard and felt, and nothing covers the court.
    if (mine && practice && m.served < 0.5) {
      const late = me.grade, stood = me.err > 0.45, back = me.backhand > 0.5, ms = Math.round(Math.abs(late) * 1000)
      const off = Math.abs(late) > m.clean ? t(late > 0 ? "Late by {0} ms" : "Early by {0} ms", ms) + (back ? `, ${t("backhand")}` : "") : ""
      // Nothing to time: a raised racket blocked by itself. Only one let go on time is praised.
      if (me.save > 0) this.hooks.say(t(FEATS[this.feat]), "good", true)
      else if (m.clean === 0) this.hooks.say(m.guard < 0 ? this.praise("Perfect block") : t(stood ? "Stretched" : "Block"), m.guard < 0 ? "good" : stood ? "bad" : "", true)
      else if (off || stood) this.hooks.say(off ? off + (stood ? `, ${t("badly placed")}` : "") : t("Badly placed"), "bad", true)
      else this.hooks.say(this.praise(back ? "Perfect backhand" : "Perfect"), "good", true)
    }
    if (mine) { this.by = this.key; this.key = 0 }
    this.seen.mine = mine
  }

  // What to say about a shuttle of a drill: how long the run is, or what ended it.
  private drilled(feed: number, { flaw, run, faster }: Result): [string, Tone, boolean] {
    const flat = feed === FLATS
    if (flaw) { const why = flaw === "out" ? this.verdict() : t(flaw === "high" ? "Too high" : flaw === "late" ? "Let go too late" : flaw === "stroke" ? "Not a drive" : flat ? "Not driven back" : "Not saved"); return [run > 1 ? `${why}, ${t("after {0} in a row", run)}` : why, "bad", true] }
    const what = t(flat ? "Driven back" : "Saved"), said = run > 1 ? `${what} ×${run}` : what
    return [faster ? `${said}, ${t("faster")}` : said, "good", true]
  }

  private landed() {
    const m = this.told, s = this.sure.shuttle
    this.sound.land(Math.hypot(s.vx, s.vy, s.vz), s.x)
    if (this.mode === "practice") {
      const { score, seen } = this, { position: at, visible } = this.marks.target, machine = this.sim.players[1], result = this.drills[machine.button]?.landed(m, machine)
      if (result) this.hooks.say(...this.drilled(machine.button, result))
      else {
        const on = visible && seen.mine && onTarget(m, at.x, at.z)
        // Without a target there is nothing to score, but the user still hears why a shot failed.
        if (visible) { score.shots++; score.streak = on ? score.streak + 1 : 0 }
        if (on) { score.on++; score.best = Math.max(score.best, score.streak); this.hooks.say(t("On target"), "good", true); this.newTarget() }
        else if (seen.mine && !m.land_in) this.hooks.say(this.verdict(), "bad", true)
      }
      if (seen.mine) { this.marks.landed.position.set(m.land_x, 0.016, m.land_z); this.marks.landed.visible = true }
      seen.mine = false
      this.hooks.board()
      return
    }
    const st = STROKES[m.last_stroke], worth = m.winner === m.hitter && m.land_in > 0.5 && (["smash", "kill", "chop"].includes(st) || m.rally >= 14) || this.mode === "match" && !!this.trick
    // The longer the rally, the longer the applause. A long one lost to a mistake gets a sigh first.
    if (m.rally >= 8 && m.winner !== m.hitter) this.sound.gasp(0.8, false)
    this.sound.cheer(worth ? 1 : Math.min(1, 0.4 + m.rally / 20))
    this.replayed = this.mode !== "match"; this.good = worth
    if (this.mode === "match" && worth && m.winner === 1) this.mocked = Math.random() < MOCKS
    if (this.mode !== "demo") { this.hooks.board(); this.hooks.say(m.land_in ? t("In") : this.verdict(), m.winner === 0 ? "good" : "bad", false) }
  }

  private events() {
    const m = this.m, seen = this.seen, sim = this.sim, active = this.mode === "practice" ? 1 : 2, serve = m.phase === PHASE.SERVE
    // The next serve is set up while the picture is dark.
    if (serve && !seen.serve) { this.taunt.stop(); this.mocked = false; this.place(); this.snap = this.mode !== "demo" }
    seen.serve = serve
    for (let i = 0; i < active; i++) {
      const p = sim.players[i], free = p.stroke === 0 || p.hit === 1
      if (!free && !seen.swing[i] && p.lead - p.t < 0.07) { seen.swing[i] = 1; this.sound.swish(BIG.includes(STROKES[p.stroke]) ? 1 : 0.3, p.x) }
      if (free) seen.swing[i] = 0
    }
    // Going back and playing forward again passes the same moment twice, and it is heard once.
    const fresh = this.fresh.of(sim), is = (what: string) => fresh.some(k => k.startsWith(what))
    this.run.settle(this.sure.m, this.sure.players[0])
    if (is("hit")) this.struck()
    if (is("net")) { this.sound.net(sim.shuttle.vy > 0, sim.shuttle.x); this.stage.arena.shakeNet(sim.shuttle.x, 0.10) }
    if (is("whiff")) { this.sound.swish(0.6, this.me.x); if (this.mode === "practice" && m.hitter === 1) this.hooks.say(t("Missed"), "bad", true) }
    this.points()
    const locked = this.mode !== "demo" && m.lock > 0.5 && this.me.hold > 0
    if (locked && !seen.locked) this.sound.click()
    seen.locked = locked
  }

  // The rules' side of what happened: the shuttle is down, a point, the match.
  private points() {
    const m = this.told, seen = this.seen
    if (m.lands !== seen.lands) { seen.lands = m.lands; this.landed() }
    if (m.phase !== seen.phase && this.mode !== "practice") {
      if (seen.phase === PHASE.DEAD && m.phase === PHASE.SERVE && this.mode !== "demo") {
        this.tape.begin(); this.fooled = this.rescued = -1
        this.hooks.board()
        if (atMatchPoint(m)) this.hooks.say(t("Match point"), "", true)
      }
      if (m.phase === PHASE.OVER) { this.sound.cheer(1); if (this.mode === "demo") this.start("demo", this.picks); else { this.hooks.over(); this.hooks.replay() } }
      if (m.phase === PHASE.RALLY) { this.tape.served(); if (this.tape.latest) { this.tape.latest = null; this.hooks.replay() } }
      seen.phase = m.phase
    }
  }

  /** One point may end the match, and it has not been played yet. */
  get tense() { const m = this.told; return (this.mode === "match" || this.mode === "online") && (m.phase === PHASE.SERVE || m.phase === PHASE.RALLY) && !this.tape.playing && atMatchPoint(m) }
  // Before the point that may end the match only your own heart is heard.
  private feel(dt: number) {
    const { tense } = this
    this.beat = tense ? this.beat - dt : 0.4
    if (this.beat <= 0) { this.beat += BEAT; this.sound.heart() }
  }

  // Draws one frame. `live` is false while a menu covers the match.
  frame(real: number, live: boolean) {
    if (this.duel) return this.together(real, live)
    let dt = this.mode === "practice" ? real * SPEEDS[this.pace] : real, ahead = 0
    if (this.slow > 0) { this.slow -= real; dt *= 0.12 }
    const { sim, m, tape } = this
    if (tape.playing) {
      if (this.settle() || tape.paused) return
      ahead = tape.step(dt); dt *= tape.rate
      if (ahead < 0) { if (this.held) tape.paused = true; else this.endReplay(); ahead = 0 }
    }
    else {
      this.acc += dt
      while (this.acc >= STEP) {
        this.acc -= STEP
        const keys = live ? this.hands(this.input.take(() => own(sim)), this.me) : 0
        if (this.mode === "demo") sim.auto(); else if (this.mode === "practice") { sim.feed(keys, this.feed, this.drill?.place, this.drill?.speed); this.drills[sim.players[1].button]?.watch(m, this.me); this.key = keyOf(this.me, this.key) } else sim.step(keys)
        if (this.mode === "match") tape.record()
        this.events()
        if (this.slow > 0) { this.acc = 0; break }
      }
      if (this.mode === "match" && !this.replayed && (m.phase === PHASE.DEAD || m.phase === PHASE.OVER) && m.timer > 0.85) {
        this.replayed = true; tape.cut(this.good, this.trick); this.hooks.replay()
      }
      ahead = this.acc
    }
    if (dt <= 0) return
    this.draw(dt, ahead, live)
    if (!tape.playing) this.tread()
    this.feel(dt)
    this.stage.arena.update(dt)
  }

  // What is held, with the dance it may ask for. Nobody dances on the practice court.
  private hands(keys: number, me: PlayerState) { return this.mode === "practice" ? keys : this.taunt.hold(keys, me) }

  // A frame against a friend. Nothing here may slow the match down or stop it.
  private together(real: number, live: boolean) {
    const { duel, sim } = this
    this.slow = 0
    duel!.tick(performance.now(), real, () => live ? this.hands(this.input.take(() => duel!.own, DELAY), duel!.own.me) : this.hands(0, duel!.own.me))
    duel!.show(sim); duel!.showSure(this.sure)
    this.events()
    this.draw(real, duel!.ahead, live)
    this.tread()
    this.feel(real)
    this.stage.arena.update(real)
  }

  // The shoes that came down in this frame. Frames drawn unseen, to run up to a moment, are not heard.
  private tread() { this.athletes.forEach((a, i) => { for (const f of a.falls) this.sound.step(f.x, f.force, f.grip, i === 1) }) }

  private draw(dt: number, ahead: number, live: boolean) {
    const { sim, m, tape } = this
    const rally = m.phase === PHASE.RALLY, me = this.me
    this.athletes.forEach((a, n) => {
      if (n && this.mode === "practice") return
      const i = n as 0 | 1, sc = this.mode === "demo" || i && !this.duel ? sceneFor(sim, i) : ownScene(sim, i)
      if (i && this.mocked && !tape.playing) sc.taunt = true
      // The machine winds up while the last shuttle still lies on the floor.
      if (this.mode === "practice" && sim.players[1].stroke > 0) sc.opponentContact = sim.players[1].t - sim.players[1].lead
      a.update(dt, sim.players[i], sc, ahead)
      this.streaks[i].update(dt, a, sim.players[i])
    })
    this.stage.arena.tread(this.mode === "practice" ? [this.athletes[0]] : this.athletes)
    if (this.mode === "practice") this.machine.update(dt, sim.players[1])
    // Only a replay is slow and near enough to show the shuttle turn over.
    const by = sim.players[m.hitter], flips = tape.playing && by.stroke > 0 && by.hit > 0.5
    const carried = m.phase === PHASE.SERVE ? this.athletes[m.server].carried : null, at = carried?.at ?? sim.shuttle
    this.shuttle.update(dt, { ...sim.shuttle, x: at.x, y: at.y, z: at.z }, rally && !tape.playing ? ahead : 0, rally, m.phase === PHASE.SERVE && this.mode !== "practice" ? carried?.cork ?? HELD : null, this.stage.camera, !tape.playing, { n: m.hits, since: flips ? by.t - by.lead + ahead : Infinity, speed: m.last_speed, attack: m.served < 0.5 && FLAT.includes(STROKES[m.last_stroke]) })
    if (tape.playing || this.mode === "demo") this.marks.hide(); else { this.marks.update(dt, m, me, rally && live); this.marks.serve(sim, live, this.input.serving) }
    this.bars.update(sim.players, this.shuttle.group.position, this.mode === "practice" ? 1 : 2, !tape.playing && this.mode !== "demo" && m.phase !== PHASE.OVER, this.stage.renderer.getPixelRatio())
    if (m.hits !== this.drawn) {
      this.drawn = m.hits
      const h = sim.players[m.hitter], b = sim.shuttle, clean = this.golden
      this.shuttle.shine(clean)
      if (rally && h.hit > 0.5 && h.t - h.lead < 0.03 && !(this.mode === "practice" && m.hitter === 1)) this.burst.fire(h.cx, h.cy, h.cz, b.vx, b.vy, b.vz, m.last_speed, clean)
    }
    this.burst.update(dt, this.stage.camera)
    // A match that waits for a friend does not wait in the dark.
    this.stalled = m.time === this.time ? this.stalled + dt : 0; this.time = m.time
    if (!tape.playing && this.stalled < 0.1) this.stage.dip = dip(m)
  }

  private tag = new THREE.Vector3()
  /** Where a player's name goes on the screen, in pixels: under their stamina bar. Null when that is not shown. */
  below(i: 0 | 1) {
    const p = this.sim.players[i], v = this.tag.set(p.x, 0, p.z).project(this.stage.camera)
    return this.m.phase === PHASE.OVER ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight - this.bars.shift(i) }
  }

  /** The shot being held, and where to say so: over my head, or beside my knees at `low`, in pixels. Null when nothing is held. */
  get loading() {
    const { m, me } = this, swing = me.stroke > 0 && me.hit === 0
    // A shuttle out of reach has no stroke to name.
    const on = swing || m.cue < 8 && (me.hold > 0 || me.buffer > 0)
    if (!on || this.mode === "demo" || this.tape.playing || m.phase !== PHASE.RALLY) return null
    const stroke = STROKES[swing ? me.stroke : m.shot], px = (v: THREE.Vector3) => ({ x: (v.project(this.stage.camera).x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight })
    // A drive that meets an attack or another drive sends its speed back.
    const counter = stroke === "drive" && (m.tell > 0.5 || FLAT.includes(STROKES[m.last_stroke]))
    return { stroke, save: swing ? Math.max(0, me.save) : 0, counter, back: me.backhand > 0.5, load: me.charge, at: px(this.tag.set(me.x, me.y + 2.35, me.z)), low: px(this.tag.set(me.x, 0.6, me.z)), shuttle: px(this.tag.copy(this.shuttle.group.position)) }
  }

  private eye = new THREE.Vector3()
  private at = new THREE.Vector3()
  private ball = new THREE.Spherical()
  private view = new View()
  // The match camera, and the view of a replay from the side: the whole court first, then low and near for the last two hits.
  camera(real: number) {
    const s = this.sim.shuttle, me = this.me, st = this.stage, t = this.tape
    if (t.clip) {
      const { yaw, pitch, zoom } = this.look, own = yaw !== 0 || pitch !== 0 || zoom !== 1
      // Low enough to keep the players clear of the controls while the shuttle is high.
      const mix = (far: number, near: number) => far + (near - far) * t.near
      this.at.set(0, mix(1.9 + Math.max(0, s.y - 4) * 0.25, 0.75 + Math.min(s.y, 4.5) * 0.2), s.z * mix(0.12, 0.86))
      this.ball.setFromVector3(this.eye.set(t.clip.side * mix(11 + st.back * 0.6, 5.6), mix(2.9, 1.3), mix(0.6, 1.6 + s.z * 0.35)).sub(this.at))
      this.ball.theta += yaw; this.ball.phi = Math.max(0.12, this.ball.phi - pitch); this.ball.radius *= zoom
      this.eye.setFromSpherical(this.ball).add(this.at); this.eye.y = Math.max(0.2, this.eye.y)
      this.seat(!own && t.clip.side < 0, !own && t.clip.side > 0)
      st.frame(real, this.eye, this.at, 46, t.fresh ? 1e3 : own ? 16 : 7)
      return
    }
    this.view.aim(real, this.m, s, me, st.back, this.snap)
    st.frame(real, this.view.eye, this.view.at, 36, this.snap ? 1e3 : 5, this.tense && s.y < 3.2 ? 2 : 0)
    this.snap = false
  }
}
