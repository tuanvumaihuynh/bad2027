// Stroke poses. A key says where the body, the grip and the racket are at a
// moment measured from contact. Lengths are metres in the player's own frame:
// [right, up, forward]. Angles are degrees; positive yaw turns to the right.
import type { PlayerId } from "./roster"
import { NONE, type Stroke } from "./sim"

/** A stroke as the body plays it. A chop is cut across to the left, or in `reverse` to the right. */
export type Move = Stroke | "reverse"

export type V3 = [number, number, number]
export interface Key {
  t: number
  turn: number     // where the whole body faces; everything below is in that frame
  hip: number      // hip yaw
  chest: number    // chest yaw
  lean: number     // chest pitch, positive forward
  roll: number     // chest roll, positive to the right
  sink: number     // how far the hips drop
  grip: V3         // racket hand
  dir: V3          // from the grip to the racket head
  face: V3         // racket face normal
  elbow: V3        // direction the racket elbow points to
  off: V3          // free hand
}

const k = (t: number, hip: number, chest: number, lean: number, roll: number, sink: number,
  grip: V3, dir: V3, face: V3, elbow: V3, off: V3): Key => ({ t, turn: 0, hip, chest, lean, roll, sink, grip, dir, face, elbow, off })

export const READY: Key = k(0, 0, 4, 24, 0, 0.13, [0.24, 1.08, 0.42], [-0.22, 0.62, 0.75], [0.3, -0.7, 0.65], [0.45, -0.85, -0.3], [-0.26, 1.10, 0.40])

// Side-on with the racket up: the player waits like this under a high shuttle.
export const LOADED: Key = k(0, 58, 74, -7, 4, 0.09, [0.36, 1.50, -0.12], [-0.12, 0.93, 0.34], [0.9, 0.1, 0.4], [0.75, -0.35, -0.55], [-0.12, 1.86, 0.42])

// Once a shot is chosen the body says which. A smash coils: deep knees, the chest back, the racket behind the
// head and the free arm high. A clear stands tall. A drop is almost square to the net with the racket up already.
const SMASH_LOADED: Key = k(0, 62, 84, -15, 11, 0.17, [0.47, 1.50, -0.20], [0.02, 0.72, -0.62], [0.9, 0.2, 0.2], [0.80, 0.05, -0.20], [-0.14, 1.96, 0.44])
const DROP_LOADED: Key = k(0, 34, 42, -1, 1, 0.05, [0.38, 1.66, 0.04], [-0.06, 0.97, 0.16], [0.6, 0.1, 0.8], [0.85, -0.25, 0.05], [-0.28, 1.56, 0.44])
const CLEAR_LOADED: Key = k(0, 58, 70, -9, 3, 0.03, [0.42, 1.60, -0.12], [-0.02, 0.99, -0.06], [0.9, 0.1, 0.4], [0.85, -0.05, -0.45], [-0.22, 1.70, 0.40])
const RAISED: Partial<Record<Stroke, Key>> = { smash: SMASH_LOADED, drop: DROP_LOADED, clear: CLEAR_LOADED }
export const raised = (stroke?: Stroke): Key => stroke && RAISED[stroke] || LOADED

// `coil` is how far the racket drops behind the back, and `stop` how soon it is held back after the hit.
const overhead = (power: number, end: V3, through: number, from = LOADED, coil = 1, stop = 0): Key[] => [
  { ...from, t: -0.32 },
  k(-0.19, 32 + 18 * coil, 42 + 30 * coil, -13 * power, 8, 0.11, [0.44, 1.57, -0.25 + 0.14 * (1 - coil)], [0.05, 0.62 + 0.25 * (1 - coil), -0.78 + 0.3 * (1 - coil)], [0.9, 0.2, 0.2], [0.71, 0.01, 0.17], [-0.16, 1.90 - 0.25 * (1 - coil), 0.46]),
  k(-0.10, 26, 46, -12 * power, 6, 0.06, [0.43, 1.64, -0.24], [0.00, -0.22 + 0.5 * (1 - coil), -0.97], [0.9, -0.2, 0.1], [0.52, 0.58, 0.48], [-0.26, 1.62, 0.46]),
  k(-0.045, 8, 16, -3, -4, 0.02, [0.38, 1.90, -0.02], [-0.02, 0.30, -0.97], [0.5, 0.8, 0.1], [0.60, 0.62, 0.51], [-0.32, 1.34, 0.36]),
  k(0, -4, -8, 8 * power, -9, 0, [0.28, 2.01, 0.32], end, [0, -0.25, 0.97], [0.97, 0.06, 0.34], [-0.28, 1.18, 0.20]),
  k(0.05, -14, -30, 19 * power, -8, 0.03, [0.20, 1.80 + 0.10 * stop, 0.60 - 0.06 * stop], [-0.30, 0.23 - 0.25 * through + 0.35 * stop, 0.92], [0, -0.95, 0.2], [0.39, 0.47, -0.15], [-0.30, 1.08, 0.08]),
  ...stop ? [
    k(0.13, -14, -20, 27 * power, -4, 0.07, [0.18, 1.68, 0.60], [-0.24, 0.16, 0.95], [0, -0.95, 0.2], [0.50, 0.10, -0.20], [-0.34, 1.10, 0.10]),
    k(0.27, -10, -12, 24 * power, 0, 0.11, [0.20, 1.34, 0.54], [-0.22, 0.34, 0.90], [0.1, -0.9, 0.3], [0.50, -0.45, -0.25], [-0.34, 1.12, 0.22]),
  ] : [
    k(0.13, -24, -44 * through, 27 * power, -4, 0.10, [-0.02, 1.32, 0.64], [-0.50, -0.70, 0.23], [0.2, -0.5, -0.8], [0.51, 0.44, -0.44], [-0.36, 1.12, 0.02]),
    k(0.27, -20, -36 * through, 22 * power, 0, 0.13, [-0.20, 1.02, 0.46], [-0.70, -0.15, -0.05], [0.3, -0.6, -0.6], [1.30, 0.42, -0.27], [-0.38, 1.14, 0.14]),
  ],
  { ...READY, t: 0.5 },
]

// The overhead backhand is posed facing away from the net: the whole body has turned by AWAY, to the
// left of a right-hander, and the lengths are in that turned frame. So the shuttle is in front of the chest.
const AWAY = -155
const away = (...of: Parameters<typeof k>): Key => ({ ...k(...of), turn: AWAY })

// Waiting for it: the racket shoulder towards the corner, the racket up in front of the chest.
export const BACK_LOADED: Key = away(0, -8, -28, 7, 0, 0.13, [-0.02, 1.36, 0.36], [-0.66, 0.62, 0.05], [0.3, 0.1, -0.9], [0.8, 0.15, 0.45], [-0.34, 1.10, 0.20])

// The elbow goes up first, the racket head drops behind it, and the forearm whips it up to a contact high
// above the racket shoulder. The arm stops there; only then do the feet bring the body round to the net.
// `low` runs to 1 for a shuttle at head height: the racket then lies flatter, out to the side, and the knees need not fold.
const overBack = (end: V3, through: number, low: number, crouch: number): Key[] => [
  { ...BACK_LOADED, t: -0.32 },
  away(-0.19, -10, -36, 9, 2, 0.12 + crouch, [0.00, 1.50 - 0.15 * low, 0.40], [-0.90, -0.20, 0.15], [0.3, 0.5, -0.7], [0.8, 0.50, 0.45], [-0.34, 1.06, 0.18]),
  away(-0.1, -8, -28, 4, 0, 0.07 + crouch * 0.6, [0.08, 1.64 - 0.22 * low, 0.42], [-0.80, -0.50, 0.20], [0.3, 0.5, -0.7], [0.75, 0.70, 0.4], [-0.38, 1.02, 0.06]),
  away(-0.045, -3, -12, -2, -2, 0.02, [0.18, 1.80 - 0.34 * low, 0.38], [-0.80, 0.15, 0.40], [0.3, 0.3, -0.8], [0.8, 0.3, 0.3], [-0.40, 1.00, -0.04]),
  away(0, 2, 2, -5, -3, 0, [0.26, 1.95 - 0.38 * low, 0.24], [end[0] + 0.42 * low, end[1] - 0.42 * low, end[2]], [0.34, -0.2, -0.94], [0.8, -0.1, 0.3], [-0.40, 0.98, -0.10]),
  away(0.05, 4, 8, -4, -3, 0.02, [0.32, 1.90 - 0.38 * low, 0.18], [0.30, 0.85 - 0.45 * through, -0.35 - 0.35 * through], [0.4, -0.6, -0.6], [0.8, -0.2, 0.2], [-0.40, 0.98, -0.10]),
  away(0.14, 4, 10, 2, 0, 0.08, [0.40, 1.72 - 0.26 * through - 0.2 * low, 0.20], [0.42, 0.85 - 0.75 * through, -0.35 - 0.4 * through], [0.5, -0.5, -0.5], [0.7, -0.5, 0.1], [-0.38, 1.02, 0.00]),
  { ...k(0.33, 0, 4, 14, 0, 0.13, [0.32, 1.22, 0.36], [0.10, 0.85, 0.20], [0.4, -0.5, 0.2], [0.6, -0.7, -0.1], [-0.34, 1.08, 0.26]), turn: AWAY * 0.42 },
  { ...READY, t: 0.55 },
]

