import type { Key } from "./words"

// The players and rackets to choose from. Stats run from 0 to 10. Every man adds
// up to 52 and every woman to 47: choosing a player is choosing a style.
export const PLAYER_IDS = ["wey", "dang", "hidaya", "axelson", "gaade", "momoto", "zia", "yuki", "yin", "yong", "marinn", "shinda", "mixy", "minh"] as const
export type PlayerId = (typeof PLAYER_IDS)[number]
export const RACKET_IDS = ["astrax", "voltrix", "ninety", "ryuka", "nanoflash", "arcsabre", "feather", "bamboo"] as const
export type RacketId = (typeof RACKET_IDS)[number]

export interface Stats { smash: number, speed: number, net: number, defence: number, backhand: number, guile: number, stamina: number }
export interface PlayerInfo {
  name: string, country: Key, sex: "m" | "w"
  height: number   // metres
  weight: number   // kilograms
  hand: "right" | "left"
  line: Key        // how they play, in one short sentence
  racket: RacketId // the one they start with
  stats: Stats
}
const s = (smash: number, speed: number, net: number, defence: number, backhand: number, guile: number, stamina: number): Stats => ({ smash, speed, net, defence, backhand, guile, stamina })

export const PLAYERS: Record<PlayerId, PlayerInfo> = {
  wey: { name: "Le Chong Wey", country: "Malaysia", sex: "m", height: 1.72, weight: 68, hand: "right", line: "Fastest feet in the game, and a jump smash to match", racket: "voltrix", stats: s(9, 10, 7, 8, 6, 5, 7) },
  dang: { name: "Lin Dang", country: "China", sex: "m", height: 1.78, weight: 70, hand: "left", line: "No weak side, and steadier when the points get big", racket: "ninety", stats: s(8, 8, 8, 8, 6, 6, 8) },
  hidaya: { name: "Tofik Hidaya", country: "Indonesia", sex: "m", height: 1.76, weight: 65, hand: "right", line: "The backhand other players dream about", racket: "arcsabre", stats: s(9, 6, 8, 6, 10, 8, 5) },
  axelson: { name: "Viktor Axelson", country: "Denmark", sex: "m", height: 1.94, weight: 88, hand: "right", line: "Hits down from a height nobody else reaches", racket: "astrax", stats: s(10, 7, 6, 8, 7, 5, 9) },
  gaade: { name: "Pieter Gaade", country: "Denmark", sex: "m", height: 1.83, weight: 73, hand: "right", line: "Shows you one shot and plays another", racket: "arcsabre", stats: s(7, 8, 8, 7, 6, 9, 7) },
  momoto: { name: "Kenta Momoto", country: "Japan", sex: "m", height: 1.75, weight: 68, hand: "left", line: "Moves you from corner to corner until you crack", racket: "nanoflash", stats: s(6, 7, 10, 9, 6, 7, 7) },
  zia: { name: "Lee Zi Jya", country: "Malaysia", sex: "m", height: 1.86, weight: 75, hand: "right", line: "All-out attack, from the backhand side too", racket: "ryuka", stats: s(10, 8, 6, 6, 9, 6, 7) },
  yuki: { name: "Shi Yuki", country: "China", sex: "m", height: 1.84, weight: 74, hand: "right", line: "Absorbs the attack, then takes the net", racket: "ninety", stats: s(8, 8, 8, 9, 6, 7, 6) },
  yin: { name: "Tai Zu Yin", country: "Chinese Taipei", sex: "w", height: 1.63, weight: 57, hand: "right", line: "You never know where the shuttle is going", racket: "feather", stats: s(4, 6, 8, 6, 8, 10, 5) },
  yong: { name: "Ahn Se Yong", country: "South Korea", sex: "w", height: 1.70, weight: 62, hand: "right", line: "Everything comes back, all day long", racket: "nanoflash", stats: s(4, 7, 7, 10, 5, 5, 9) },
  marinn: { name: "Karolina Marinn", country: "Spain", sex: "w", height: 1.72, weight: 65, hand: "left", line: "Loud, quick, and unstoppable on a run", racket: "astrax", stats: s(5, 8, 7, 7, 4, 7, 9) },
  shinda: { name: "Chiharu Shinda", country: "Japan", sex: "w", height: 1.62, weight: 54, hand: "right", line: "First to every shuttle at the net", racket: "nanoflash", stats: s(5, 10, 9, 7, 5, 5, 6) },
  mixy: { name: "Độ Mixy", country: "Vietnam", sex: "m", height: 1.70, weight: 65, hand: "right", line: "A trick for every shot, and breath for half of them", racket: "bamboo", stats: s(8, 7, 8, 7, 7, 10, 5) },
  minh: { name: "Nguyễn Tiến Minh", country: "Vietnam", sex: "m", height: 1.68, weight: 60, hand: "right", line: "Never in a hurry: he waits, and then he finds the gap", racket: "arcsabre", stats: s(6, 8, 8, 8, 6, 8, 8) },
}

