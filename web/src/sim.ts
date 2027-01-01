import type { PlayerInfo, RacketInfo, Style } from "./roster"

// Loads the Blood match and gives its fields names. The order must match
// `Match` in sim/src/main.blood; `load` checks the size.
const BODY = ["x", "y", "z", "vx", "vy", "vz"] as const
const PLAYER = ["x", "y", "z", "vx", "vy", "vz", "stroke", "t", "lead", "cx", "cy", "cz", "aim_x", "aim_z", "backhand", "quality", "hit",
  "button", "buffer", "slow", "prev", "think", "want_x", "want_z", "err", "leave",
  // `bh` is the rating, `backhand` the stroke being played. `stam` is what the bar shows, `tank` the most it can come back to, `stamina` the rating.
  "hold", "charge", "stam", "tank", "pull_x", "pull_z", "grade", "smash", "speed", "net", "defence", "bh", "guile", "stamina",
  // Feints: the button the body shows, for how long, how late it was changed, the same for the shot just hit, seconds on the wrong foot, and how little each button is believed.
  "show", "shown", "late", "trick", "fooled", "wary_k", "wary_j", "wary_l",
  // Which of SAVES is being played, and seconds until the body is up again after it.
  "save", "down", "fall_x", "fall_z", "brace", "height", "weight", "left",
  "power", "swing", "control", "touch", "forgive",
  // What the computer likes to do with this player: STYLES in roster.ts.
  "taste_smash", "taste_net", "taste_backhand", "taste_tempo", "taste_corners", "taste_feints", "taste_hold", "taste_guard"] as const
const MATCH = ["phase", "timer", "time", "server", "score0", "score1", "games0", "games1", "target", "need", "level", "seed", "hitter",
  "served", "rally", "hits", "nets", "lands", "whiffs", "last_stroke", "last_speed", "last_quality", "land_x", "land_z", "land_t",
  "land_in", "winner", "fastest", "longest", "plain",
  "cue", "mark_x", "mark_z", "chance", "habit_x", "habit_s", "habit_d", "habit_w", "duel", "spot_x", "spot_z", "side", "lock", "stale", "fit", "stray", "guard", "tell", "counter", "clean", "shot", "near",
  // 1 in a match between two people, then what the fields above say for the second one.
  "two", "far_cue", "far_mark_x", "far_mark_z", "far_chance", "far_spot_x", "far_spot_z", "far_side", "far_lock", "far_stale", "far_fit", "far_stray", "far_guard", "far_tell", "far_clean", "far_shot", "far_near", "far_fastest"] as const

export const NONE = "none"
export const STROKES = [NONE, "serveHigh", "serveShort", "clear", "drop", "smash", "drive", "net", "lift", "block", "kill", "chop"] as const
export type Stroke = (typeof STROKES)[number]
export const PHASE = { SERVE: 0, RALLY: 1, DEAD: 2, OVER: 3 } as const
export const LEAVE = 256
export const BREAK = 2.1   // seconds from a point to the next serve, as in main.blood
// How well the computer plays at each level of the menu: Rookie, Pro, Ace. This is the
// only way from a level to the number the match uses, for the game and for every check.
export const SKILL = [0.06, 0.17, 0.245] as const
// How tired a player is, 0 to 1, as in main.blood.
export const fatigue = (p: { stam: number }) => Math.max(0, 1 - p.stam / 0.7) ** 2
export const RING = 0.9  // radius of the ring to stand in, as in main.blood
export const STEP = 1 / 120
export const FLATS = 3, SMASHES = 4   // the feeds that are drills, as FEED_FLAT and FEED_SMASH in main.blood
/** Where a drill sends the shuttle, in the order of main.blood. */
export const PLACES = ["Mixed", "Left", "Right", "Middle", "Body", "Lines"] as const
export const RISE = 3   // so many in a row make the shuttles of a drill faster
/** Which of `PLACES` a drill uses, and its speed in m/s: at first, how much faster after every RISE in a row, and at most.
 * Smashes start at 209 km/h, in the air for as long as an ordinary smash of a match, and stop at 259: at that speed a quick
 * reaction still reaches nearly all of them. Drives go from 101 to 155 km/h: slow hands with a poor sense
 * of timing can answer the first, and of the last a good player nearly all. */
