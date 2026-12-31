// An online match from the invitation to the end: the room, who sits opposite, and the two
// sides of the match kept the same. It asks main.ts to show things and plays through Play.
import { Duel } from "./net/duel"
import { Link, makeRoom } from "./net/link"
import { AWAY_MS, CODE, WIRE, cleanName, type Peer, type ToPlayer } from "./net/protocol"
import type { Pick, Play } from "./play"
import { PLAYERS, RACKETS } from "./roster"
import { PHASE, Sim } from "./sim"
import { t } from "./words"

const QUIET = 700     // ms without a packet before the player is told
const PATIENCE = 120000  // ms one player may be away in a match, all times together
const READY = 2000       // ms to find the keys again after coming back
export const LATE = 90   // ms one way: up to here nearly every key is there before it matters

/** What to call the one in this seat. Names come from the other computer, so only ever show them as text. */
export const nameOf = (name: unknown, seat: number) => cleanName(name) || t("Player {0}", seat + 1)

export interface Lobby { code: string, host: boolean, peer: Peer | null, points: number, ready: boolean, rtt: number, own: number, direct: boolean, away: boolean, note: string }
export interface Shows {
  lobby(): void                                       // something in the room changed
  start(picks: [Pick, Pick], points: number): void    // the match is on; Play has it
  ended(): void                                       // it stopped before its end; `lobby.note` says why
  wait(text: string): void                            // the other side is silent, or "" when it is back
}

export class Online {
  readonly lobby: Lobby = { code: "", host: true, peer: null, points: 11, ready: false, rtt: 0, own: 0, direct: false, away: false, note: "" }
  private link: Link | null = null
  private duel: Duel | null = null
  private world: Sim | null = null
  private sure: Sim | null = null
  private build = ""
  waiting = ""      // what the player is told while the match stands still
  private gone = { since: 0, spent: 0 }   // the friend's time away: from when, and in this match before that
  private from = 0          // when this side plays on after one of the two was away
  private back = false      // it was the friend who came back last
  private entry = 0         // goes up with every room entered, so an answer for an older one is ignored

  constructor(private play: Play, private wasm: string, private pick: () => Pick, private shows: Shows) {
    document.addEventListener("visibilitychange", () => this.seen())
  }

  // A page out of sight gets no frames, and its timers hardly run, so it cannot play. Both
  // sides stand still meanwhile, and start again together a moment after it is back.
  private seen() {
    const { link, duel } = this, now = performance.now()
    link?.sayAway(document.hidden)
    if (!duel) return
    duel.held = true; this.from = document.hidden ? Infinity : now + READY; this.back = false
    if (!document.hidden) duel.heardAt.ms = now   // nothing could be counted while nobody looked
  }
  private friendAway(away: boolean) {
    const l = this.lobby, now = performance.now()
    if (away === l.away) return
    if (away) this.gone.since = now; else this.gone.spent += now - this.gone.since
    l.away = this.link!.resting = away
    if (!this.duel) return this.shows.lobby()
    this.duel.held = true
    if (!away) { this.duel.heardAt.ms = now; this.back = true; if (!document.hidden) this.from = now + READY }
  }

  get open() { return !!this.link }
  get playing() { return !!this.duel }
  /** Milliseconds to the friend and back during a match, 0 while unknown or silent. */
  get ping() { const d = this.duel; return d && performance.now() - d.heardAt.ms < QUIET ? Math.round(d.rtt) : 0 }

  /** Goes into a room, or makes one. */
  async enter(code = "") {
    this.leave()
    const mine = ++this.entry, l = this.lobby
    Object.assign(l, { code, host: true, peer: null, ready: false, rtt: 0, own: 0, direct: false, away: false, note: "" })
    this.shows.lobby()
    try {
      if (!this.world) {
        const bytes = await (await fetch(this.wasm)).arrayBuffer(), hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
        ;[this.world, this.sure] = [await Sim.from(bytes), await Sim.from(bytes)]
        // Both sides must run the same match, to the last bit.
        this.build = [...hash.slice(0, 8)].map(b => b.toString(16).padStart(2, "0")).join("") + `-${WIRE}`
      }
      if (!code) code = await makeRoom()
    } catch (err) { if (mine === this.entry) { l.note = (err as Error).message; this.shows.lobby() } return }
    if (mine !== this.entry) return
    l.code = code
    // The address leads back into the room after a reload, and is the invitation itself.
    history.replaceState(null, "", `#${code}`)
    this.link = new Link(code, this.build, {
      room: msg => this.hear(msg), packet: (data, now) => this.duel?.hear(data, now), away: away => this.friendAway(away),
      closed: why => { this.link = null; this.stop(why); this.forget() },
    })
    this.shows.lobby()
  }
  /** Leaves the room for good. */
  leave() { this.entry++; this.link?.close(); this.link = null; this.duel = null; this.waiting = ""; this.forget() }
  private forget() { Object.assign(this.lobby, { code: "", peer: null, ready: false }); if (CODE.test(location.hash.slice(1))) history.replaceState(null, "", location.pathname) }

