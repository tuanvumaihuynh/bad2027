// What makes each player look like themselves. Lengths are in millimetres and
// heights are measured from ear height (y = 1.7 m), as explained in sculpt.ts.
import type { PlayerId } from "../roster"
import type { V3 } from "./sculpt"

export interface Face {
  skin: string, lip: string, iris: string
  // Where the features sit: the common face is slid to these heights.
  chinY: number, mouthY: number, noseY: number, eyeY: number, top: number
  // Front silhouette (half widths) and side silhouette (depths).
  neckBase: number, neckW: number, jawW: number, cheekW: number, templeW: number, skullW: number
  chinZ: number, lipF: number, browZ: number, foreZ: number, backZ: number
  chinP: number, jawUp: number, jawK: number // squareness of the chin, rise of the jaw towards the ear, and where it rises
  chin: number, chinW: number, cleft: number, muzzle: number
  cheek: number, full: number, hollow: number, temple: number, fold: number
  dimple: number // the long crease down the cheek beside the mouth
  brow: number, socket: number
  throat: number // how far the voice box stands out
  eyeX: number, eyeW: number, lidUp: number, lidLo: number, slant: number, eyeIn: number
  hood: number, crease: number, bag: number, lash: number, irisR: number
  browY: number, browIn: number, browOut: number, browTall: number, browSlant: number, browArch: number
  noseW: number, noseH: number, bridge: number, bridgeW: number, tipW: number, ball: number, wing: number, tipUp: number, hump: number
  mouthW: number, upH: number, loH: number, lipZ: number, smile: number, gape: number
  ear: number, earOut: number
  beard: number, moustache: number, blush: number
  browColor?: string // when it is not the hair's
  mole: V3 // x, y, radius
  bend: Record<string, number> // how the common head of base.ts changes, by name
}
export interface Clumps {
  n: number, from: [number, number], to: [number, number], both?: boolean // angle and height; `both` mirrors the angles
  len: [number, number], wide: number, lift: number, comb: V3, mess: number, bend: V3, dim?: number, peak?: number, sway?: number, part?: number
  back?: boolean                        // combed from the hairline to where the hair is tied
  low?: boolean                         // grows on clipped sides too
  drape?: number                        // a long lock that hangs down this far from the skin
}
export interface Hair {
  color: string, tips?: string, shine: number, fade: number, ramp: number
  line: number[][]                      // hairline: angle from the front, height
  cap: [number, number, number, number] // thickness at the front, top, sides, back
  under?: [number, number]              // clipped below this height on the sides, over this distance
  clipped?: boolean                     // clipped below the headband
  pins?: [number, number, number][]     // hair slides: angle, height and tilt
  clumps: Clumps[]
  pull?: V3                             // the point the hair is tied to
  bun?: { at: V3, r: number, wisps: number }
  tail?: { at: V3, out: V3, len: number, r: number }
  tie?: { at: V3, axis: V3, r: number, thick: number, color: string }
  band?: { front: number, back: number, tall: number, color: string, stripe?: string, tails?: string }
  knot?: V3                             // where a tied headband's loose ends hang from
  buzz?: number                         // how solid clipped hair looks, 0 to 1
  studs?: "stud" | "hoop"
}

const MAN: Face = {
  skin: "#cf9b74", lip: "#b0705f", iris: "#3a2114",
  chinY: -74, mouthY: -37, noseY: -16, eyeY: 22, top: 137,
  neckBase: 54, neckW: 46, jawW: 55, cheekW: 68, templeW: 69, skullW: 73,
  chinZ: 82, lipF: 88, browZ: 95, foreZ: 93, backZ: -101,
  chinP: 2.1, jawUp: 28, jawK: 0.95,
  chin: 4, chinW: 14, cleft: 0, muzzle: 3,
  cheek: 4, full: 0, hollow: 2, temple: 2, fold: 0.5, dimple: 0,
  brow: 2.5, socket: 6, throat: 4,
  eyeX: 32, eyeW: 14.8, lidUp: 5.5, lidLo: 3.4, slant: 1.2, eyeIn: 6,
  hood: 1.4, crease: 2.4, bag: 0.5, lash: 0.9, irisR: 6.1,
  browY: 39, browIn: 13, browOut: 52, browTall: 3.8, browSlant: 1, browArch: 2,
  noseW: 17, noseH: 19, bridge: 4, bridgeW: 6, tipW: 9.5, ball: 3, wing: 7, tipUp: 0, hump: 0,
  mouthW: 25, upH: 5.5, loH: 7.5, lipZ: 3, smile: -0.4, gape: 0,
  ear: 0.82, earOut: 28,
  beard: 0.08, moustache: 0.05, blush: 0.25, mole: [0, 0, 0],
  bend: { sex: 1 },
}
const WOMAN: Face = {
  ...MAN, throat: 1, neckBase: 45, neckW: 37, jawW: 46, cheekW: 66, templeW: 67, skullW: 71, top: 137, chinY: -71, chinZ: 80, foreZ: 92, browZ: 91,
  chinP: 2.0, chin: 3, chinW: 10, brow: 0.8, socket: 4.5, hollow: 0, full: 2.5, temple: 0.5, fold: 0,
  noseW: 15, noseH: 16.5, tipW: 8.5, ball: 2.6, wing: 5.5, browTall: 2.5, eyeW: 15.4, lidUp: 6.6, lidLo: 4, irisR: 6.8, lash: 1.8,
  mouthW: 22, upH: 5.5, loH: 7.5, lip: "#c4746a", ear: 0.71, earOut: 22, beard: 0, moustache: 0, blush: 0.4, bend: { sex: -1 },
}
// Loose strands in front of the ears.
const wisps = (n: number, len: [number, number]): Clumps => ({ n, from: [60, 40], to: [70, 58], both: true, len, wide: 2.8, lift: 0.3, comb: [0, -1, 0.12], mess: 0.16, bend: [0, -2, 1.5], dim: 0.6, peak: 0.95, sway: 1.1 })
// Hairlines: a square front, a dip at the temples, sideburns, round the ear, nape.
const lineM = (front: number, temple: number, burn = -4): number[][] => [[0, front], [22, front + 1], [38, front - 3], [47, temple], [56, 44], [66, 30], [76, burn], [84, burn], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]]