export const DRILLS = {
  [FLATS]: { places: [0, 1, 2, 4], from: 28, by: 3, most: 43 },
  [SMASHES]: { places: [0, 1, 2, 3, 4, 5], from: 58, by: 2, most: 72 },
}
export type DrillFeed = keyof typeof DRILLS
/** Speed of the next shuttle of a drill after so many in a row, m/s. */
export const pace = (run: number, feed: DrillFeed = SMASHES) => { const { from, by, most } = DRILLS[feed]; return Math.min(most, from + by * Math.floor(run / RISE)) }

type Rec<T extends readonly string[]> = { [K in T[number]]: number }
export type Body = Rec<typeof BODY>
export type PlayerState = Rec<typeof PLAYER>
export type MatchState = Rec<typeof MATCH>
/** The last resorts, in the order of main.blood. */
export const SAVES = ["", "dive", "legs", "behind"] as const
/** The key behind a player's next shot: 1 is K, 2 is J, 3 is L. Asked after every step, as a tap may be over within a frame. */
export const keyOf = (p: PlayerState, before: number) => p.hold || p.button || before
/** Whether the near player's last shot was let go on time and from the right place. A raised racket has nothing to time, so only one let go on time counts. */
export const isClean = (m: MatchState, me: PlayerState) => m.hitter === 0 && m.served < 0.5 && !(me.save > 0) && (m.clean === 0 ? m.guard < 0 : Math.abs(me.grade) <= m.clean && me.err <= 0.45)
/** Whether the machine is getting ready to smash, or to drive in its drill. The rally is on by then, but nobody has hit anything. */
export const winding = (p: PlayerState) => (p.button === SMASHES || p.button === FLATS && p.aim_z >= 0) && p.stroke > 0 && p.hit < 0.5
const cap = (m: MatchState) => m.target > 15 ? 30 : m.target + 4   // the point that ends a game whatever the lead
/** Whether one more point may end the match. */
export const atMatchPoint = (m: MatchState) => {
  const lead = Math.max(m.score0, m.score1)
  return lead >= m.target - 1 && m.score0 !== m.score1 || lead === cap(m) - 1
}
/** How dark the picture is, 0 to 1, round the cut from a point to the next serve. None before the first serve, nor after the last point. */
export const dip = (m: MatchState) => {
  const lead = Math.max(m.score0, m.score1), won = (lead >= m.target && Math.abs(m.score0 - m.score1) > 1 || lead >= cap(m)) && (m.winner ? m.games1 : m.games0) + 1 >= m.need
  return m.phase === PHASE.SERVE && m.hits > 0 ? Math.max(0, 1 - m.timer / 0.2) : m.phase === PHASE.DEAD && !won ? Math.max(0, 1 - (BREAK - m.timer) / 0.14) : 0
}
/** Whether the shuttle came down on a target of the practice court. The deep ones reach past the line, and out is out. */
export const onTarget = (m: MatchState, x: number, z: number) => m.land_in > 0.5 && Math.hypot(m.land_x - x, m.land_z - z) < 0.95

function view<T extends readonly string[]>(names: T, mem: () => Float64Array, base: number): Rec<T> {
  const o = {} as Rec<T>
  names.forEach((n, i) => Object.defineProperty(o, n, { get: () => mem()[base + i], enumerable: true }))
  return o
}

interface Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors?(): void
  blood_alloc(n: number, align: number): number
  sim_size(): number
  sim_init(p: number, seed: number, level: number, target: number, need: number): void
  sim_step(p: number, input: number): void
  sim_auto(p: number): void
  sim_player(p: number, i: number, smash: number, speed: number, net: number, defence: number, backhand: number, guile: number, stamina: number, height: number, weight: number, left: number): void
  sim_racket(p: number, i: number, power: number, swing: number, control: number, touch: number, forgive: number): void
  sim_style(p: number, i: number, smash: number, net: number, backhand: number, tempo: number, corners: number, feints: number, hold: number, guard: number): void
  sim_feed(p: number, input: number, kind: number, place: number, speed: number): void
  sim_two(p: number): void
  sim_versus(p: number, near: number, far: number): void
  sim_turn(p: number): void
  sim_may_serve(p: number): number
  sim_serve_x(p: number): number
  sim_serve_depth(p: number, stroke: number): number
  sim_serve_stray(p: number, stroke: number): number
}