  get invitation() { return `${location.origin}/#${this.lobby.code}` }
  tell(change: Partial<Lobby> = {}) {
    Object.assign(this.lobby, change)
    this.link?.say({ t: "pick", pick: this.pick(), points: this.lobby.points, ready: this.lobby.ready })
    this.shows.lobby()
  }

  private hear(msg: ToPlayer) {
    const l = this.lobby
    if (msg.t === "hello") {
      l.host = msg.seat === 0
      if (this.duel && !msg.playing) this.stop(t("The match ended while you were away."))
      this.link?.sayAway(document.hidden, true)   // word of a change on either side may have been lost with the connection
      // After a reload the match is still on over there, but its keys are gone here.
      if (!this.duel) { if (msg.playing) this.link?.say({ t: "done" }); this.tell() }
    } else if (msg.t === "peer") {
      if (!msg.peer) this.friendAway(false)
      // Their ten seconds to come back start here, however long they were quiet in another tab before.
      if (this.duel && l.peer?.here && msg.peer && !msg.peer.here) this.duel.heardAt.ms = performance.now()
      l.peer = msg.peer
      // Nobody is ready for points they have not seen, and a word sent just before may say so in the room.
      if (!l.host && l.points !== msg.points) { l.points = msg.points; if (!this.duel) return this.tell({ ready: false }) }
      if (!this.duel) this.shows.lobby()
    } else if (msg.t === "stop") { if (this.duel && this.sure!.m.phase !== PHASE.OVER) this.stop(t(this.from === Infinity ? "The match ended while you were away. Nobody wins." : "Your friend left the match. Nobody wins.")) }
    else if (msg.t === "start") {
      // It may have begun before word came that this side changed something. The room ignored that word, so it is sent again.
      const own = this.pick(), agreed = msg.picks[l.host ? 0 : 1]
      if (!l.ready || msg.points !== l.points || agreed.player !== own.player || agreed.racket !== own.racket) {
        this.link?.say({ t: "done" }); this.stop(t("The match was about to start as something changed. Press Ready again."))
        return this.tell({ ready: false })
      }
      l.ready = false
      const { seat, world } = { seat: l.host ? 0 : 1, world: this.world! }, picks = msg.picks.map((p, i) => ({ player: p.player, racket: p.racket, name: nameOf(p.name, i) })) as [Pick, Pick]
      if (picks.some(p => !Object.hasOwn(PLAYERS, p.player) || !Object.hasOwn(RACKETS, p.racket))) { this.link?.say({ t: "done" }); return this.stop(t("Your friend's player is not known here. Reload the page on both computers.")) }
      world.init({ seed: msg.seed, level: 0, style: 0, target: msg.points, need: 1 }); world.two()
      picks.forEach((p, i) => { world.player(i, PLAYERS[p.player]); world.racket(i, RACKETS[p.racket]) })
      l.note = ""; this.waiting = ""; this.gone = { since: performance.now(), spent: 0 }
      const duel = this.duel = new Duel(world, seat, msg.round, data => this.link?.send(data), performance.now())
      this.link!.playing = true
      duel.held = document.hidden || l.away; this.from = document.hidden ? Infinity : 0; this.back = false
      if (seat) picks.reverse()
      this.play.online(picks, duel, this.sure!)
      this.shows.start(picks, msg.points)
    }
  }

  private stop(why: string) {
    const was = this.duel
    this.duel = null; this.waiting = ""; if (this.link) this.link.playing = false
    this.lobby.note = why
    if (was) this.shows.ended(); else this.shows.lobby()
  }
  /** The match has been played to its end. */
  finish() { this.duel = null; this.waiting = ""; if (this.link) { this.link.playing = false; this.link.say({ t: "done" }) } }

  /** Once a frame. */
  update() {
    const l = this.lobby, { link, duel } = this
    if (link && !duel) {
      const rtt = Math.ceil(link.rtt)
      if (rtt !== l.rtt || link.direct !== l.direct) { l.rtt = rtt; l.own = link.own; l.direct = link.direct; this.shows.lobby() }
    }
    if (!duel) return
    if (duel.split) { link?.say({ t: "done" }); return this.stop(t("The two computers no longer agree on the match. Reload the page on both.")) }
    const now = performance.now(), quiet = now - duel.heardAt.ms, name = this.play.picks[1].name!
    // While they are away their silence is no news, unless the room has lost them too.
    const away = l.away && l.peer?.here !== false, left = PATIENCE - this.gone.spent - (l.away ? now - this.gone.since : 0)
    // Counted even when they are back already: this page may have been out of sight as well.
    if (left < 0 && this.sure!.m.phase !== PHASE.OVER) { link?.say({ t: "done" }); return this.stop(t("{0} was away for too long. Nobody wins.", name)) }
    if (!away && quiet > AWAY_MS) { link?.say({ t: "done" }); return this.stop(t("The connection to your friend was lost. Nobody wins.")) }
    if (duel.held && !l.away && now >= this.from) duel.held = false
    const s = Math.ceil(left / 1000), text = away ? t("{0} is in another window. Waiting {1}", name, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`)
      : duel.held && !l.away ? this.back ? t("{0} is back. Get ready…", name) : t("Get ready…") : quiet > QUIET ? t("Waiting for your friend…") : ""
    if (text !== this.waiting) this.shows.wait(this.waiting = text)
  }
}