const fore = (low: number, swing: number): Key[] => [
  k(-0.26, 14, 34, 16, 4, 0.14 + 0.1 * low, [0.50, 1.14 - 0.12 * low, 0.12], [0.55, 0.45 - 0.5 * low, -0.41], [0.4, 0.2, 0.8], [0.06, -0.61, -0.49], [-0.36, 1.18, 0.20]),
  k(-0.10, 10, 30, 22, 8, 0.2 + 0.14 * low, [0.58, 1.08 - 0.34 * low, 0.28], [0.60, 0.37 - 0.55 * low, -0.05 * swing + 0.3 * (1 - swing)], [0.5, 0.2, 0.8], [-0.16, -0.85, 0.07], [-0.44, 1.26, 0.06]),
  k(0, 4, 14, 26, 10, 0.2 + 0.16 * low, [0.44, 1.06 - 0.34 * low, 0.50], [0.22, 0.62 - 0.62 * low, 0.84], [-0.2, 0.35 + 0.3 * low, 0.85], [0.69, -0.32, -0.43], [-0.50, 1.30, -0.06]),
  k(0.09, -4, -4 * swing, 22, 4, 0.18 + 0.1 * low, [0.30 - 0.18 * swing, 1.12 + 0.12 * swing, 0.60], [0.18 - 0.4 * swing, 0.23 + 0.65 * low * swing, 0.28 - 0.25 * swing], [-0.3, 0.5, 0.7], [1.02, -0.39, -0.24], [-0.48, 1.24, 0]),
  k(0.24, -6, -16 * swing, 18, 0, 0.16, [0.24 - 0.30 * swing, 1.14 + 0.26 * low * swing, 0.50], [-0.09 - 0.5 * swing, 0.51, 0.28 - 0.5 * swing], [0.1, 0.2, 0.6], [1.02, -0.68, 0.15], [-0.38, 1.16, 0.18]),
  { ...READY, t: 0.5 },
]

const back = (low: number, swing: number): Key[] => [
  k(-0.26, -18, -44, 18, -4, 0.14 + 0.1 * low, [-0.06, 1.20 - 0.08 * low, 0.32], [-0.70, 0.45 - 0.4 * low, -0.25], [-0.5, 0.1, 0.8], [0.54, -0.12, 0.62], [-0.10, 1.12, 0.10]),
  k(-0.10, -20, -52, 24, -8, 0.2 + 0.14 * low, [-0.20, 1.14 - 0.30 * low, 0.34], [-0.72, 0.34 - 0.55 * low, -0.58 * swing + 0.3 * (1 - swing)], [-0.5, 0.1, 0.8], [0.72, -0.09, 0.62], [-0.02, 1.04, -0.02]),
  k(0, -14, -34, 26, -8, 0.2 + 0.16 * low, [-0.24, 1.08 - 0.32 * low, 0.52], [-0.74, 0.49 - 0.60 * low, 0.18], [0.2, 0.35 + 0.3 * low, 0.85], [0.59, -0.24, 0.26], [-0.20, 1.02, -0.20]),
  k(0.09, -6, -16, 21, -2, 0.18 + 0.1 * low, [-0.06 + 0.14 * swing, 1.18 + 0.1 * swing, 0.60], [-0.30 + 0.5 * swing, 0.62 + 0.5 * low * swing, 0.30], [0.3, 0.5, 0.7], [0.23, -0.59, 0.41], [-0.34, 1.04, -0.16]),
  k(0.24, 0, 2, 18, 0, 0.16, [0.12 + 0.20 * swing, 1.16 + 0.2 * low * swing, 0.50], [-0.16 + 0.4 * swing, 0.76, 0.10], [0.2, 0.1, 0.7], [0.39, -0.57, 0.22], [-0.36, 1.10, 0.10]),
  { ...READY, t: 0.5 },
]

// A net shot reaches out early, the strings already up behind the tape: there is no backswing.
const foreNet = (low: number): Key[] => [
  k(-0.26, 6, 18, 22, 6, 0.16 + 0.12 * low, [0.40, 1.20 - 0.22 * low, 0.50], [0.10, 0.62 - 0.40 * low, 0.78], [-0.1, 0.5, 0.8], [0.69, -0.45, -0.35], [-0.48, 1.26, 0.00]),
  k(-0.10, 5, 16, 25, 9, 0.2 + 0.15 * low, [0.42, 1.13 - 0.30 * low, 0.52], [0.16, 0.62 - 0.54 * low, 0.80], [-0.2, 0.4 + 0.2 * low, 0.85], [0.69, -0.36, -0.40], [-0.50, 1.29, -0.04]),
  ...fore(low, 0.1).slice(2),
]
const backNet = (low: number): Key[] => [
  k(-0.26, -12, -28, 22, -6, 0.16 + 0.12 * low, [-0.18, 1.22 - 0.22 * low, 0.50], [-0.52, 0.66 - 0.40 * low, 0.40], [0.1, 0.5, 0.8], [0.60, -0.28, 0.30], [-0.24, 1.06, -0.12]),
  k(-0.10, -14, -32, 25, -8, 0.2 + 0.15 * low, [-0.22, 1.15 - 0.30 * low, 0.52], [-0.66, 0.56 - 0.52 * low, 0.26], [0.2, 0.4 + 0.2 * low, 0.85], [0.59, -0.25, 0.27], [-0.21, 1.03, -0.18]),
  ...back(low, 0.1).slice(2),
]

// The elbow hangs, the racket points down across the body, and the free hand holds the shuttle by the feathers.
export const SERVE: Key = k(0, 0, -10, 12, 0, 0.05, [0.08, 1.13, 0.42], [-0.68, -0.60, 0.02], [0.1, 0.3, 0.9], [0.75, -0.60, -0.35], [-0.27, 1.15, 0.36])

// Both serves start alike, thumb behind the handle. The high one is a flick: the
// forearm turns over and the racket finishes up.
const serveHigh: Key[] = [
  { ...SERVE, t: -0.42 },
  k(-0.14, 0, -18, 13, 0, 0.06, [0.06, 1.14, 0.36], [-0.66, -0.66, -0.20], [0.1, 0.2, 0.95], [0.75, -0.60, -0.35], [-0.27, 1.15, 0.36]),
  k(0, 0, -6, 14, 0, 0.06, [0.18, 1.18, 0.44], [-0.72, -0.48, 0.27], [0.1, 0.5, 0.85], [0.75, -0.55, -0.35], [-0.30, 1.13, 0.32]),
  k(0.09, 0, 2, 10, 0, 0.04, [0.14, 1.32, 0.52], [-0.53, 0.50, 0.49], [0.1, 0.5, 0.7], [0.60, -0.45, -0.20], [-0.28, 1.12, 0.30]),
  k(0.24, 0, 8, 10, 0, 0.06, [0.18, 1.46, 0.46], [-0.25, 0.92, 0.25], [0.2, 0.2, 0.8], [0.60, -0.41, 0.06], [-0.26, 1.12, 0.30]),
  { ...READY, t: 0.5 },
]
const serveShort: Key[] = [
  { ...SERVE, t: -0.3 },
  k(-0.12, 0, -14, 13, 0, 0.06, [0.06, 1.14, 0.36], [-0.68, -0.64, -0.10], [0.1, 0.2, 0.95], [0.75, -0.60, -0.35], [-0.27, 1.15, 0.36]),
  k(0, 0, -6, 14, 0, 0.06, [0.18, 1.18, 0.44], [-0.72, -0.48, 0.33], [0.1, 0.5, 0.85], [0.75, -0.55, -0.35], [-0.30, 1.13, 0.32]),
  k(0.12, 0, -2, 14, 0, 0.07, [0.14, 1.20, 0.52], [-0.74, -0.22, 0.42], [0.1, 0.8, 0.4], [0.70, -0.50, -0.25], [-0.28, 1.10, 0.28]),
  { ...READY, t: 0.42 },
]