// How the computer plays each of them, from -1 to 1. It is a taste in choices, not a strength, and a person who picks
// the player never notices it. Whoever has no row plays all-round. One row gives a new player a style.
export interface Style {
  smash?: number      // attacks, steep and from everywhere; below 0 it hardly smashes
  net?: number        // drops, net shots and blocks, and waits nearer the net; below 0 it goes long instead
  backhand?: number   // 1 turns its back in the deep corner instead of running round, whenever there is time to turn
  tempo?: number      // early contact, jumps, drives and low clears; below 0 it clears high and slowly
  corners?: number    // far into the corners, and no smash before the rival is tired or out of place
  feints?: number     // shows one overhead shot and plays another, and plays back to where the rival comes from
  guard?: number      // gets everything back: waits a step further in, blocks smashes and throws itself at what it would miss; at -1 never does
  hold?: number       // the same at the net: shows a net shot and flicks, or a lift and plays it tight
}
export const STYLES: Partial<Record<PlayerId, Style>> = {
  wey: { tempo: 0.9, net: -0.1 },
  hidaya: { backhand: 1, net: 0.1 },
  axelson: { smash: 0.8, guard: 0.1 },
  gaade: { hold: 1, smash: -0.3 },
  momoto: { corners: 0.6, net: 0.15, guard: 0.5 },
  zia: { smash: 0.7, backhand: 0.7, tempo: 0.2, net: -0.1 },
  yin: { feints: 0.7, smash: -0.3 },
  yong: { smash: -0.7, tempo: -1, guard: 0.4 },
  shinda: { tempo: 0.7, smash: -0.6 },
  mixy: { feints: 0.8, net: 0.3, smash: -0.5 },
  minh: { corners: 0.5, net: 0.1, guard: 0.2 },
}

// Racket traits run from -1 to 1 and shift play by about ten percent at most.
export interface RacketInfo { name: string, line: Key, grams: number, balance: number, power: number, swing: number, control: number, touch: number, forgive: number }
const r = (name: string, line: Key, grams: number, balance: number, power: number, swing: number, control: number, touch: number, forgive: number): RacketInfo => ({ name, line, grams, balance, power, swing, control, touch, forgive })
export const RACKETS: Record<RacketId, RacketInfo> = {
  astrax: r("Astrax 100", "Hardest smash. Punishes a late hand", 83, 312, 1, -0.4, 0.1, -0.2, -0.8),
  voltrix: r("Voltrix Z", "Fast, heavy smashes. Slow in defence", 88, 307, 0.8, -0.5, 0.2, -0.1, -0.4),
  ninety: r("N-Ninety", "A smasher's racket that stays easy to use", 88, 302, 0.5, -0.2, 0.1, 0, 0.1),
  ryuka: r("Ryuka II", "Smash all day without tiring", 88, 305, 0.6, 0.1, -0.1, -0.6, 0),
  nanoflash: r("Nanoflash 1000", "Whips through drives and blocks", 83, 291, -0.5, 1, 0.1, 0, -0.3),
  arcsabre: r("Arcsabre 11", "Puts the shuttle where you point", 88, 295, -0.3, 0, 1, 0.3, 0),
  feather: r("Feather 4U", "Light and patient. Good to learn with", 80, 288, -0.7, 0.5, -0.1, 0.2, 1),
  bamboo: r("Bamboo '92", "Old, heavy, and lovely at the net", 98, 296, -0.2, -0.8, 0.3, 1, 0.3),
}
