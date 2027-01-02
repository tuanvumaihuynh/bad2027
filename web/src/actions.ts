import type { Key } from "./words"

// Everything a player can do, and with which key or button. The game, the menus and the texts speak of actions only:
// no other file knows a key or the name of a button.

/** What can be done on court, as the bits that one step of the simulation reads. Online, these are what is sent. */
export const BITS = { left: 1, right: 2, up: 4, down: 8, clear: 16, drop: 32, smash: 64, jump: 128, leave: 256, taunt: 16384 } as const
export type Move = keyof typeof BITS
/** Controls that run and aim at once set this, and their aim has the bits of the directions times `AIM`.
 * Keys do both with one set of directions, by the rule in `steering` of main.blood. */
export const APART = 8192, AIM = 512

// By the place of a key, not its letter. The first key of an action is the one that the texts name.
const KEYS = {
  court: {
    KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right", ArrowUp: "up", ArrowLeft: "left", ArrowDown: "down", ArrowRight: "right",
    KeyJ: "drop", KeyK: "clear", KeyL: "smash", Space: "jump", ShiftLeft: "leave", ShiftRight: "leave",
    Escape: "pause", Enter: "next", KeyR: "repeat", KeyH: "hints", KeyT: "pace", Digit1: "feed1", Digit2: "feed2", Digit3: "feed3", Digit4: "feed4", Digit5: "feed5", Digit6: "feed6",
  },
  // On court against somebody: these keys take the place of the ones above.
  match: { Digit1: "taunt" },
  menu: { KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right", ArrowUp: "up", ArrowLeft: "left", ArrowDown: "down", ArrowRight: "right", Enter: "confirm", KeyJ: "confirm", Space: "confirm", Escape: "back" },
  // A replay in the middle of a match, and the highlights after it.
  replay: { Space: "close", Escape: "pause" },
  clips: { Escape: "close", KeyW: "previous", KeyS: "following", Space: "play", Enter: "play" },
} as const
const LOOK = { KeyP: "play", KeyF: "save", KeyA: "stepBack", KeyD: "stepOn", KeyR: "rewind", ArrowLeft: "turnLeft", ArrowRight: "turnRight", ArrowUp: "turnUp", ArrowDown: "turnDown", Equal: "closer", NumpadAdd: "closer", Minus: "away", NumpadSubtract: "away" } as const

type Of<T> = T[keyof T]
export type Place = keyof typeof KEYS
export type Action = Of<{ [P in Place]: Of<(typeof KEYS)[P]> }> | Of<typeof LOOK>
const table = (place: Place): Record<string, Action> => place === "match" ? { ...KEYS.court, ...KEYS.match } : place === "replay" || place === "clips" ? { ...KEYS[place], ...LOOK } : KEYS[place]
const TABLES = { court: table("court"), match: table("match"), menu: table("menu"), replay: table("replay"), clips: table("clips") }

/** What a key does in this place, if anything. */
export const actionOf = (place: Place, code: string): Action | undefined => Object.hasOwn(TABLES[place], code) ? TABLES[place][code] : undefined
export const isMove = (a: Action): a is Move => Object.hasOwn(BITS, a)

// ---- Their names, for the texts: "Hold {smash}" ----
const cap = (place: Place, action: Action, nth = 0) => {
  const code = Object.keys(TABLES[place]).filter(code => TABLES[place][code] === action)[nth]
  return code && (({ ShiftLeft: "Shift", Escape: "Esc", Equal: "+", Minus: "-", ArrowUp: "↑", ArrowLeft: "←", ArrowDown: "↓", ArrowRight: "→" } as Record<string, string>)[code] ?? code.replace(/^(Key|Digit)/, ""))
}
const WAYS = (["up", "left", "down", "right"] as const).map(a => cap("court", a)), TURNS = (["turnUp", "turnLeft", "turnDown", "turnRight"] as const).map(a => cap("clips", a))
// Names of several actions together, or of one in a certain place. Every action also has its own name.
const GROUPS = {
  run: WAYS, aim: WAYS, turn: TURNS, aimUp: [cap("court", "up")], rows: [cap("menu", "up"), cap("menu", "down")], sides: [cap("menu", "left"), cap("menu", "right")],
  tiles: [cap("menu", "up"), cap("menu", "left"), cap("menu", "down"), cap("menu", "right")],
  ok: [cap("menu", "confirm")], okOr: [cap("menu", "confirm"), cap("menu", "confirm", 1)], closeClips: [cap("clips", "close")],
}
/** What a text can name in braces. */
export type Control = keyof typeof GROUPS | Action
/** The caps of the keys of a control, as they are printed on a keyboard. None if there is no such control. */
export function capsOf(c: string): readonly string[] {
  if (Object.hasOwn(GROUPS, c)) return GROUPS[c as keyof typeof GROUPS]
  const found = (["court", "match", "menu", "replay", "clips"] as const).map(p => cap(p, c as Action)).find(Boolean)
  return found ? [found] : []
}
/** The same for thumbs. What is missing has no name there: its button says what it does, or it is not needed. */
export const BUTTONS: Partial<Record<Control, Key>> = {
  drop: "DROP", clear: "CLEAR", smash: "SMASH", jump: "JUMP", run: "the left stick", aim: "a drag", aimUp: "a drag up", up: "the left stick up", leave: "Pressing nothing", ok: "here",
}