const smash = overhead(1, [-0.22, 0.92, 0.32], 1, SMASH_LOADED), clear = overhead(0.8, [-0.24, 0.96, 0.12], 0.75, CLEAR_LOADED)
const drop = overhead(0.55, [-0.22, 0.90, 0.38], 0.45, DROP_LOADED, 0.45, 1), kill = overhead(0.5, [-0.22, 0.84, 0.50], 0.5)
// A chop is the smash up to the top of the swing. There the strings turn aside and slide across the cork: open to the left the
// racket goes on down past the racket side, turned over to the right it finishes in front of the body. Either way the arm holds back.
const slice = (way: 1 | -1): Key[] => [
  ...smash.slice(0, 3),
  { ...smash[3], face: [0.5 - 0.35 * way, 0.8, 0.1] },
  k(0, -4, -8, 7, -9, 0, [0.28, 2.01, 0.31], [-0.20, 0.92, 0.34], [-0.62 * way, -0.22, 0.75], [0.97, 0.06, 0.34], [-0.28, 1.18, 0.20]),
  k(0.05, -10, -20, 15, -8, 0.03, [0.25 + 0.05 * way, 1.86, 0.52], [-0.16 + 0.12 * way, 0.52, 0.84], [-0.75 * way, -0.5, 0.45], [0.45, 0.40, -0.12], [-0.30, 1.10, 0.10]),
  k(0.13, -14, -24, 21, -5, 0.08, [0.21 + 0.09 * way, 1.60, 0.62], [-0.20 + 0.22 * way, 0.02, 0.97], [-0.85 * way, -0.45, 0.1], [0.50, 0.15, -0.25], [-0.34, 1.11, 0.08]),
  k(0.27, -12, -16, 21, 0, 0.12, [0.16 + 0.10 * way, 1.20, 0.54], [-0.30 + 0.26 * way, -0.10, 0.90], [-0.7 * way, -0.6, 0.1], [0.55, -0.35, -0.30], [-0.35, 1.12, 0.20]),
  { ...READY, t: 0.5 },
]
const chop = slice(1), reverse = slice(-1)
// The racket at contact, how far it swings through, and how deep the knees load it.
const backs: Partial<Record<Stroke, [end: V3, through: number, crouch: number]>> = { smash: [[0.10, 0.94, -0.28], 1, 0.06], clear: [[0.06, 0.99, -0.04], 0.6, 0.03], drop: [[0.08, 0.95, -0.24], 0.15, 0] }
// Underarm strokes adapt to the height of the shuttle: the lower it is, the
// more the racket hangs. The second number is how far the racket swings through.
const SWING: Partial<Record<Stroke, number>> = { drive: 1, net: 0.1, lift: 1, block: 0.15 }
const made = new Map<string, Key[]>()
const twentieth = (x: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, x)) * 20) / 20
function backhandOver(stroke: Stroke, height: number): Key[] {
  const low = twentieth((2.4 - height) / 0.6, 0, 1), id = stroke + "over" + low
  let keys = made.get(id)
  if (!keys) made.set(id, keys = overBack(backs[stroke]![0], backs[stroke]![1], low, backs[stroke]![2]))
  return keys
}
function underarm(stroke: Stroke, backhand: boolean, height: number): Key[] {
  const low = twentieth((1.3 - height) / 0.8, -0.2, 1.1), id = stroke + backhand + low
  let keys = made.get(id)
  if (!keys) made.set(id, keys = stroke === "net" ? (backhand ? backNet : foreNet)(low) : (backhand ? back : fore)(low, SWING[stroke]!))
  return keys
}

export function keysFor(stroke: Move, backhand: boolean, height: number): Key[] {
  if (stroke === "reverse") return reverse
  if (backhand && backs[stroke]) return backhandOver(stroke, height)
  switch (stroke) {
    case "smash": return smash
    case "clear": return clear
    case "drop": return drop
    case "chop": return chop
    // On the backhand a kill is a punch in front of the body.
    case "kill": return backhand ? underarm("drive", true, height) : kill
    case "drive": case "net": case "lift": case "block": return underarm(stroke, backhand, height)
    case "serveHigh": return serveHigh
    case "serveShort": return serveShort
    case NONE: return [READY]
  }
}

// A feint: the wind-up of the shot that is shown, and the hit of the one that is played. The body has done its part by
// then. What still changes is late and small: forearm, wrist and racket. A net shot turned into a lift is held out
// there until the last moment; then the racket head drops under the shuttle and whips up.
const feints = new WeakMap<Key[], Map<Key[], Key[]>>()
export function feintKeys(shown: Stroke, stroke: Move, backhand: boolean, height: number): Key[] {
  const a = keysFor(shown, backhand, height), b = keysFor(stroke, backhand, height), hit = b.findIndex(k => k.t === 0)
  if (a.findIndex(k => k.t === 0) !== hit || a.some((k, i) => i < hit && k.t !== b[i].t)) return b   // strokes of another kind have nothing to share
  let made = feints.get(a), keys = made?.get(b)
  if (!made) feints.set(a, made = new Map())
  if (keys) return keys
  if (stroke === "lift") {
    const held = a[hit - 1], c = b[hit], under = clone(c)
    under.t = -0.07; under.grip = [held.grip[0] * 0.5 + c.grip[0] * 0.5, c.grip[1] - 0.03, 0.44]; under.dir = [held.dir[0] + 0.12 * Math.sign(held.dir[0]), -0.55, 0.50]; under.face = [0, 0.7, 0.7]
    keys = [a[0], { ...held, t: -0.17 }, under, ...b.slice(hit)]
  } else keys = [...a.slice(0, hit), ...b.slice(hit)]
  // Overhead the arm comes up as for the first shot, and only at the top is it held back or let go.
  if (hit > 3) keys[hit - 1] = mix(clone(a[hit - 1]), a[hit - 1], b[hit - 1], 0.5)
  made.set(b, keys)
  return keys
}

const NUM = ["turn", "hip", "chest", "lean", "roll", "sink"] as const
const VEC = ["grip", "dir", "face", "elbow", "off"] as const

export const clone = (a: Key): Key => ({ ...a, grip: [...a.grip], dir: [...a.dir], face: [...a.face], elbow: [...a.elbow], off: [...a.off] })

export function mix(out: Key, a: Key, b: Key, w: number): Key {
  for (const n of NUM) out[n] = a[n] + (b[n] - a[n]) * w
  for (const n of VEC) for (let i = 0; i < 3; i++) out[n][i] = a[n][i] + (b[n][i] - a[n][i]) * w
  return out
}

// Hermite spline through uneven keys, with tangents limited so it never overshoots.
function curve(p0: number, p1: number, p2: number, p3: number, t0: number, t1: number, t2: number, t3: number, u: number): number {
  const h = t2 - t1, d = (p2 - p1) / h
  const da = t1 > t0 ? (p1 - p0) / (t1 - t0) : d, db = t3 > t2 ? (p3 - p2) / (t3 - t2) : d
  const lim = (m: number, a: number, b: number) => a * b <= 0 ? 0 : Math.sign(m) * Math.min(Math.abs(m), 3 * Math.min(Math.abs(a), Math.abs(b)))
  const m1 = lim((da + d) / 2, da, d) * h, m2 = lim((d + db) / 2, d, db) * h
  const uu = u * u, uuu = uu * u
  return (2 * uuu - 3 * uu + 1) * p1 + (uuu - 2 * uu + u) * m1 + (3 * uu - 2 * uuu) * p2 + (uuu - uu) * m2
}