// `level` is the place in SKILL, as the menu gives it.
export interface Settings { seed: number, level: number, target: number, need: number }

export class Sim {
  readonly shuttle: Body
  readonly players: [PlayerState, PlayerState]
  readonly m: MatchState
  private mem: Float64Array
  private readonly e: Exports
  private readonly ptr: number
  readonly size: number
  private constructor(e: Exports, ptr: number, size: number) {
    this.e = e
    this.ptr = ptr
    this.size = size
    this.mem = new Float64Array(e.memory.buffer, ptr, size)
    const get = () => this.raw()
    this.shuttle = view(BODY, get, 0)
    this.players = [view(PLAYER, get, 6), view(PLAYER, get, 6 + PLAYER.length)]
    this.m = view(MATCH, get, 6 + 2 * PLAYER.length)
  }
  static async load(url: string): Promise<Sim> { return Sim.from(await (await fetch(url)).arrayBuffer()) }
  static async from(bytes: ArrayBuffer): Promise<Sim> {
    const { instance } = await WebAssembly.instantiate(bytes, {})
    const e = instance.exports as unknown as Exports
    e.__wasm_call_ctors?.()
    const size = 6 + 2 * PLAYER.length + MATCH.length
    if (e.sim_size() !== size * 8) throw new Error(`Match layout changed: ${e.sim_size() / 8} fields in wasm, ${size} in sim.ts`)
    return new Sim(e, e.blood_alloc(size * 8, 16) >>> 0, size)
  }
  raw(): Float64Array {
    if (this.mem.buffer !== this.e.memory.buffer) this.mem = new Float64Array(this.e.memory.buffer, this.ptr, this.size)
    return this.mem
  }
  init(s: Settings) {
    const skill = SKILL[s.level]
    if (skill === undefined) throw new Error(`No level ${s.level}`)
    this.e.sim_init(this.ptr, s.seed, skill, s.target, s.need)
  }
  player(i: number, info: PlayerInfo) {
    const s = info.stats
    this.e.sim_player(this.ptr, i, s.smash, s.speed, s.net, s.defence, s.backhand, s.guile, s.stamina, info.height, info.weight, Number(info.hand === "left"))
  }
  racket(i: number, info: RacketInfo) {
    this.e.sim_racket(this.ptr, i, info.power, info.swing, info.control, info.touch, info.forgive)
  }
  /** How the computer plays the character. Never called for a person, for whom it would change nothing. */
  style(i: number, s: Style) {
    this.e.sim_style(this.ptr, i, s.smash ?? 0, s.net ?? 0, s.backhand ?? 0, s.tempo ?? 0, s.corners ?? 0, s.feints ?? 0, s.hold ?? 0, s.guard ?? 0)
  }
  step(input: number) { this.e.sim_step(this.ptr, input) }
  /** A step with the machine. `place`, one of `PLACES`, and `speed`, in m/s, are for its drills. */
  feed(input: number, kind: number, place = 0, speed = pace(0, kind === FLATS ? FLATS : SMASHES)) { this.e.sim_feed(this.ptr, input, kind, place, speed) }
  // A match between two people. `two` comes after `init`, before `player` and `racket`.
  two() { this.e.sim_two(this.ptr) }
  versus(near: number, far: number) { this.e.sim_versus(this.ptr, near, far) }
  turn() { this.e.sim_turn(this.ptr) }
  auto() { this.e.sim_auto(this.ptr) }
  /** Whether the near player may serve now. */
  get serving() { return this.e.sim_may_serve(this.ptr) > 0 }
  /** Where the near player's serve would land as it is aimed now, and how far it may stray each way. */
  serve(stroke: "serveShort" | "serveHigh") {
    const st = STROKES.indexOf(stroke)
    return { x: this.e.sim_serve_x(this.ptr), z: -this.e.sim_serve_depth(this.ptr, st), stray: this.e.sim_serve_stray(this.ptr, st) }
  }
  save(into: Float64Array) { into.set(this.raw()) }
  restore(from: Float64Array) { this.raw().set(from) }
}
