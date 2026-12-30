// An online match from the invitation to the end: the room, who sits opposite, and the two
// sides of the match kept the same. It asks main.ts to show things and plays through Play.
import { Duel } from "./net/duel"
import { Link, makeRoom } from "./net/link"
import { AWAY_MS, CODE, cleanName, type Peer, type ToPlayer } from "./net/protocol"
import type { Pick, Play } from "./play"
import { PLAYERS, RACKETS } from "./roster"
import { PHASE, Sim } from "./sim"

const QUIET = 700     // ms without a packet before the player is told
export const LATE = 90   // ms one way: up to here nearly every key is there before it matters

/** What to call the one in this seat. Names come from the other computer, so only ever show them as text. */
export const nameOf = (name: unknown, seat: number) => cleanName(name) || `Player ${seat + 1}`

export interface Lobby { code: string, host: boolean, peer: Peer | null, points: number, ready: boolean, rtt: number, own: number, direct: boolean, note: string }
export interface Shows {
  lobby(): void                                       // something in the room changed
  start(picks: [Pick, Pick], points: number): void    // the match is on; Play has it
  ended(): void                                       // it stopped before its end; `lobby.note` says why
  wait(text: string): void                            // the other side is silent, or "" when it is back
}

export class Online {
  readonly lobby: Lobby = { code: "", host: true, peer: null, points: 11, ready: false, rtt: 0, own: 0, direct: false, note: "" }
  private link: Link | null = null
  private duel: Duel | null = null
  private world: Sim | null = null
  private sure: Sim | null = null
  private build = ""
  private waiting = false
  private entry = 0         // goes up with every room entered, so an answer for an older one is ignored

  constructor(private play: Play, private wasm: string, private pick: () => Pick, private shows: Shows) {}

  get open() { return !!this.link }
  get playing() { return !!this.duel }

  /** Goes into a room, or makes one. */
  async enter(code = "") {
    this.leave()
    const mine = ++this.entry, l = this.lobby
    Object.assign(l, { code, host: true, peer: null, ready: false, rtt: 0, own: 0, direct: false, note: "" })
    this.shows.lobby()
    try {
      if (!this.world) {
        const bytes = await (await fetch(this.wasm)).arrayBuffer(), hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
        ;[this.world, this.sure] = [await Sim.from(bytes), await Sim.from(bytes)]
        // Both sides must run the same match, to the last bit.
        this.build = [...hash.slice(0, 8)].map(b => b.toString(16).padStart(2, "0")).join("")
      }
      if (!code) code = await makeRoom()
    } catch (err) { if (mine === this.entry) { l.note = (err as Error).message; this.shows.lobby() } return }
    if (mine !== this.entry) return
    l.code = code
    // The address leads back into the room after a reload, and is the invitation itself.
    history.replaceState(null, "", `#${code}`)
    this.link = new Link(code, this.build, {
      room: msg => this.hear(msg), packet: (data, now) => this.duel?.hear(data, now),
      closed: why => { this.link = null; this.stop(why); this.forget() },
    })
    this.shows.lobby()
  }
  /** Leaves the room for good. */
  leave() { this.entry++; this.link?.close(); this.link = null; this.duel = null; this.forget() }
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
      if (this.duel && !msg.playing) this.stop("The match ended while you were away.")
      // After a reload the match is still on over there, but its keys are gone here.
      if (!this.duel) { if (msg.playing) this.link?.say({ t: "done" }); this.tell() }
    } else if (msg.t === "peer") {
      l.peer = msg.peer; if (!l.host) l.points = msg.points
      if (!this.duel) this.shows.lobby()
    } else if (msg.t === "stop") { if (this.sure!.m.phase !== PHASE.OVER) this.stop("Your friend left the match. Nobody wins.") }
    else if (msg.t === "start") {
      const { seat, world } = { seat: l.host ? 0 : 1, world: this.world! }, picks = msg.picks.map((p, i) => ({ player: p.player, racket: p.racket, name: nameOf(p.name, i) })) as [Pick, Pick]
      if (picks.some(p => !Object.hasOwn(PLAYERS, p.player) || !Object.hasOwn(RACKETS, p.racket))) return this.stop("Your friend's player is not known here. Reload the page on both computers.")
      world.init({ seed: msg.seed, level: 0, style: 0, target: msg.points, need: 1 }); world.two()
      picks.forEach((p, i) => { world.player(i, PLAYERS[p.player]); world.racket(i, RACKETS[p.racket]) })
      l.ready = false; l.note = ""; this.waiting = false
      const duel = this.duel = new Duel(world, seat, msg.round, data => this.link?.send(data), performance.now())
      this.link!.playing = true
      if (seat) picks.reverse()
      this.play.online(picks, duel, this.sure!)
      this.shows.start(picks, msg.points)
    }
  }

  private stop(why: string) {
    const was = this.duel
    this.duel = null; if (this.link) this.link.playing = false
    this.lobby.note = why
    if (was) this.shows.ended(); else this.shows.lobby()
  }
  /** The match has been played to its end. */
  finish() { this.duel = null; if (this.link) { this.link.playing = false; this.link.say({ t: "done" }) } }

  /** Once a frame. */
  update() {
    const l = this.lobby, { link, duel } = this
    if (link && !duel) {
      const rtt = Math.ceil(link.rtt)
      if (rtt !== l.rtt || link.direct !== l.direct) { l.rtt = rtt; l.own = link.own; l.direct = link.direct; this.shows.lobby() }
    }
    if (!duel) return
    if (duel.split) { link?.say({ t: "done" }); return this.stop("The two computers no longer agree on the match. Reload the page on both.") }
    const quiet = performance.now() - duel.heardAt.ms
    if (quiet > AWAY_MS) { link?.say({ t: "done" }); return this.stop("The connection to your friend was lost. Nobody wins.") }
    if (quiet > QUIET !== this.waiting) { this.waiting = quiet > QUIET; this.shows.wait(this.waiting ? "Waiting for your friend…" : "") }
  }
}