// `squeeze` shortens the wind-up when the player had little time to prepare, and
// `wind` below 1 shrinks it towards the contact pose: a late swing is a punch.
export function sample(out: Key, keys: Key[], t: number, squeeze: number, wind = 1): Key {
  if (t < 0 && wind < 1) return mix(out, keys.find(k => k.t === 0)!, sample(out, keys, t, squeeze), wind)
  const at = (i: number) => keys[i].t < 0 ? keys[i].t * squeeze : keys[i].t
  const n = keys.length - 1
  if (t <= at(0) || n === 0) return mix(out, keys[0], keys[0], 0)
  if (t >= at(n)) return mix(out, keys[n], keys[n], 0)
  let i = 0
  while (at(i + 1) < t) i++
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(n, i + 2)]
  const ta = at(Math.max(0, i - 1)), tb = at(i), tc = at(i + 1), td = at(Math.min(n, i + 2)), u = (t - tb) / (tc - tb)
  for (const m of NUM) out[m] = curve(a[m], b[m], c[m], d[m], ta, tb, tc, td, u)
  for (const m of VEC) for (let j = 0; j < 3; j++) out[m][j] = curve(a[m][j], b[m][j], c[m][j], d[m][j], ta, tb, tc, td, u)
  return out
}

// out -= b, or out += b * w when a weight is given.
export function blendOut(out: Key, b: Key, w?: number): Key {
  const f = w ?? -1
  for (const n of NUM) out[n] += b[n] * f
  for (const n of VEC) for (let i = 0; i < 3; i++) out[n][i] += b[n][i] * f
  return out
}

// ---- Saves: a shuttle that no ordinary stroke reaches ----

// Down through the legs, the back to the net. `low` runs from 0 for a shuttle at the knees to 1 for one above the floor.
const through = (low: number): Key[] => {
  const back = (...of: Parameters<typeof k>): Key => ({ ...k(...of), turn: -180 })
  return [
    { ...back(-0.36, 0, 14, 22, 4, 0.12, [0.42, 1.16, 0.22], [0.40, 0.72, 0.10], [0.8, 0.1, 0.5], [0.7, -0.3, -0.6], [-0.40, 1.22, 0.26]), turn: -110 },
    back(-0.14, 0, 10, 36, 2, 0.20, [0.24, 1.10 - 0.12 * low, 0.46], [0.18, 0.50, 0.75], [0.5, 0.6, 0.5], [0.85, 0.1, -0.2], [-0.52, 1.16, 0.10]),
    back(-0.05, 0, 4, 46, 0, 0.21, [0.10, 0.84 - 0.10 * low, 0.48], [0.02, -0.95, 0.15], [0, 0.4, 0.9], [0.85, 0.1, -0.1], [-0.56, 1.14, 0.00]),
    back(0, 0, 0, 50, 0, 0.21, [0.04, 0.78 - 0.12 * low, 0.40], [0, -0.66 - 0.22 * low, -0.75 + 0.28 * low], [0, 0.75 - 0.25 * low, -0.66 - 0.2 * low], [0.85, 0.2, 0.1], [-0.56, 1.14, -0.04]),
    back(0.06, 0, -2, 50, 0, 0.21, [0.03, 0.70 - 0.08 * low, 0.36], [0, -0.60, -0.80], [0, 0.8, -0.6], [0.85, 0.2, 0.1], [-0.54, 1.12, 0.00]),
    // The racket turns over only once the hand is out in front, or its strings would cut through the trunk.
    back(0.10, 0, -1, 47, 0, 0.21, [0.08, 0.74, 0.50], [0.03, -0.94, -0.35], [0.1, 0.35, -0.9], [0.85, 0.1, 0.1], [-0.52, 1.11, 0.04]),
    back(0.13, 0, 0, 44, 0, 0.20, [0.15, 0.80, 0.58], [0.10, -0.95, 0.20], [0.2, 0.3, 0.9], [0.85, 0.0, 0.0], [-0.50, 1.10, 0.08]),
    { ...back(0.22, 0, 4, 34, 0, 0.17, [0.28, 0.94, 0.46], [0.30, -0.65, 0.50], [0.4, 0.5, 0.6], [0.8, -0.2, -0.3], [-0.44, 1.10, 0.16]), turn: -165 },
    { ...k(0.38, 0, 6, 26, 0, 0.14, [0.30, 1.04, 0.42], [0.05, 0.40, 0.80], [0.4, -0.5, 0.6], [0.6, -0.7, -0.2], [-0.32, 1.08, 0.34]), turn: -70 },
    { ...READY, t: 0.5 },
  ]
}
// Past the backhand hip with the racket behind the back. The chest turns away to make room for the arm.
const behind = (low: number, bearing: number): Key[] => {
  // The whole body turns, so that the shuttle, `bearing` degrees round from straight behind, comes to be off the back.
  const round = Math.max(-30, Math.min(50, bearing - 45)), aside = (part: number, ...of: Parameters<typeof k>): Key => ({ ...k(...of), turn: part * round })
  return [
    aside(0.2, -0.24, 4, 14, 20, 4, 0.14, [0.44, 1.10, 0.20], [0.45, 0.60, 0.10], [0.6, 0.2, 0.6], [0.7, -0.4, -0.5], [-0.30, 1.16, 0.36]),
    aside(0.75, -0.10, 6, 18, 15, 5, 0.14 + 0.06 * low, [0.46, 1.00 - 0.10 * low, -0.12], [0.45, -0.50, -0.55], [0.5, -0.3, 0.6], [0.8, 0.0, -0.6], [-0.36, 1.26, 0.34]),
    aside(1, 0, 6, 20, 12, 6, 0.15 + 0.10 * low, [0.18, 1.00 - 0.14 * low, -0.30], [-0.95, 0.05 - 0.50 * low, 0], [0.05, 0.35, 0.95], [0.8, 0.1, -0.6], [-0.42, 1.34, 0.26]),
    aside(0.95, 0.07, 6, 18, 13, 5, 0.15 + 0.06 * low, [0.18, 1.00 - 0.12 * low, -0.32], [-0.88, 0.25, -0.05], [0.1, 0.5, 0.85], [0.8, 0.1, -0.6], [-0.42, 1.30, 0.26]),
    aside(0.8, 0.14, 6, 18, 15, 4, 0.15, [0.34, 0.98, -0.30], [-0.35, -0.85, -0.35], [0.5, 0.0, 0.8], [0.8, 0.0, -0.6], [-0.40, 1.24, 0.28]),
    aside(0.5, 0.22, 4, 16, 18, 3, 0.15, [0.46, 0.98, -0.08], [0.45, -0.60, -0.30], [0.5, -0.2, 0.6], [0.8, -0.1, -0.6], [-0.36, 1.16, 0.32]),
    aside(0.2, 0.32, 2, 12, 20, 1, 0.14, [0.46, 1.04, 0.18], [0.60, 0.25, 0.40], [0.5, -0.3, 0.6], [0.7, -0.4, -0.5], [-0.32, 1.12, 0.36]),
    { ...READY, t: 0.45 },
  ]
}

// The dive tips the whole body, so its keys are in another frame: that of the way the diver goes, from the floor under
// them. `hips` are at [height, forward], `tip` leans the body from upright (0) to flat on the chest (90), `bare` is the share
// of the turn towards the way of the dive, and each foot, the free side first, has [side, clear of the floor, forward, heel up
// in radians], to which `lying` adds its own share of the turn: a shoe on the floor does not turn with the body.
export interface Lay { tip: number, hips: [number, number], bare: number, feet: number[][], key: Key }
const lay = (t: number, tip: number, hips: [number, number], bare: number, feet: Lay["feet"], grip: V3, dir: V3, face: V3, elbow: V3, off: V3, lean = 0, roll = 0, chest = 0): Lay =>
  ({ tip, hips, bare, feet, key: k(t, 0, chest, lean, roll, 0, grip, dir, face, elbow, off) })
/** `high`: height of the shuttle at the hit, `far`: how far it is then from where the match has the diver.
 * Times are for a fresh diver, 1.15 s on the floor. */