const sides = (n: number, len: [number, number], low = 40): Clumps => ({ n, from: [50, low], to: [180, 92], both: true, len, wide: 4, lift: 0.2, comb: [0, -0.7, -0.5], mess: 0.3, bend: [0, -3, 0], dim: 0.5, peak: 0.68, sway: 0.1 })

export const HEADS: Record<PlayerId, { face: Face, hair: Hair }> = {
  // Lean diamond face, high cheekbones over hollows, narrow eyes, short black spikes.
  wey: {
    face: {
      ...MAN, skin: "#bb8a6c", neckW: 43, chinY: -91, mouthY: -52.5, noseY: -27.5, jawW: 57, cheekW: 69.5, templeW: 71, skullW: 73, chinP: 2, jawUp: 21, jawK: 1.45, chin: 5, chinW: 13,
      cheek: 6, hollow: 3.2, temple: 3.5, fold: 1.6, muzzle: 5, eyeW: 14, lidUp: 4.8, lidLo: 3.4, slant: 1.6, hood: 2.2, crease: 2.8, browY: 34, browTall: 4.4, browSlant: 2, browArch: 2.2, browIn: 12, browOut: 56, browColor: "#1d1613",
      noseW: 20, noseH: 18.5, tipW: 10.5, ball: 3.8, wing: 7.5, mouthW: 26, upH: 6.8, loH: 9.2, smile: -0.4, gape: 0, ear: 0.82, earOut: 38, lip: "#8c4f4b", lipZ: 2.4, beard: 0.14, moustache: 0.14, blush: 0.4,
      bend: { sex: 1.3, west: 0.25, weight: -0.3, "cheek-bones": 0.35, "cheek-volume": -0.7, "chin-width": 0.3, "nose-scale-depth": 0.45, "nose-point": 0.3, "ear-wing": 0.4, "mouth-scale-depth": 0.5, "mouth-lowerlip-volume": 0.5, "mouth-upperlip-volume": 0.5 },
    },
    hair: { color: "#2b201a", tips: "#3f3027", shine: 0.5, fade: 14, ramp: 26, line: [[0, 88], [12, 89], [26, 91], [36, 92], [45, 78], [54, 54], [64, 32], [74, -4], [84, -8], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 12, 1.5, 3], clumps: [
      // Short and ruffled: the front stands up and leans over the forehead, the sides lie close.
      { n: 110, from: [0, 88], to: [42, 99], both: true, len: [10, 17], wide: 2.3, lift: 1, comb: [0.3, 0.5, 0.8], mess: 0.6, bend: [0, -3, 2] },
      { n: 180, from: [0, 97], to: [40, 133], both: true, len: [16, 25], wide: 2.8, lift: 0.9, comb: [0.2, 0.6, 0.7], mess: 0.6, bend: [0, -3, 2] },
      { n: 90, from: [34, 88], to: [80, 133], both: true, len: [13, 21], wide: 2.7, lift: 0.7, comb: [0, 0.5, 0.2], mess: 0.7, bend: [0, -2, 0] },
      { n: 120, from: [70, 86], to: [180, 133], both: true, len: [13, 22], wide: 2.9, lift: 0.75, comb: [0, 0.1, -0.5], mess: 0.6, bend: [0, -2, 0], dim: 0.6 },
      { n: 150, from: [44, 30], to: [180, 92], both: true, len: [9, 15], wide: 2.1, lift: 0.75, comb: [0, -0.7, -0.5], mess: 0.45, bend: [0, -1, 0], dim: 0.45, peak: 0.6 }] },
  },
  // Broad square face, heavy brows that rise outwards, moustache, boxy crew cut.
  dang: {
    face: {
      ...MAN, iris: "#4a2b1a", blush: 0.55, irisR: 6.3, ball: 3.6, eyeX: 31, skin: "#b5866a", chinY: -80.5, mouthY: -38.5, noseY: -19, top: 140, jawW: 54.5, cheekW: 68.5, templeW: 71, skullW: 73, chinP: 2.5, jawUp: 18, jawK: 1.6, chin: 5, chinW: 14, cheek: 6, hollow: 3.4, full: 0, temple: 2,
      brow: 3, socket: 6, eyeW: 13.6, lidUp: 4.4, lidLo: 2.7, slant: 1.6, hood: 2.2, crease: 1.5, browY: 33.7, browTall: 4.6, browSlant: 4, browArch: 3.2, browIn: 13, browOut: 54,
      noseW: 20, noseH: 17, bridge: 5, bridgeW: 7, tipW: 11.5, mouthW: 26, upH: 7.6, loH: 9.4, lipZ: 3.3, smile: 0.2, gape: 0, beard: .42, moustache: .85, ear: 0.82, earOut: 30, lip: "#8c4c47", wing: 7,
      bend: { sex: 1.3, west: 0.35, "nose-scale-depth": 0.45, "nose-width1": -0.3, "nose-point": 0.3, "cheek-bones": 0.5, "cheek-volume": -0.5, "chin-prominent": 0.4, "chin-width": 0.4, "eyebrows-trans": -0.3, "ear-wing": 0.4 },
    },
    hair: { color: "#211d1a", shine: 0.5, fade: 30, ramp: 8, line: [[0, 84], [10, 85], [22, 90], [31, 91], [42, 74], [52, 52], [64, 28], [74, -6], [84, -10], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 9, 2, 3], under: [34, 50], buzz: 0.9, clumps: [
      // A crest swept up and to the middle, highest over the forehead, above sides cut to bristles.
      { n: 90, from: [0, 84], to: [36, 97], both: true, len: [13, 27], wide: 2.3, lift: 1.1, comb: [0, 1, 0.5], part: -0.4, mess: 0.75, bend: [0, 0, -4] },
      { n: 158, from: [0, 96], to: [30, 133], both: true, len: [20, 32], wide: 2.6, lift: 0.95, comb: [0, 1, 0.35], part: -0.5, mess: 0.6, bend: [0, 0, -3] },
      { n: 130, from: [26, 88], to: [75, 133], both: true, len: [11, 21], wide: 2.6, lift: 0.7, comb: [0, 1, 0.1], part: -0.9, mess: 0.55, bend: [0, 0, 0] },
      { n: 130, from: [60, 90], to: [180, 133], both: true, len: [12, 22], wide: 1.9, lift: 0.3, comb: [0, 0.5, -0.8], mess: 0.45, bend: [0, 0, 0], dim: 0.5 },
      { n: 150, from: [40, 48], to: [180, 92], both: true, len: [5, 10], wide: 1.5, lift: 0.25, comb: [0, -0.5, -0.6], mess: 0.4, bend: [0, 0, 0], dim: 0.3, peak: 0.5, low: true }] },
  },
  // Soft oval face, wide cheeks, smiling eyes, thick wavy hair pushed up and back.
  hidaya: {
    face: {
      ...MAN, skin: "#a6724f", lip: "#8f4c48", chinY: -94, mouthY: -51, noseY: -25, jawW: 60.5, cheekW: 73, templeW: 71.5, skullW: 73, chinP: 2.5, jawUp: 21, jawK: 1.45, cheek: 4.5, full: 3.5, hollow: 0, fold: 1.2, blush: 0.3,
      eyeW: 13.8, lidUp: 5.4, lidLo: 3.8, slant: 0.4, hood: 1.8, crease: 3, bag: 1.4, browY: 38, browTall: 4, browSlant: 3.4, browArch: 3.4, browIn: 15, browOut: 55,
      noseW: 22.5, noseH: 17, bridge: 2.5, bridgeW: 7, tipW: 12, ball: 4, wing: 8.5, mouthW: 26, upH: 7, loH: 8.6, lipZ: 3, smile: 0.4, gape: 0, ear: 0.86, earOut: 30, beard: 0.14, moustache: 0.34, mole: [-39, 4, 0.7],
      bend: { sex: 1, west: 0.15, weight: 0.3, "head-square": 0.35, "chin-width": 0.6, "nose-point-width": 0.6, "nose-flaring": 0.5, "nose-base": 0.3, "nose-volume": 0.3, "nose-scale-depth": 0.35, "mouth-scale-depth": 0.3, "ear-wing": 0.3 },
    },
    hair: { color: "#17120f", tips: "#261e1a", shine: 0.65, fade: 10, ramp: 22, line: [[0, 92], [14, 93], [28, 95], [38, 93], [45, 72], [55, 50], [64, 32], [74, -14], [84, -16], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 12, 3, 5], clumps: [
      // Thick soft hair pushed up and a little forward, without a parting.
      { n: 170, from: [0, 92], to: [46, 106], both: true, len: [22, 34], wide: 3.2, lift: 0.95, comb: [0.35, 1, 0.1], mess: 0.7, bend: [1, -4, -4], dim: 0.6, sway: 0.3 },
      { n: 200, from: [0, 105], to: [180, 134], both: true, len: [20, 30], wide: 3.4, lift: 0.9, comb: [0.3, 0.5, -0.3], mess: 0.9, bend: [0, -6, 0], dim: 0.6, sway: 0.2 },
      { n: 150, from: [46, 20], to: [180, 104], both: true, len: [14, 21], wide: 2.8, lift: 0.8, comb: [0, -0.8, -0.5], mess: 0.35, bend: [0, -4, 0], dim: 0.5, peak: 0.7, sway: 0.1 }] },
  },
  // Long face, square chin, pale deep-set eyes, straight nose, sandy hair brushed up.
  axelson: {
    face: {
      ...MAN, skin: "#d3957f", lip: "#b06c64", iris: "#8195a0", chinY: -94, mouthY: -43, noseY: -21.5, jawW: 55, cheekW: 68.5, templeW: 69.5, skullW: 72, chinP: 2.4, jawUp: 24, jawK: 1.4, chin: 6, chinW: 15, cheek: 4, hollow: 3.2, full: 0.5,
      brow: 6.2, socket: 11, eyeIn: 10.5, eyeX: 31, eyeW: 13.6, lidUp: 4.6, lidLo: 3.2, slant: -0.6, hood: 3.4, crease: 1.4, lash: 0.5, browY: 33, browTall: 2.3, browSlant: 2, browArch: 1, browColor: "#8c6a52", browIn: 13, browOut: 53, irisR: 6,
      noseW: 16.5, noseH: 24, bridge: 7.5, bridgeW: 5.4, tipW: 7.6, ball: 2.6, wing: 5.6, tipUp: 0.6, mouthW: 29, upH: 3, loH: 5.6, smile: 1.3, gape: 0, blush: 0.75, ear: 0.9, earOut: 42, beard: 0.14, lipZ: 2, moustache: 0.1, dimple: 0.5, fold: 1.8, muzzle: 4,
      bend: { sex: 1.2, west: 1, age: 0.3, weight: -0.4, "head-rectangular": 0.2, "cheek-volume": -0.5, "chin-width": 0.1, "chin-prominent": 0.4, "nose-width1": -0.3, "nose-width2": -0.4, "nose-scale-depth": 0.3, "nose-point": 0.4, "eye-bag": 0.3, "ear-wing": 0.7, "mouth-dimples": 0.5 },
    },
    hair: { color: "#4c3c2f", tips: "#68533f", shine: 0.45, fade: 12, ramp: 18, line: [[0, 93], [14, 94], [26, 98], [36, 98], [46, 78], [56, 50], [66, 32], [76, -4], [84, -4], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 9, 1.5, 2.5], clumps: [
      // Fine short hair swept across, thin at the temple corners.
      { n: 140, from: [0, 93], to: [44, 106], both: true, len: [18, 27], wide: 2.2, lift: 0.6, comb: [-0.7, 0.9, 0.2], mess: 0.5, bend: [-2, -4, -2], dim: 0.65, sway: 0.2 },
      { n: 190, from: [0, 105], to: [180, 134], both: true, len: [16, 25], wide: 2.5, lift: 0.5, comb: [-0.4, 0.3, -0.6], mess: 0.4, bend: [0, -4, 0], dim: 0.65, sway: 0.15 },
      { n: 160, from: [46, 25], to: [180, 104], both: true, len: [9, 15], wide: 2.1, lift: 0.6, comb: [0, -0.8, -0.5], mess: 0.35, bend: [0, -2, 0], dim: 0.5, peak: 0.65 }] },
  },
  // High receding forehead, strong straight brows, long nose, square cleft chin.
  gaade: {
    face: {
      ...MAN, skin: "#cb987b", lip: "#a8655b", iris: "#5b5238", chinY: -95, mouthY: -48, noseY: -23, jawW: 57, cheekW: 68.5, templeW: 69, skullW: 73, chinP: 2.6, jawUp: 19, jawK: 1.6, chin: 6, chinW: 19, cleft: 1.6, cheek: 4.5, hollow: 3.5, temple: 3, fold: 1.4,
      brow: 6, socket: 9, eyeIn: 8.5, eyeX: 31, eyeW: 13, lidUp: 4.8, lidLo: 3.4, slant: -0.4, hood: 2.2, crease: 1.8, lash: 0.5, browY: 36, browTall: 3, browSlant: 1.4, browArch: 1.6, browColor: "#6a5039", browIn: 12, browOut: 54,
      noseW: 17, noseH: 22.5, bridge: 10, bridgeW: 6.5, tipW: 9, ball: 2.6, wing: 6.6, tipUp: -1, hump: 1.4, mouthW: 27, upH: 4, loH: 6.4, smile: 0, gape: 0, blush: 0.55, ear: 0.9, earOut: 36, beard: 0.24, moustache: 0.25, lipZ: 2.2,
      bend: { sex: 1.3, west: 1, weight: -0.5, "head-rectangular": 0.3, "cheek-bones": 0.1, "cheek-volume": -0.6, "chin-width": 0.6, "chin-cleft": 0.5, "nose-scale-depth": 0.25, "nose-hump": 0.3, "nose-width1": -0.2, "nose-width2": -0.3, "forehead-temple": -0.3 },
    },
    hair: { color: "#5d4930", tips: "#7f6b47", shine: 0.35, fade: 14, ramp: 20, line: [[0, 94], [12, 95], [24, 101], [36, 102], [47, 82], [57, 50], [66, 34], [76, 0], [84, 0], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 7, 2, 3], clumps: [
      // Short, dry and fair, standing straight up over receding corners.
      { n: 150, from: [0, 94], to: [40, 108], both: true, len: [17, 26], wide: 2, lift: 1.1, comb: [0.2, 1, 0.1], mess: 0.7, bend: [0, 0, -2], dim: 0.6 },
      { n: 200, from: [0, 106], to: [180, 134], both: true, len: [12, 20], wide: 2.4, lift: 1.1, comb: [0, 0.6, -0.2], mess: 0.8, bend: [0, -1, 0], dim: 0.6 },
      { n: 160, from: [46, 30], to: [180, 106], both: true, len: [8, 14], wide: 2, lift: 0.6, comb: [0, -0.7, -0.5], mess: 0.35, bend: [0, -2, 0], dim: 0.5, peak: 0.65 }] },
  },
  // Narrow pointed chin, long nose, slim brows, thick wet spikes, a mole on the cheek.
  momoto: {
    face: {
      ...MAN, skin: "#c8926f", lip: "#a95650", chinY: -94, mouthY: -51.5, noseY: -30, jawW: 56.5, cheekW: 69.5, templeW: 69.5, skullW: 73, chinP: 2.6, jawUp: 20, jawK: 1.5, chin: 5, chinW: 11, cheek: 5, hollow: 2.8, muzzle: 4, blush: 0.4,
      eyeW: 13.8, lidUp: 5.3, lidLo: 3.5, slant: 1, hood: 1.4, crease: 2.4, browY: 39.5, browTall: 4.6, browSlant: 1, browArch: 1.4, browIn: 13, browOut: 54, browColor: "#3a281f",
      noseW: 19, noseH: 21, bridge: 6, bridgeW: 6, tipW: 10.5, ball: 3, wing: 7.2, tipUp: -1, mouthW: 26, upH: 6, loH: 9, lipZ: 2.8, smile: -0.8, gape: 0, ear: 0.85, earOut: 34, mole: [-28, 5.5, 1.7],
      bend: { sex: 1.1, west: 0.3, "head-square": 0.2, "cheek-volume": -0.4, "chin-width": 0.5, "nose-scale-depth": 0.5, "nose-point": 0.4, "nose-width1": -0.2, "mouth-cupidsbow": 0.3 },
    },
    hair: { color: "#14110f", tips: "#241d19", shine: 0.7, fade: 14, ramp: 22, line: [[0, 93], [14, 94], [28, 95], [40, 86], [50, 64], [60, 42], [68, 26], [76, -6], [84, -6], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 11, 2, 3.5], clumps: [
      // Wet strands pushed up and back from the brow, stiff at the crown.
      { n: 180, from: [0, 91], to: [46, 108], both: true, len: [22, 34], wide: 2.5, lift: 0.65, comb: [0.1, 1, -0.2], part: 0.5, mess: 0.5, bend: [0, -2, -4], dim: 0.8, sway: 0.3 },
      { n: 200, from: [0, 104], to: [180, 134], both: true, len: [18, 30], wide: 2.7, lift: 1.15, comb: [0.2, 0.4, -0.5], part: 0.5, mess: 0.6, bend: [0, -5, -2], dim: 0.7, sway: 0.2 },
      { n: 60, from: [42, 78], to: [66, 104], both: true, len: [18, 28], wide: 2.4, lift: 0.9, comb: [0, 0, 0], part: 1, mess: 0.5, bend: [0, -8, -2], sway: 0.3 },
      // Three loose threads on the forehead.
      { n: 2, from: [14, 95], to: [44, 98], len: [18, 30], wide: 1.3, lift: 1.2, comb: [0.3, 0, 1], mess: 1.1, bend: [0, -16, -1], sway: 0.9 },
      { n: 150, from: [56, 30], to: [180, 104], both: true, len: [12, 19], wide: 2.3, lift: 0.5, comb: [0, -0.7, -0.5], mess: 0.35, bend: [0, -3, 0], dim: 0.5, peak: 0.68, sway: 0.1 }] },
  },
  // Broad face with full cheeks, arched brows, big ears, a tied black headband under parted hair.
  zia: {
    face: {
      ...MAN, skin: "#cb9a7c", lip: "#a8625a", chinY: -95, mouthY: -50, noseY: -23, jawW: 61.5, cheekW: 72.5, templeW: 71.5, skullW: 75, chinP: 2.7, jawUp: 19, jawK: 1.7, chin: 4, chinW: 16, cheek: 3.5, full: 4, hollow: 0, temple: 0, neckW: 50,
      eyeW: 13.8, lidUp: 5, lidLo: 3.5, slant: 1.4, hood: 1, crease: 2.2, browY: 37, browTall: 4, browSlant: 2.4, browArch: 4.6, browIn: 12, browOut: 54, blush: 0.5,
      noseW: 22, noseH: 18.5, tipUp: 1.5, bridge: 4, bridgeW: 7, tipW: 13.5, ball: 4.8, wing: 9.5, mouthW: 26.5, upH: 6, loH: 8.4, lipZ: 2.6, smile: -0.8, gape: 0, ear: 0.88, earOut: 40, mole: [-43, -47, 1],
      bend: { sex: 1.2, west: 0.15, muscle: 0.3, "head-square": 0.3, "chin-width": 0.6, "chin-prominent": 0.1, "nose-scale-depth": 0.3, "nose-base": 0.4, "nose-flaring": 0.4, "nose-point-width": 0.5, "nose-volume": 0.3, "mouth-scale-depth": 0.3, "ear-wing": 0.4 },
    },
    hair: { color: "#1b1613", tips: "#312822", shine: 0.75, fade: 14, ramp: 9, buzz: 0.82, line: lineM(71, 65, -2), cap: [11, 20, 10, 12], clipped: true, clumps: [
      { n: 200, from: [0, 98], to: [180, 133], both: true, len: [26, 36], wide: 3.6, lift: 0.45, comb: [0, -0.3, 0.5], part: 1, mess: 0.35, bend: [0, -6, 0], dim: 0.6 },
      // Two heavy curtains rise over the band and roll out to the temples.
      { n: 80, from: [3, 94], to: [40, 106], both: true, len: [24, 33], wide: 3.4, lift: 1.5, comb: [0, 0.9, 0.6], part: 1.3, mess: 0.3, bend: [0, -20, 2], sway: 0.5 },
      { n: 60, from: [38, 84], to: [70, 104], both: true, len: [22, 32], wide: 3.4, lift: 1, comb: [0, 0, 0.3], part: 0.6, mess: 0.3, bend: [0, -12, -6], sway: 0.4 },
      // A few locks hang over it on each side of the parting.
      { n: 7, from: [12, 94], to: [30, 99], both: true, len: [22, 30], wide: 2.4, lift: 2, comb: [0, 0.2, 1], part: 0.9, mess: 0.35, bend: [0, -14, -6], sway: 0.9 },
      { n: 100, from: [66, 62], to: [180, 96], both: true, len: [20, 28], wide: 3.4, lift: 0.3, comb: [0, -1, -0.2], mess: 0.3, bend: [0, -3, 0], dim: 0.45, peak: 0.8 }],
      band: { front: 72, back: 10, tall: 16, color: "#15161a" }, knot: [0, 6, -103] },
  },
  // Slim long face, straight nose, full lips, ash-brown hair swept off the forehead.
  yuki: {
    face: {
      ...MAN, browColor: "#3a2c25", skin: "#cf9f84", lip: "#aa5c5a", chinY: -93, mouthY: -50, noseY: -27, jawW: 56, cheekW: 73, templeW: 72, skullW: 75, chinP: 2.3, jawUp: 23, jawK: 1.35, chin: 3, chinW: 12, cheek: 6, hollow: 2.6, muzzle: 5, blush: 0.45,
      eyeW: 14.2, lidUp: 4.5, lidLo: 3, slant: 1.4, hood: 0.8, crease: 2.2, browY: 36, browTall: 4.4, browSlant: -0.6, browArch: 3.2, browIn: 11, browOut: 56, brow: 3.5,
      noseW: 18.5, noseH: 21, bridge: 7, bridgeW: 5.5, tipW: 9, ball: 2.8, wing: 5.8, tipUp: 0.6, mouthW: 28, upH: 5.2, loH: 8, lipZ: 4.6, smile: 0.9, gape: 0, ear: 0.84, earOut: 26, mole: [-24, -1, 0.8],
      bend: { sex: 1.1, west: 0.35, "cheek-bones": 0.8, "cheek-volume": -0.3, "chin-width": 0.3, "chin-prominent": 0.3, "nose-scale-depth": 0.6, "nose-point": 0.5, "nose-width1": -0.4, "nose-width2": -0.3, "mouth-scale-depth": 0.3 },
    },
    hair: { color: "#624d36", tips: "#8f7757", shine: 0.6, fade: 12, ramp: 20, line: [[0, 92], [18, 92], [34, 88], [44, 76], [54, 54], [66, 30], [76, -12], [84, -12], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [3, 13, 4, 6], clumps: [
      // Long soft locks lifted off the forehead and swept over from one side, above sides that hang to the ears.
      { n: 130, from: [0, 91], to: [40, 104], both: true, len: [32, 44], wide: 3.6, lift: 0.6, comb: [1, 0.7, 0], part: 0.3, mess: 0.3, bend: [5, -7, -4], dim: 0.65, sway: 0.6 },
      { n: 170, from: [0, 103], to: [90, 135], both: true, len: [30, 42], wide: 3.8, lift: 0.45, comb: [0.8, 0.2, -0.4], part: 0.6, mess: 0.3, bend: [2, -8, -2], dim: 0.65, sway: 0.4 },
      { n: 90, from: [90, 92], to: [180, 135], both: true, len: [28, 38], wide: 3.8, lift: 0.6, comb: [0, -0.4, -0.5], mess: 0.3, bend: [0, -12, 0], dim: 0.6, sway: 0.3 },
      { n: 12, from: [40, 84], to: [56, 92], len: [26, 36], wide: 2.4, lift: 0.6, comb: [0.3, -1, 0.3], mess: 0.3, bend: [0, -3, -1], dim: 0.55, sway: 0.9 },
      { n: 120, from: [44, 50], to: [180, 104], both: true, len: [22, 32], wide: 3.6, lift: 1.2, comb: [0, -1, -0.15], mess: 0.2, bend: [0, -4, 0], dim: 0.45, peak: 0.75, sway: 0.2 }] },
  },
  // Yellow headband, bun on the crown with a blue tie, clipped sides, wide cheekbones.
  yin: {
    face: {
      ...WOMAN, skin: "#bc8866", lip: "#a8635a", chinY: -89, mouthY: -47, noseY: -23, jawW: 57, cheekW: 73, templeW: 71.5, skullW: 73, chinP: 2.2, jawUp: 23, jawK: 1.25, cheek: 4.5, full: 3.5, hollow: 0.3, eyeW: 13.8, lidUp: 4.8, lidLo: 3.3, slant: 2, hood: 1.3, crease: 2, lash: 1.2, irisR: 6.3,
      browY: 37, browTall: 3.2, browSlant: 2, browArch: 4.6, browIn: 12, browOut: 54, noseW: 19, noseH: 15.5, bridge: 3, tipW: 10.5, ball: 3.4, wing: 6.4, mouthW: 28.5, upH: 5, loH: 7.8, smile: 1.6, gape: 0, ear: 0.82, earOut: 38, lipZ: 2.4, blush: 0.35,
      bend: { sex: -0.25, west: 0.1, muscle: 0.2, "cheek-bones": 0.5, "chin-width": 0.3, "nose-point-width": 0.4, "nose-flaring": 0.4, "nose-scale-depth": 0.2, "ear-wing": 0.5 },
    },
    hair: { color: "#17130f", shine: 0.7, fade: 26, buzz: 0.8, ramp: 8, line: [[0, 76], [30, 76], [44, 68], [54, 52], [64, 40], [76, 8], [84, 6], [90, 24], [102, 32], [116, 8], [130, -26], [150, -44], [180, -46]], cap: [2, 4, 2, 3], clipped: true, clumps: [],
      pull: [0, 127, -80], bun: { at: [0, 141, -91], r: 23, wisps: 34 }, tie: { at: [0, 130, -80], axis: [0, 0.6, -0.8], r: 14, thick: 3, color: "#22b8cf" }, band: { front: 76, back: 33, tall: 20, color: "#f2c90c" }, studs: "stud" },
  },
  // Round soft face, sleepy single-lidded eyes, full lips, patterned headband, low ponytail.
  yong: {
    face: {
      ...WOMAN, skin: "#d0a184", lip: "#b76a66", chinY: -87, mouthY: -48.5, noseY: -25, jawW: 53.5, cheekW: 73, templeW: 72, skullW: 74, chinP: 2, jawUp: 24, jawK: 1.1, cheek: 4, full: 6.5, eyeW: 14, lidUp: 4.4, lidLo: 3, slant: 1.6, hood: 2.8, crease: 1.6, lash: 1.2, socket: 3, eyeIn: 5,
      browY: 40, browTall: 3.6, browSlant: 1.6, browArch: 1.2, browIn: 12, browOut: 56, browColor: "#2c211c", noseW: 17.5, noseH: 16.5, bridge: 2, bridgeW: 8, tipW: 12, ball: 5.2, wing: 6.4, mouthW: 24.5, upH: 7, loH: 9.8, lipZ: 5.4, smile: 0.6, gape: 0, ear: 0.72, earOut: 24, mole: [-10, 4, 0.9],
      bend: { sex: -0.9, "cheek-volume": 0.5, weight: 0.15, "chin-prominent": 0.2, "nose-point-width": 0.6, "nose-volume": 0.3, "nose-scale-depth": 0.15, "mouth-scale-depth": 0.5, "mouth-lowerlip-volume": 0.4 },
    },
    hair: { color: "#16120f", shine: 0.6, fade: 3, ramp: 14, line: [[0, 78], [24, 77], [40, 70], [52, 56], [62, 44], [72, 16], [82, 14], [90, 26], [102, 32], [116, 8], [130, -26], [150, -46], [180, -48]], cap: [3, 5, 5, 6], clumps: [wisps(16, [52, 72])],
      pull: [0, 8, -108], tail: { at: [0, 6, -106], out: [0, 0.05, -1], len: 150, r: 23 }, tie: { at: [0, 6, -108], axis: [0, 0, 1], r: 10, thick: 3, color: "#20242c" }, band: { front: 74, back: 26, tall: 21, color: "#232a5c", stripe: "#c23a50", tails: "#f3f3f5" }, knot: [0, 24, -112], studs: "hoop" },
  },
  // Big round eyes under arched brows, strong nose, wide mouth, high swinging ponytail.
  marinn: {
    face: {
      ...WOMAN, skin: "#cf9676", lip: "#b05650", iris: "#3d2413", chinY: -91, mouthY: -48, noseY: -24, jawW: 51, cheekW: 69.5, templeW: 69.5, skullW: 73, chinP: 2, jawUp: 26, jawK: 1.15, chin: 4, chinW: 10, cheek: 4, full: 2, brow: 0.8, socket: 5.5, eyeIn: 6.5, eyeX: 31, eyeW: 15, lidUp: 6.7, lidLo: 4.2, slant: 0.4, hood: 0.8, crease: 2.4, lash: 2, irisR: 6.8,
      browY: 39.5, browTall: 4.4, browSlant: 2.2, browArch: 5, browIn: 11, browOut: 56, browColor: "#241610", noseW: 17, noseH: 20.5, bridge: 8, bridgeW: 6, tipW: 8.8, ball: 3.2, wing: 6, hump: 1.2, tipUp: 0, mouthW: 30, upH: 4.6, loH: 7.6, smile: 2.2, gape: 0, ear: 0.76, earOut: 24, blush: 0.6, lipZ: 2.4,
      bend: { sex: -1, west: 0.85, "nose-scale-depth": 0.2, "nose-volume": 0.3, "nose-point-width": 0.5, "cheek-volume": 0.5, "chin-prominent": 0.3, "chin-triangle": 0.3 },
    },
    hair: { color: "#2a1a12", shine: 0.7, fade: 8, ramp: 20, line: [[0, 94], [18, 93], [32, 88], [44, 72], [56, 50], [70, 18], [80, 12], [90, 26], [102, 32], [116, 8], [130, -26], [150, -46], [180, -48]], cap: [2, 3, 4.5, 5], clumps: [wisps(18, [46, 78])],
      pull: [0, 100, -98], tail: { at: [0, 99, -92], out: [-0.75, 0.25, -0.75], len: 230, r: 27 }, tie: { at: [0, 101, -96], axis: [0, -0.35, 1], r: 11, thick: 3.2, color: "#c8202c" }, studs: "stud" },
  },
  // Slim oval face, fair skin, soft straight brows, brown hair parted in the middle with two loose strands, low ponytail.
  shinda: {
    face: {
      ...WOMAN, fold: 0.5, bag: 0.9, eyeX: 31, skin: "#dfae93", iris: "#3a2418", chinY: -81.5, mouthY: -42, noseY: -20, top: 140, jawW: 58, cheekW: 73.5, templeW: 72, skullW: 74, chinP: 1.9, jawUp: 25, jawK: 0.9, chin: 3.2, chinW: 11, cheek: 3, full: 6, brow: 0.4, socket: 1.4,
      eyeW: 15, lidUp: 7.5, lidLo: 3.7, slant: 1.5, hood: 1.3, crease: 1.6, lash: 1.5, irisR: 7, browY: 40.5, browTall: 3.4, browSlant: 0.5, browArch: 0.7, browIn: 12, browOut: 56, browColor: "#57382b",
      noseW: 16.6, noseH: 13.8, bridge: 2, bridgeW: 6, tipW: 8.6, ball: 2.8, wing: 5, tipUp: 0.8, mouthW: 27.5, upH: 6.2, loH: 9.5, smile: 2, lip: "#c8686a", lipZ: 3.6, ear: 0.62, earOut: 20, blush: 1.0,
      bend: { sex: -1, west: 0.15, "nose-scale-depth": 0.25, "nose-width1": -0.4, "nose-volume": -0.2, "nose-point": 0.1, "nose-point-width": 0.2, "cheek-volume": 0.35, "chin-prominent": 0.3, "eye-bag": 0.3, grin: 0.5 },
    },
    hair: { color: "#281b15", tips: "#463024", shine: 0.6, fade: 10, ramp: 16, line: [[0, 91], [10, 90.5], [20, 87], [32, 78], [43, 66], [54, 50], [67, 20], [80, 12], [90, 26], [102, 32], [116, 8], [130, -20], [150, -34], [180, -36]], cap: [5, 7, 4, 6], clumps: [
      // Everything is combed back and pinned at the temples; only short fine hairs escape along the hairline and before the ears.
      { n: 150, from: [0, 86], to: [62, 102], both: true, len: [34, 60], wide: 0.7, lift: 0, comb: [0, 0, 0], mess: 0.16, bend: [0, 0, 0], drape: 0.4, back: true, dim: 0.95, sway: 0 },
      { n: 14, from: [56, 40], to: [66, 56], both: true, len: [34, 62], wide: 0.6, lift: 0.1, comb: [0, -1, 0.3], mess: 0.3, bend: [0, -2, 0], drape: 1.2, sway: 0.8 }],
      pins: [[58, 74, 0.5], [64, 66, 0.5], [-58, 74, -0.5]],
      pull: [0, 22, -106], tail: { at: [0, 20, -104], out: [0, 0.1, -1], len: 190, r: 21 }, tie: { at: [0, 20, -106], axis: [0, 0, 1], r: 10, thick: 3, color: "#1f2450" }, studs: "stud" },
  },
  mixy: {
    face: {
      ...MAN, skin: "#cd9a7b", lip: "#b4706a", chinY: -93, mouthY: -48.5, noseY: -24, jawW: 58.5, cheekW: 71, templeW: 70.5, skullW: 73, chinP: 2.3, jawUp: 24, jawK: 1.25, chin: 4.5, chinW: 13, cheek: 4, full: 2.5, hollow: 1, fold: 0.6, blush: 0.5,
      eyeX: 32, eyeW: 14.2, lidUp: 6, lidLo: 3.9, slant: -0.2, hood: 1, crease: 3.2, bag: 1, browY: 41, browTall: 4.2, browSlant: 1.6, browArch: 3.4, browIn: 14, browOut: 54,
      noseW: 20.5, noseH: 18, bridge: 3, bridgeW: 7, tipW: 11.5, ball: 4, wing: 8, mouthW: 27, upH: 5.8, loH: 8.4, lipZ: 3.2, smile: 1.2, ear: 0.92, earOut: 40, beard: 0.06, moustache: 0.1, mole: [37, -51, 1.4],
      bend: { sex: 1, west: 0.3, weight: 0.1, "cheek-bones": 0.2, "chin-width": 0.4, "nose-scale-depth": 0.4, "nose-point-width": 0.5, "nose-volume": 0.2, "ear-wing": 0.7, "mouth-scale-depth": 0.3 },
    },
    hair: { color: "#1b1412", tips: "#3a2721", shine: 0.65, fade: 30, ramp: 20, buzz: 0.62, line: [[0, 95], [14, 95], [28, 94], [38, 90], [45, 70], [54, 52], [66, 32], [76, -6], [84, -6], [90, 24], [102, 32], [116, 8], [130, -30], [150, -48], [180, -50]], cap: [2, 11, 1, 2], under: [30, 76], clumps: [
      // A quiff swept up and back, highest over the forehead, above sides faded to the skin.
      { n: 200, from: [0, 93], to: [42, 104], both: true, len: [24, 36], wide: 2.6, lift: 1.3, comb: [0.2, 0.9, 0.2], part: -0.2, mess: 0.3, bend: [2, 0, -9], dim: 0.55, sway: 0.3 },
      { n: 130, from: [0, 104], to: [70, 134], both: true, len: [22, 32], wide: 3, lift: 0.75, comb: [0.2, 0.9, -0.5], part: -0.4, mess: 0.35, bend: [0, 0, -4], dim: 0.5, sway: 0.2 },
      { n: 90, from: [70, 94], to: [180, 135], both: true, len: [14, 22], wide: 2.8, lift: 0.5, comb: [0, 0.5, -0.5], part: -0.5, mess: 0.4, bend: [0, -2, 0], dim: 0.4 },
      { n: 130, from: [42, 54], to: [180, 96], both: true, len: [5, 9], wide: 1.6, lift: 0.25, comb: [0, -0.4, -0.6], mess: 0.4, bend: [0, 0, 0], dim: 0.35, peak: 0.5, low: true }] },
  },
  // A long, narrow face with high cheekbones over hollows, thin brows, long sideburns, and black hair that the last rally has ruffled.
  minh: {
    face: {
      ...MAN, skin: "#b9835f", lip: "#854b40", chinY: -97, mouthY: -53, noseY: -28, jawW: 52, cheekW: 70, templeW: 67, skullW: 71, chinP: 2.2, jawUp: 25, jawK: 1.25, chin: 5, chinW: 10.5, cheek: 6.5, hollow: 3.6, fold: 1.6, temple: 3, neckW: 43, blush: 0.35,
      eyeX: 31, eyeW: 13.8, lidUp: 5.4, lidLo: 3.5, slant: 0.6, hood: 1.7, crease: 3, bag: 1, browY: 34.5, browTall: 3, browSlant: 1, browArch: 5, browIn: 12, browOut: 54, browColor: "#2a1d17",
      noseW: 20, noseH: 20, bridge: 4.5, bridgeW: 6, tipW: 10.5, ball: 3.4, wing: 7.4, mouthW: 26, upH: 6.2, loH: 9.6, lipZ: 3.4, smile: -1, ear: 0.96, earOut: 46, beard: 0.2, moustache: 0.55, mole: [-25, 4, 1],
      bend: { sex: 1.2, west: 0.3, age: 0.5, weight: -0.5, "cheek-bones": 0.5, "cheek-volume": -1, "chin-prominent": 0.3, "nose-scale-depth": 0.5, "nose-flaring": 0.5, "nose-width1": -0.3, "mouth-scale-depth": 0.9, "ear-wing": 0.9, "eye-bag": 0.4 },
    },
    hair: { color: "#191411", tips: "#33281f", shine: 0.6, fade: 12, ramp: 20, line: [[0, 94], [12, 93], [24, 98], [36, 96], [46, 76], [56, 48], [66, 30], [73, -32], [83, -34], [88, 22], [102, 32], [116, 8], [130, -32], [150, -50], [180, -52]], cap: [2, 11, 2, 4], clumps: [
      // Damp and ruffled by the last rally: pushed to one side on top, with strands loose on the forehead.
      { n: 130, from: [0, 93], to: [44, 106], both: true, len: [20, 32], wide: 2.5, lift: 0.9, comb: [-0.8, 0.8, 0.3], mess: 0.7, bend: [-3, -8, 1], dim: 0.7, sway: 0.4 },
      { n: 200, from: [0, 105], to: [180, 134], both: true, len: [20, 32], wide: 2.8, lift: 0.9, comb: [-0.5, 0.4, -0.3], mess: 0.9, bend: [-2, -6, 0], dim: 0.65, sway: 0.3 },
      { n: 3, from: [-16, 97], to: [22, 102], len: [26, 36], wide: 1.9, lift: 1, comb: [0.6, 0, 1], mess: 0.5, bend: [2, -16, 0], dim: 0.6, sway: 0.8 },
      { n: 150, from: [44, 20], to: [180, 104], both: true, len: [14, 22], wide: 2.5, lift: 0.7, comb: [0, -0.9, -0.4], mess: 0.35, bend: [0, -3, 0], dim: 0.5, peak: 0.7, sway: 0.1 }] },
  },
}