export function dive(high: number, back: boolean, far: number): Lay[] {
  const h = Math.max(0.24, Math.min(0.62, 0.24 + 0.55 * (high - 0.2))), s = back ? 0.18 : 0.16, up = (high - h) * 0.55, on = Math.max(-0.25, Math.min(0.40, far - 1.52))   // the hips are so far ahead
  // With the back of the hand up the racket points across, the thumb's way: the wrist does not bend it straight ahead.
  const across = (fore: number, over: number) => back ? over : fore
  return [
    lay(-0.30, 22, [0.74, 0.02 + on * 0.1], 0.5, [[-0.18, 0, -0.35, 0.5], [0.16, 0, -0.20, 0.4]], [0.34, 1.02, 0.46], [0.15, 0.55, 0.80], [0.1, 0.8, 0.3], [0.8, -0.4, -0.3], [-0.34, 1.10, 0.36], 6),
    lay(-0.13, 52, [0.60, 0.08 + on * 0.5], 0.9, [[-0.17, 0.16, -0.60, 1.2], [0.14, 0, -0.62, 1.1]], [0.26, 0.92, 0.86], [across(0.08, -0.35), 0.25, 0.95], [0.05, 0.95, 0.1], [0.8, -0.1, -0.4], [-0.36, 0.86, 0.60], 0),
    lay(0, 82 - up * 25, [h, on], 1, [[-0.16, h - 0.02, on - 0.80, 2.2], [0.13, h - 0.14, on - 0.80, 2.1]], [s, h + 0.08 + up, on + 1.10], [across(0.06, -0.5), up * 0.5, across(1, 0.87)], [0, 1, 0.15], [0.9, 0.1, -0.2], [-0.42, h + 0.02, on + 0.58], -14),
    lay(0.11, 88, [0.17, on * 0.7 + 0.03], 1, [[-0.17, 0.18, on * 0.7 - 0.79, 2.5], [0.14, 0.12, on * 0.7 - 0.79, 2.5]], [s * 0.6 + 0.12, 0.16, on * 0.7 + 1.02], [across(0.12, -0.5), 0.10, across(1, 0.87)], [0, 1, 0.1], [0.9, 0.2, -0.2], [-0.36, 0.12, on * 0.7 + 0.56], -12),
    lay(0.26, 89, [0.16, 0.07], 1, [[-0.18, 0, -0.74, 2.7], [0.15, 0, -0.75, 2.7]], [0.36, 0.09, 0.96], [across(0.35, -0.42), 0.10, 0.93], [0, 1, 0], [0.8, 0.5, -0.4], [-0.36, 0.13, 0.62], -8),
    lay(0.42, 88, [0.17, 0.07], 1, [[-0.18, 0, -0.74, 2.6], [0.15, 0, -0.75, 2.6]], [0.36, 0.09, 0.74], [across(0.35, -0.34), 0.12, 0.93], [0, 1, 0], [0.7, 0.7, -0.3], [-0.34, 0.15, 0.52], -6),
    lay(0.54, 78, [0.36, 0.06], 1, [[-0.18, 0.10, -0.74, 1.6], [0.15, 0.10, -0.76, 1.6]], [0.36, 0.10, 0.56], [across(0.32, -0.20), 0.14, 0.94], [0, 1, 0], [0.8, 0.5, -0.3], [-0.33, 0.09, 0.45], -2),
    lay(0.64, 74, [0.47, -0.18], 1, [[-0.18, 0, -0.75, 1.35], [0.15, 0, -0.75, 1.35]], [0.36, 0.10, 0.46], [across(0.30, 0), 0.15, 0.95], [0, 1, 0], [0.8, 0.5, -0.3], [-0.32, 0.09, 0.40], 0),
    lay(0.82, 46, [0.56, -0.16], 0.5, [[-0.16, 0, 0.10, 0], [0.15, 0, -0.78, 1.1]], [0.38, 0.40, 0.44], [0.20, 0.10, 0.95], [0.2, 0.9, 0], [0.8, -0.1, -0.4], [-0.22, 0.52, 0.30], 4),
    lay(1.00, 16, [0.72, 0.00], 0.15, [[-0.16, 0, 0.10, 0], [0.22, 0.02, 0.00, 0.2]], [0.34, 0.84, 0.40], [0.00, 0.45, 0.85], [0.3, -0.2, 0.7], [0.6, -0.7, -0.3], [-0.28, 0.86, 0.36], 14),
    lay(1.15, 0, [0.80, 0.00], 0, [[-0.16, 0, 0.10, 0], [0.22, 0, 0.02, 0]], READY.grip, READY.dir, READY.face, READY.elbow, READY.off, 24),
  ]
}
// Where a diver is `t` seconds from the hit. The way down takes as long as there is.
export function lying(out: Lay, rows: Lay[], t: number, lead: number): Lay {
  const squeeze = Math.min(1, lead / 0.30), keys = rows.map(r => r.key)
  sample(out.key, keys, t, squeeze)
  const at = (i: number) => keys[i].t < 0 ? keys[i].t * squeeze : keys[i].t, n = rows.length - 1
  let i = 0
  while (i < n - 1 && at(i + 1) < t) i++
  const row = (j: number) => rows[Math.max(0, Math.min(n, j))], when = (j: number) => at(Math.max(0, Math.min(n, j))), u = Math.max(0, Math.min(1, (t - at(i)) / (at(i + 1) - at(i))))
  const of = (get: (r: Lay) => number) => curve(get(row(i - 1)), get(row(i)), get(row(i + 1)), get(row(i + 2)), when(i - 1), when(i), when(i + 1), when(i + 2), u)
  out.tip = of(r => r.tip); out.bare = of(r => r.bare); out.hips = [of(r => r.hips[0]), of(r => r.hips[1])]
  out.feet = [0, 1].map(f => [0, 1, 2, 3].map(c => of(r => r.feet[f][c])))
  out.feet.forEach((foot, f) => foot.push(t > 0.42 && row(i).feet[f][3] < 1.6 ? i === n - 1 || row(i).feet[f][2] > -0.5 ? 0 : row(i + 1).feet[f][2] > -0.5 ? 1 - u * u * (3 - 2 * u) : 1 : out.bare))
  // A foot that comes forward while they get up is lifted.
  if (t > 0.42) out.feet.forEach((foot, f) => { foot[1] += 0.3 * Math.sqrt(u * (1 - u)) * Math.min(1, Math.abs(row(i + 1).feet[f][2] - row(i).feet[f][2])) })
  return out
}
// Turns a key from the frame of the dive into that of the tipped body.
export function tipped(key: Key, { tip, hips: [h, f] }: Lay): Key {
  const c = Math.cos(tip * Math.PI / 180), s = Math.sin(tip * Math.PI / 180)
  for (const v of [key.dir, key.face, key.elbow]) { const [, y, z] = v; v[1] = y * c + z * s; v[2] = z * c - y * s }
  for (const v of [key.grip, key.off]) { const y = v[1] - h, z = v[2] - f; v[1] = h + y * c + z * s; v[2] = z * c - y * s }
  return key
}
export const newLay = (): Lay => ({ tip: 0, hips: [0, 0], bare: 0, feet: [], key: clone(READY) })
const saves = new Map<string, Key[]>()
/** The strokes of the other two saves, for a shuttle this high and so many degrees round from straight behind the player. */
export function saveKeys(save: "legs" | "behind", height: number, bearing: number): Key[] {
  const low = twentieth(save === "legs" ? (0.5 - height) / 0.3 : (1.15 - height) / 0.6, 0, 1), at = save === "legs" ? 0 : Math.round(bearing / 5) * 5, id = `${save} ${low} ${at}`
  let keys = saves.get(id)
  if (!keys) saves.set(id, keys = save === "legs" ? through(low) : behind(low, at))
  return keys
}

// How to wait for a low shuttle on the forehand (1) or the backhand (-1).
const prep = clone(READY)
const FORE_PREP: Key = { ...fore(0, 1)[0], hip: 8, chest: 22, grip: [0.44, 1.10, 0.30], dir: [0.42, 0.55, 0.45] }
const BACK_PREP: Key = { ...back(0, 1)[0], hip: -10, chest: -26, grip: [0.04, 1.16, 0.40], dir: [-0.62, 0.55, 0.25] }
// Which shot it will be shows here as well: a net shot reaches out, a lift hangs low, a drive is drawn back at the shoulder.
const SHAPES: Partial<Record<Stroke, [back: Key, fore: Key]>> = {
  net: [{ ...backNet(0)[0], t: 0 }, { ...foreNet(0)[0], t: 0 }],
  lift: [{ ...BACK_PREP, lean: 25, sink: 0.2, grip: [-0.02, 0.98, 0.36], dir: [-0.62, -0.42, 0.30] }, { ...FORE_PREP, lean: 25, sink: 0.2, grip: [0.50, 0.94, 0.28], dir: [0.48, -0.42, 0.34] }],
  drive: [{ ...BACK_PREP, chest: -46, grip: [-0.08, 1.26, 0.30], dir: [-0.62, 0.62, -0.30] }, { ...FORE_PREP, chest: 42, hip: 18, grip: [0.52, 1.26, 0.06], dir: [0.46, 0.70, -0.40] }],
}
export const prepFor = (side: number, stroke?: Stroke) => { const [b, f] = stroke && SHAPES[stroke] || [BACK_PREP, FORE_PREP]; return mix(prep, b, f, (side + 1) / 2) }

// ---- Manner: how each player stands ready, waits and celebrates ----
// `t` is the time since the point ended. `eye` is where they look, in their own
// frame; `fist` closes the free hand; `spin` rolls the handle in
// the fingers, in radians.
// Only a taunt moves more than that: `sway` shifts the hips to the right, `heel` lifts the left heel and the right
// one, in radians, and `feet` puts each foot, the left first, further out to the right and forward. A foot steps there by itself.
export interface Act { key: Key, eye?: V3, fist?: number, effort?: number, spin?: number, sway?: number, heel?: [number, number], feet?: [[number, number], [number, number]] }
export interface Manner { ready: Key, wide: number, bounce: number, pace: number, wait(t: number): Act, cheer(t: number): Act, taunt?(t: number): Act }   // without a taunt of their own they share that of `PLAIN`

export const act = (key: Key, eye?: V3, fist = 0, effort = 0, spin = 0): Act => ({ key, eye, fist, effort, spin })
const { sin, max, min, exp, PI } = Math
export const rise = (a: number, b: number, t: number) => { const x = max(0, min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x) }
// Two sharp pumps, half a second apart, that fade out.
export const pumps = (t: number, gap = 0.5, n = 3) => { const i = Math.floor(max(0, t - 0.3) / gap); return t < 0.3 || i >= n ? 0 : sin(PI * min(1, ((t - 0.3) % gap) / (gap * 0.7))) ** 2 * (1 - i * 0.22) }
const ready = (o: Partial<Key>): Key => ({ ...clone(READY), ...o })
// The racket hangs from a loose arm. Pointed further down, the wrist has two answers, and how a player sways decides between them.
const HANG: Pick<Key, "grip" | "dir" | "face" | "elbow"> = { grip: [0.37, 0.86, 0.12], dir: [0.27, -0.33, 0.90], face: [0.9, 0.1, 0.2], elbow: [0.6, -0.2, -0.8] }
export const stand = (o: Partial<Key>): Key => ({ t: 0, turn: 0, hip: 0, chest: 0, lean: 4, roll: 0, sink: 0.02, ...HANG, off: [-0.28, 0.90, 0.08], ...o })

const BEAT = PI / 0.45   // 133 beats a minute
const dance = (key: Partial<Key>, rest: Omit<Act, "key">): Act => ({ key: stand(key), ...rest })

// The plain player of the first version.
export const PLAIN: Manner = {
  ready: READY, wide: 0, bounce: 0.006, pace: 2.1,
  wait: t => act(stand({ hip: -4, chest: -6, lean: 13, sink: 0.03, grip: [0.31, 0.86, 0.12], off: [-0.28, 0.94 + 0.01 * sin(t * 1.7), 0.10] })),
  cheer: t => act(stand({ hip: 6, chest: 8, lean: -4, sink: 0.06, grip: [0.38, 1.02, 0.18], dir: [0.35, 0.72, 0.55], face: [0.8, 0, 0.5], elbow: [0.8, -0.4, -0.5], off: [-0.22, 1.42 + 0.05 * sin(t * 1.7), 0.36] })),
  // The racket is a parasol: it turns overhead while they step from side to side on their toes. It ends in a curtsey, one foot behind the other, racket swept low and the free hand high.
  taunt: t => {
    const u = rise(1.25, 1.6, t), on = 1 - u, w = sin(BEAT * t), b = sin(BEAT * t) ** 2, side = 0.17 * Math.sign(w) * on
    return dance({
      sink: (0.01 - 0.03 * b) * on + 0.19 * u, lean: -2 * on + 12 * u, roll: 9 * w * on - 7 * u, hip: 14 * w * on, chest: -10 * w * on + 12 * u, turn: 30 * w * on - 20 * u,
      grip: [0.34 + 0.22 * u, 1.70 * on + 0.95 * u, 0.14 + 0.06 * u], dir: [0.16 + 0.10 * w * on + 0.70 * u, 0.98 * on - 0.15 * u, -0.10 * on + 0.50 * u], face: [0.3 * on, 0.2 + 0.7 * u, 0.9 * on + 0.2 * u], elbow: [0.9, -0.4, -0.1],
      off: [-0.52 + 0.22 * u, 1.18 + 0.16 * w * on + 0.60 * u, 0.12 + 0.04 * u],
    }, { eye: [0.8 * w * on, 1.6 - 0.5 * u, 2.6], sway: 0.05 * w * on, heel: [0.5 * on, 0.5 * on + 0.8 * u], feet: [[side + 0.05, 0.06 * u], [side - 0.05 - 0.46 * u, -0.34 * u]], fist: -0.6, spin: 3 * sin(BEAT * t / 2) * on })
  },
}

export const MANNERS: Record<PlayerId, Manner> = {
  // Low and coiled, racket upright in front; straightens the strings; short fist pumps.
  wey: {
    ready: ready({ lean: 28, sink: 0.175, grip: [0.17, 1.10, 0.44], dir: [-0.20, 0.80, 0.52], off: [-0.27, 1.06, 0.42] }), wide: 0.03, bounce: 0.011, pace: 7,
    wait: t => act(stand({ lean: 9, grip: [0.11, 1.10, 0.33], dir: [-0.47, 0.38, 0.43], face: [0.2, 0.55, -0.8], elbow: [-0.18, -0.7, -0.15], off: [-0.32 + 0.012 * sin(t * 9), 1.32 + 0.02 * sin(t * 5), 0.36] }), [-0.2, 1.0, 0.8]),
    cheer: t => { const p = pumps(t); return act(stand({ hip: 8, chest: 18 - 10 * p, lean: 4 + 13 * p, sink: 0.04 + 0.09 * p, off: [-0.19, 1.42 - 0.20 * p, 0.32], elbow: [0.91, 0.11, -0.42], grip: [0.36, 0.88, 0.01] }), [0, 1.5, 3], 1, 0.35 + 0.65 * p) },
  },
  // Upright and calm, racket high; hand on the hip; the military salute.
  dang: {
    ready: ready({ lean: 18, sink: 0.105, grip: [0.27, 1.13, 0.40], dir: [-0.10, 0.78, 0.60], off: [-0.33, 1.06, 0.30], hip: 6, chest: 12 }), wide: 0.05, bounce: 0.004, pace: 2,
    wait: () => act(stand({ hip: 5, chest: 4, lean: -2, roll: 2, off: [-0.205, 1.00, 0.02], grip: [0.33, 0.85, 0.10] }), [0.4, 1.55, 3], 0.5),
    cheer: t => {
      const up = rise(0.15, 0.4, t), snap = rise(1.9, 2.05, t)
      return act(stand({ lean: -5, sink: -0.01, chest: -4, elbow: [0.48, 0.03, 0.08], grip: [0.35, 0.82, -0.10], dir: [0.10, -0.95, 0.15], off: [-0.26 + 0.135 * up - 0.16 * snap, 0.95 + 0.735 * up + 0.10 * snap, 0.12 + 0.045 * up + 0.20 * snap] }), [0, 1.62, 3], -0.35)
    },
  },
  // Loose and almost lazy, weight on one leg; opens his arms to the crowd.
  hidaya: {
    ready: ready({ lean: 17, sink: 0.085, elbow: [0.57, -0.78, -0.23], grip: [0.26, 1.04, 0.41], dir: [-0.30, 0.50, 0.80], off: [-0.30, 0.98, 0.26], roll: 2 }), wide: -0.01, bounce: 0.004, pace: 1.7,
    wait: t => act(stand({ hip: 10, chest: 2, lean: 3, roll: 5, sink: 0.035, elbow: [0.60, -0.16, -0.80], grip: [0.44, 0.90, 0.06], dir: [0.27 + 0.14 * sin(t * 1.6), -0.33, 0.90], off: [-0.27, 0.88, 0.02] }), [1.2, 1.4, 3]),
    cheer: t => { const o = rise(0.1, 0.7, t); return act(stand({ lean: -7, chest: 8 * sin(t * 1.5), grip: [0.34 + 0.10 * o, 0.9 + 0.86 * o, 0.10 + 0.08 * o], dir: [0.12, 0.95, -0.12], face: [0, 0.1, 1], elbow: [0.9, -0.5, 0], off: [-0.30 - 0.18 * o, 0.92 + 0.34 * o, 0.12 + 0.14 * o] }), [0.5, 2.2, 3], 0, 0.15) },
  },
  // Wide and deep for his height; hands on hips; a roar with both arms braced.
  axelson: {
    ready: ready({ lean: 32, sink: 0.205, grip: [0.27, 1.02, 0.47], dir: [-0.28, 0.52, 0.80], off: [-0.34, 1.03, 0.42] }), wide: 0.07, bounce: 0.006, pace: 4,
    wait: () => act(stand({ lean: 1, hip: -4, off: [-0.205, 1.00, 0.02], grip: [0.38, 0.87, 0.10] }), [-0.5, 1.3, 3], 0.4),
    cheer: t => {
      const p = rise(0.1, 0.35, t), s = 0.012 * sin(t * 38) * exp(-t), b = rise(1.5, 2.2, t)
      return act(stand({ lean: 19 * p - 25 * b, sink: 0.13 * p - 0.11 * b, grip: [0.39 + 0.12 * b, 1.15 + 0.46 * b + s, 0.33 - 0.05 * b], dir: [0.15, 0.80, 0.55 - 0.4 * b], face: [0.9, 0, 0.3], elbow: [0.88, -0.33, -0.19], off: [-0.38 - 0.10 * b, 1.06 + 0.46 * b + s, 0.28 - 0.05 * b] }), [0, 1.6 + 0.5 * b, 3], 1.1, p)
    },
  },
  // Forward and springy with the racket held high in front; a turn and a raised racket.
  gaade: {
    ready: ready({ lean: 25, sink: 0.14, grip: [0.25, 1.17, 0.45], dir: [-0.12, 0.72, 0.68], off: [-0.28, 1.18, 0.40] }), wide: 0.01, bounce: 0.009, pace: 5.5,
    wait: t => act(stand({ lean: 8, chest: -6, grip: [0.14, 1.25, 0.36], dir: [-0.60, 0.72, 0.30], face: [0.3, 0.2, -0.9], elbow: [0.2, -0.95, -0.2], off: [-0.26, 1.48 + 0.012 * sin(t * 6), 0.31] }), [-0.1, 1.25, 0.8]),
    cheer: t => { const p = pumps(t, 0.6, 2), o = rise(0.05, 0.35, t); return act(stand({ hip: 12, chest: 22, lean: 5 + 6 * p, sink: 0.05 + 0.06 * p, grip: [0.35, 0.96 + 0.62 * o - 0.12 * p, 0.20], dir: [0.10, 0.96, 0.10], face: [0.2, 0, 1], elbow: [0.66, -0.73, -0.11], off: [-0.22, 1.22 - 0.1 * p, 0.30] }), [0.6, 1.7, 3], 1, 0.3 + 0.5 * p) },
  },
  // Low, racket out over the net; wipes his palm on his shorts; one small fist.
  momoto: {
    ready: ready({ lean: 30, sink: 0.19, grip: [0.23, 0.98, 0.48], dir: [-0.24, 0.44, 0.86], off: [-0.22, 1.02, 0.42] }), wide: 0.02, bounce: 0.005, pace: 3.2,
    wait: t => act(stand({ lean: 14, chest: 4, off: [-0.215, 0.84 + 0.045 * sin(t * 4.5), 0.09], grip: [0.30, 0.88, 0.16] }), [0.1, 0.5, 1.6]),
    cheer: t => { const p = pumps(t, 0.55, 2); return act(stand({ lean: 10 + 6 * p, sink: 0.04 + 0.03 * p, off: [-0.20, 1.20 - 0.13 * p, 0.30], elbow: [0.71, -0.01, -0.49], grip: [0.31, 0.83, 0.12] }), [0, 1.35, 3], 1, 0.25 + 0.3 * p) },
  },
  // Tall, chest open, racket cocked to hit; tugs his shirt; thumps his chest, then claps to the stands.
  zia: {
    ready: ready({ lean: 20, sink: 0.14, elbow: [0.07, -0.90, -0.42], grip: [0.29, 1.24, 0.37], dir: [-0.06, 0.86, 0.44], off: [-0.34, 1.16, 0.36], chest: 10, hip: 6 }), wide: 0.06, bounce: 0.008, pace: 4.6,
    wait: t => act(stand({ lean: 3, chest: 4, off: [-0.10, 1.34 + 0.02 * sin(t * 7) * exp(-(t % 2.4)), 0.17], grip: [0.33, 0.86, 0.08] }), [0.7, 1.2, 3], 0.8),
    cheer: t => {
      const p = pumps(t, 0.42, 3), up = rise(1.5, 1.95, t), clap = up * 0.055 * (1 + sin(t * 17))
      return act(stand({ lean: -4 + 4 * p, chest: 6 * (1 - up), grip: [0.40 - 0.29 * up + clap, 0.98 + 0.66 * up, 0.10 + 0.28 * up], dir: [0.35 - 0.2 * up, -0.30 + 1.2 * up, 0.85 - 0.75 * up], elbow: [0.8, -0.4, -0.3], off: [-0.03 - 0.05 * (1 - p) - clap, 1.30 + 0.36 * up, 0.165 + 0.13 * (1 - p) * (1 - up) + 0.20 * up] }), [0, 1.9, 3], 1.1 * (1 - up), (0.5 + 0.4 * p) * (1 - up))
    },
  },
  // Relaxed and narrow; rests the racket on his shoulder; arms spread, palms up.
  yuki: {
    ready: ready({ lean: 21, sink: 0.12, grip: [0.22, 1.04, 0.42], dir: [-0.34, 0.60, 0.72], off: [-0.32, 1.12, 0.32] }), wide: -0.015, bounce: 0.007, pace: 3.6,
    wait: t => act(stand({ lean: 0, hip: -8, chest: -4, roll: -3, sink: 0.03, grip: [0.36, 1.51, 0.06], dir: [0.10, 0.80, -0.55], face: [0.9, 0.2, 0.2], elbow: [0.30, -0.86, 0.58], off: [-0.27, 0.89 + 0.01 * sin(t * 2), 0.06] }), [-0.8, 1.5, 3]),
    cheer: t => { const o = rise(0.1, 0.55, t); return act(stand({ lean: -6, grip: [0.31 + 0.17 * o, 0.88 + 0.34 * o, 0.10 + 0.12 * o], dir: [0.75, 0.42, 0.40], face: [0, 0.9, 0.2], elbow: [0.4, -0.8, -0.5], off: [-0.28 - 0.20 * o, 0.90 + 0.32 * o, 0.10 + 0.13 * o] }), [0.9 * sin(t * 1.4), 1.8, 3], -0.2, 0.2) },
  },
  // Light on her feet, racket low and loose; twirls it; a bow over joined hands.
  yin: {
    ready: ready({ lean: 19, sink: 0.10, grip: [0.26, 0.98, 0.38], dir: [-0.36, 0.42, 0.82], off: [-0.30, 1.08, 0.26] }), wide: -0.02, bounce: 0.012, pace: 6,
    wait: t => act(stand({ lean: 4, roll: 3, hip: 6, grip: [0.25, 1.16, 0.38], dir: [0.00 + 0.30 * sin(t * 5), 0.70, 0.50 + 0.30 * sin(t * 5 + 1.57)], elbow: [0.91, -0.71, -0.2], off: [-0.26, 0.90, 0.08] }), [0.3, 1.3, 2], 0, 0, 1.5 * sin(t * 5)),
    cheer: t => { const j = rise(0.15, 0.5, t), b = rise(0.6, 0.95, t) * (1 - rise(1.6, 2.0, t)); return act(stand({ lean: 2 + 26 * b, sink: 0.02 + 0.03 * b, grip: [0.40 - 0.265 * j, 0.96 + 0.42 * j - 0.05 * b, 0.13 + 0.19 * j + 0.07 * b], dir: [0.35, 0.86, 0.10], face: [0.8, 0, 0.5], elbow: [0.78, -0.67, 0.08], off: [-0.22 + 0.24 * j, 0.98 + 0.45 * j - 0.05 * b, 0.11 + 0.21 * j + 0.07 * b] }), [0, 1.5 - 0.8 * b, 2.4], -0.3) },
  },
  // Solid and patient, elbows in; leans on her knee for breath; both arms thrown up.
  yong: {
    ready: ready({ lean: 27, sink: 0.17, grip: [0.21, 1.03, 0.44], dir: [-0.26, 0.56, 0.78], off: [-0.21, 1.08, 0.40] }), wide: 0.03, bounce: 0.006, pace: 3,
    wait: t => act(stand({ lean: 30, sink: 0.09, off: [-0.17, 0.74 + 0.008 * sin(t * 3), 0.27], grip: [0.27, 0.82, 0.30], dir: [0.05, -0.55, 0.80] }), [0, 0.9, 2]),
    cheer: t => { const o = rise(0.1, 0.4, t), p = pumps(t, 0.5, 3); return act(stand({ lean: -9 * o, sink: 0.02 + 0.04 * p, grip: [0.36, 0.86 + 0.88 * o - 0.05 * p, 0.20], dir: [0.18, 0.95, 0.10], face: [0, 0, 1], elbow: [1, 0.50, -0.50], off: [-0.33, 0.92 + 0.88 * o - 0.05 * p, 0.10] }), [0, 2.1, 3], 1.1, 0.8 * o) },
  },
  // On her toes, free hand high; fixes her hair; the shout, bent over two fists.
  marinn: {
    ready: ready({ lean: 25, sink: 0.145, grip: [0.24, 1.12, 0.43], dir: [-0.16, 0.70, 0.68], off: [-0.33, 1.26, 0.38] }), wide: 0.03, bounce: 0.014, pace: 8,
    wait: t => { const u = rise(0.3, 0.8, t % 4) * (1 - rise(2.2, 2.7, t % 4)); return act(stand({ lean: 5, chest: 6 * sin(t * 1.3), off: [-0.27 + 0.14 * u, 0.92 + 0.80 * u, 0.10 - 0.02 * u] }), [0.6 * sin(t * 0.9), 1.4, 3], 0.3) },
    cheer: t => { const o = rise(0.05, 0.3, t), s = 0.012 * sin(t * 40) * exp(-t * 0.8), p = pumps(t, 0.6, 3); return act(stand({ lean: 22 * o - 8 * p, sink: 0.10 * o + 0.03 * p, chest: 14, hip: 8, grip: [0.33, 1.14 + s, 0.32], dir: [0.20, 0.72, 0.62], face: [0.9, 0, 0.3], elbow: [0.9, 0, -0.72], off: [-0.24, 1.24 + 0.14 * p + s, 0.34] }), [0, 1.75, 3], 1.2, o) },
  },
  // Up on her toes with the racket before her face, as at the net in doubles; fingertips drum beside the rim; two hops with small fists.
  shinda: {
    ready: ready({ lean: 23, sink: 0.12, grip: [0.20, 1.16, 0.46], dir: [-0.14, 0.78, 0.60], off: [-0.25, 1.16, 0.40] }), wide: 0.0, bounce: 0.013, pace: 7.5,
    wait: t => act(stand({ lean: 5, roll: 2, hip: 4, grip: [0.20, 1.05, 0.28], dir: [-0.62, 0.62, 0.42], face: [0.3, 0.2, -0.9], elbow: [0.66, -0.73, -0.2], off: [-0.32, 1.30 + 0.018 * sin(t * 7), 0.44] }), [0.35 * sin(t * 0.8), 1.35, 2.5]),
    cheer: t => { const o = rise(0.05, 0.35, t), p = pumps(t, 0.5, 2); return act(stand({ lean: 3 + 5 * p, sink: 0.03 + 0.05 * p, grip: [0.29, 0.90 + 0.34 * o - 0.08 * p, 0.28], dir: [0.16, 0.90, 0.30], face: [0.9, 0, 0.3], elbow: [0.9, -0.5, -0.4], off: [-0.22, 0.95 + 0.38 * o - 0.08 * p, 0.32] }), [0.3 * sin(t * 2), 1.5, 3], 1, 0.4 * p) },
  },
  // Loose, one shoulder low, the racket anywhere; wipes his brow, out of breath; a dance with both arms up.
  mixy: {
    ready: ready({ lean: 20, sink: 0.13, roll: 3, grip: [0.29, 0.96, 0.40], dir: [-0.40, 0.34, 0.85], off: [-0.34, 1.00, 0.30] }), wide: 0.02, bounce: 0.008, pace: 4.2,
    wait: t => { const u = rise(0.6, 1.1, t % 5) * (1 - rise(2.6, 3.1, t % 5)); return act(stand({ lean: 9 - 4 * u + 1.5 * sin(t * 4.5), roll: -2, sink: 0.03, hip: -6, off: [-0.28 + 0.13 * u, 0.90 + 0.80 * u, 0.06 + 0.16 * u], grip: [0.32, 0.84, 0.08] }), [0.2, 1.3, 3]) },
    cheer: t => { const o = rise(0.1, 0.5, t), w = sin(t * 7); return act(stand({ lean: -3, roll: 5 * w * o, hip: 9 * w * o, chest: -7 * w * o, sink: 0.05 + 0.02 * w * w, grip: [0.38, 0.90 + (0.60 + 0.08 * w) * o, 0.16], dir: [0.22, 0.92, 0.12], face: [0, 0, 1], elbow: [1, -0.2, -0.3], off: [-0.38, 0.92 + (0.60 - 0.08 * w) * o, 0.16] }), [0.5 * w, 1.8, 3], 0.5, 0.35 * o) },
    // Swings the free arm round over his head like a scarf in the stands, low on wide feet and rocking from one to the other. Then he stands up and shrugs, arms wide, to one side: what was that?
    taunt: t => {
      const u = rise(1.2, 1.5, t), on = 1 - u, w = sin(BEAT * t), b = sin(BEAT * t) ** 2, shrug = u * sin(PI * max(0, min(1, (t - 1.5) / 0.22))) ** 2 + u * sin(PI * max(0, min(1, (t - 1.78) / 0.22))) ** 2
      return dance({
        sink: (0.13 + 0.05 * b) * on + 0.03 * u - 0.02 * shrug, lean: 12 * on - 10 * u, roll: -11 * w * on, hip: -18 * w * on, chest: 14 * w * on, turn: -32 * u,
        off: [-0.42 + 0.19 * Math.cos(1.5 * BEAT * t) * on - 0.18 * u, 1.76 * on + (1.16 + 0.17 * shrug) * u, 0.33 + 0.15 * sin(1.5 * BEAT * t) * on - 0.09 * u],
        grip: [0.48 + 0.10 * u, 1.00 + 0.08 * b * on + (0.14 + 0.17 * shrug) * u, 0.10 + 0.10 * u], dir: [0.75, 0.10 + 0.25 * u, 0.45], elbow: [0.7, -0.7, -0.4],
      }, { eye: [-0.3 * on + 0.9 * u, 1.6, 2.6], sway: -0.11 * w * on, heel: [0.6 * max(0, w) * on, 0.6 * max(0, -w) * on], feet: [[-0.13 * on, 0], [0.13 * on, 0]], fist: 0.9 * on - 0.4 * u, effort: 0.8 * on })
    },
  },
  // Low and quiet, racket ready on either side; gets his breath back with a hand on his hip; one fist, held, and a nod.
  minh: {
    ready: ready({ lean: 28, sink: 0.175, grip: [0.24, 1.01, 0.46], dir: [-0.20, 0.52, 0.82], off: [-0.27, 1.06, 0.38] }), wide: 0.035, bounce: 0.007, pace: 3.8,
    wait: t => act(stand({ lean: 9 + 1.5 * sin(t * 2.6), hip: 5, sink: 0.03, off: [-0.205, 0.99, 0.03], grip: [0.35, 0.87, 0.16] }), [-0.3, 1.2, 3], 0.3),
    cheer: t => { const o = rise(0.1, 0.45, t), n = pumps(t, 0.6, 2); return act(stand({ lean: 5 + 5 * n, sink: 0.03 + 0.02 * n, grip: [0.34, 0.86, 0.12], off: [-0.27 + 0.02 * o, 0.92 + 0.38 * o - 0.06 * n, 0.10 + 0.20 * o], elbow: [0.6, -0.5, -0.6] }), [0, 1.5 - 0.35 * n, 3], 1.1 * o, 0.3 * n) },
  },
}
