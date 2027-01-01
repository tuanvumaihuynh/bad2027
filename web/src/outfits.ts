// What each player wears and how they are built. Cloth is painted by short GLSL
// snippets: `p` is the point on the body in the rest pose, in metres, seen from
// inside the player (p.x > 0 is their own left, p.z > 0 the front), `x` is
// |p.x|, `h` the height measured from the sloping neckline, and `col` the result.
// Paint one side of the body with a mask, not an `if`: edges are sharpened by
// screen derivatives, which leave specks where neighbouring pixels branch apart.
import * as THREE from "three"
import { HEADS } from "./heads/data"
import type { Band, Build, Cut } from "./mesh"
import { PLAYERS, type PlayerId } from "./roster"

export interface Kit { shirt: string, trim: string, shorts: string, skin: string, hair: string, shoes: string, racket: number, girth: number }

export const KITS: Record<string, Kit> = {
  red: { shirt: "#d5202f", trim: "#ffd9a0", shorts: "#1a1d2b", skin: "#c98d63", hair: "#17110e", shoes: "#f4f4f0", racket: 0xffd21f, girth: 1.03 },
  blue: { shirt: "#f1f3f6", trim: "#1c62d6", shorts: "#1c3f94", skin: "#e0ac84", hair: "#2a1a12", shoes: "#ffd23c", racket: 0x3d8bff, girth: 0.96 },
}

export interface Shoe { upper: string, toe: string, panel: string, sole: string, gum: string, lace: string }
export type Flag = "my" | "cn" | "id" | "dk" | "jp" | "kr" | "es" | "vn"
export interface Outfit {
  skin: string, hair: string, build: Build, cut: Cut
  bands: (Band & { color: string })[]
  shirt: string, shorts: string, ink?: string          // GLSL; `ink` is tattoos and tape on the skin
  neck: { v: number, trim: string, width: number }     // depth of the V, or 0 for a round neck
  collar?: string, chain?: string, sock: string, shoe: Shoe
  print?: { name: string, country: string, ink: string, flag?: Flag, at?: -1 | 0 | 1, mark: string }   // the flag sits on their right (-1), centre or left (1)
}

// A colour as a GLSL constant, in the renderer's linear space.
const c = (hex: string) => { const k = new THREE.Color(hex); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})` }

const MAN: Build = { legs: 0, arms: 1, shoulders: 0, chest: 1, waist: 1, seat: 1, arm: 1, leg: 1, neck: 0.050, bust: 0 }
const WOMAN: Build = { legs: 0.012, arms: 0.985, shoulders: -0.026, chest: 0.88, waist: 0.80, seat: 0.985, arm: 0.76, leg: 0.93, neck: 0.045, bust: 0.017 }
// Heads vary less than bodies do, and are a little larger than life so a face
// still reads from the far court.
export function seat(id: PlayerId) {
  const { sex, height } = PLAYERS[id]
  return sex === "m" ? { k: 1.12 * (1 + 1.84 / height) / 2, drop: 0.036 } : { k: 1.09 * 1.84 / height, drop: 0.046 }
}
// Girth follows from weight and height; the adjustments say where it sits.
function build(id: PlayerId, more: Partial<Build> = {}): Build {
  const { sex, height, weight } = PLAYERS[id], base = sex === "w" ? WOMAN : MAN, g = Math.sqrt(weight / height ** 3 / 12.2) * (sex === "w" ? 0.985 : 1)
  const b = { ...base }
  for (const k of ["chest", "waist", "seat", "arm", "leg"] as const) b[k] = base[k] * g * (more[k] ?? 1)
  // As wide as the neck of their head, at the size it is set on.
  b.neck = HEADS[id].face.neckW / 1000 * seat(id).k
  if (HEADS[id].face.bend) b.cut = true
  b.legs += more.legs ?? 0; b.shoulders += more.shoulders ?? 0; b.arms *= more.arms ?? 1; b.bust += more.bust ?? 0
  return b
}
const cut = (more: Partial<Cut> = {}): Cut => ({ sleeve: 0.385, polo: false, hem: 0.845, shorts: 0.615, wide: 1, skirt: 0, dress: false, sock: 0.225, chain: 0, ...more })
const WHITE = "#f3f4f6"
const wrist = (side: "L" | "R", color: string, wide = 0.05): Band & { color: string } => ({ on: "arm", side, from: 0.690 - wide / 2, to: 0.690 + wide / 2, thick: 0.0055, color })

export const OUTFITS: Record<PlayerId, Outfit> = {
  // London 2012: yellow breaking into dots and then white at the waist.
  wey: {
    skin: "#d4a882", hair: "#1b1918", build: build("wey", { shoulders: 0.002, chest: 0.98, waist: 0.90, seat: 0.95, arm: 1.0, leg: 1.0 }), cut: cut({ sleeve: 0.1, hem: 0.85, shorts: 0.655, wide: 1.02 }),
    bands: [],
    // Tape down both sides of the right knee.
    ink: `if (p.x < 0. && z > -.02) col = mix(col, ${c("#e2c3a0")}, line(abs(x - .089) - .030 + .5 * max(0., .47 - y), .0105) * line(y - .475, .085));`,
    neck: { v: 0, trim: "#e3b800", width: 0.012 }, sock: WHITE,
    shoe: { upper: "#f2c808", toe: "#f2c808", panel: "#191a1d", sole: "#eef0f2", gum: "#2a2a2c", lace: "#1c1d20" },
    shirt: `
      vec3 pale = mix(${c("#b9ab86")}, ${c("#f6f7f8")}, smoothstep(1.22, 1.05, y));
      float fade = smoothstep(1.40, 1.045, y + .02 * sin(p.x * 14.));
      col = mix(${c("#f7cb08")}, pale, mix(on(1.045 - y), dots(vec2(p.x + p.y * .35, p.y - p.x * .35), fade), step(-.02, z)));`,
    shorts: `col = ${c("#f7c908")}; col = mix(col, ${c("#dca900")}, line(x - .128, .0016) * step(0., z));`,
    print: { name: "LE C W", country: "MALAYSIA", ink: "#1c1d20", flag: "my", at: -1, mark: "#1c1d20" },
  },
  // London 2012: red, with a gold flame across the front and wings on the back.
  dang: {
    skin: "#c59370", hair: "#171616", build: build("dang", { shoulders: 0.010, chest: 1.06, waist: 0.97, arm: 1.09, leg: 1.04 }), cut: cut({ sleeve: 0.1, hem: 0.835, shorts: 0.62, wide: 1.06 }),
    bands: [], neck: { v: 0, trim: "#a90f1a", width: 0.010 }, sock: WHITE,
    shoe: { upper: "#d92828", toe: "#d92828", panel: "#5e6166", sole: "#d8d9db", gum: "#3b2f2a", lace: "#c01c20" },
    shirt: `
      vec3 red = ${c("#dc121c")}, gold = ${c("#f8c21c")}, hot = ${c("#f4731a")};
      col = red;
      float grain = .06 * (noise(vec2(p.x * 26. + p.y * 40., p.y * 9. - p.x * 14.)) - .5);
      {
        vec3 was = col;
        float edge = p.x + .150 - (1.425 - y) * .56;
        float heat = max(smoothstep(.30, .02, length(vec2(p.x + .19, (y - .98) * .62)) + grain), smoothstep(-.085, -.004, edge) * smoothstep(1.02, 1.34, y));
        vec3 flame = heat > .5 ? mix(hot, gold, heat * 2. - 1.) : mix(red, hot, heat * 2.);
        col = mix(col, flame, on(-edge) * on(1.462 - y - p.x * .1));
        float tip = p.x - .058 - (.965 - y) * -.62;
        col = mix(col, mix(hot, gold, smoothstep(.0, .06, tip + grain)), on(tip) * on(1.02 - y + p.x * .3));
        col = mix(col, red, line(tip - .020, .0022));
        col = mix(was, col, step(-.012, z));
      }
      {
        vec3 was = col;
        float wing = x - .168 + .066 * smoothstep(1.36, 1.14, y) * smoothstep(.86, 1.10, y);
        col = mix(col, mix(gold, hot, smoothstep(1.16, .92, y + grain)), on(wing));
        col = mix(col, red, on(wing - .030 - .10 * smoothstep(1.1, .86, y)));
        col = mix(col, gold, line(wing + .008, .0014) * smoothstep(1.32, 1.2, y));
        col = mix(was, col, step(z, -.012));
      }
      col = mix(col, gold, line(x - .148 + (y - 1.45) * .5, .006) * on(y - 1.425));`,
    shorts: `col = ${c("#d3121b")}; col = mix(col, ${c("#f8c21c")}, on(.022 - abs(z) - (.90 - y) * .16) * on(x - .1) * on(y - .76));`,
    // Cross on the left shoulder, five stars down the left forearm, a double F on the right one.
    ink: `
      float t = 0.;
      if (p.x > .2 && y > 1.44) {
        vec2 q = vec2(p.x - .285, z + .060);
        t = max(on(.036 - abs(q.x)) * line(q.y, .0042), on(.0042 - abs(q.x + .014)) * line(q.y, .020));
        vec2 s = vec2(mod(p.x - .585, .022) - .011, z + .062);
        if (p.x > .585 && p.x < .695) t = max(t, on(star(s) ));
      }
      if (p.x < -.2 && y > 1. && y < 1.45 && z > -.075) {
        vec2 q = vec2(-p.x - .60, y - 1.428);
        t = max(line(q.x, .017) * line(q.y - .008, .0017), max(line(q.x - .010, .0022), line(q.x + .006, .0022)) * line(q.y, .009));
      }
      col = mix(col, ${c("#33383c")}, t * .85);`,
    print: { name: "LIN DANG", country: "CHINA", ink: "#f8c21c", flag: "cn", mark: "#ffffff" },
  },
  // The blue and black polo, with the knee supports of his later years.
  hidaya: {
    skin: "#c48e62", hair: "#15110f", build: build("hidaya", { shoulders: 0.004, chest: 1.0, waist: 0.98, leg: 1.02 }), cut: cut({ polo: true, sleeve: 0.40, hem: 0.835, shorts: 0.625, wide: 1.06, chain: 0.0020 }),
    bands: [{ on: "leg", side: "R", from: 0.445, to: 0.600, thick: 0.006, color: "#17181b" }, { on: "leg", side: "L", from: 0.415, to: 0.450, thick: 0.004, color: "#eceded" }],
    neck: { v: 0.060, trim: "#101116", width: 0.006 }, collar: "#2b3fc6", chain: "#d9a93c", sock: WHITE,
    shoe: { upper: "#f4f4f2", toe: "#f4f4f2", panel: "#17181b", sole: "#f4f4f2", gum: "#b98a55", lace: "#f4f4f2" },
    shirt: `
      vec3 blue = ${c("#2b3fc6")}, black = ${c("#101116")};
      col = mix(blue, blue * .82, smoothstep(1.3, .9, y));
      float sweep = .885 + .25 * smoothstep(.12, -.20, z > 0. ? p.x : p.x * .5 - .03);
      col = mix(col, black, on(sweep - y));
      col = mix(col, black, line(z + .030 + (x - .1) * .10, .020) * on(x - .19));
      col = mix(col, black, line(y - 1.505 + (x - .05) * 1.05, .0042) * on(z) * on(x - .07) * on(y - 1.30));
      col = mix(col, black, on(x - .386));
      col = mix(col, black, line(x, .0095) * on(y - 1.36) * on(z));`,
    shorts: `col = ${c("#111217")};`,
    print: { name: "HIDAYA", country: "INDONESIA", ink: "#f3f4f6", flag: "id", mark: "#f3f4f6" },
  },
  // Paris 2024: the Danish flag as a kit, bright red over dark red.
  axelson: {
    skin: "#e3b496", hair: "#7a5633", build: build("axelson", { legs: 0.022, arms: 1.02, shoulders: 0.006, chest: 1.02, waist: 0.95, arm: 1.0 }), cut: cut({ sleeve: 0.375, hem: 0.835, shorts: 0.64, wide: 1.05 }),
    bands: [wrist("R", "#f4f4f6", 0.075)], neck: { v: 0, trim: "#b5121f", width: 0.011 }, sock: "#f1f1f4",
    shoe: { upper: "#f0f3f7", toe: "#f0f3f7", panel: "#2e9bd8", sole: "#f0f3f7", gum: "#b0894a", lace: "#1d3048" },
    shirt: `
      vec3 red = ${c("#d81626")}, white = ${c("#f6f4f7")};
      float bar = y - 1.190;
      col = mix(${c("#a01220")}, red, on(bar));
      {
        vec3 was = col;
        col = mix(col, red, line(p.x, .0155) * on(-bar));
        col = mix(col, white, line(p.x, .0095));
        col = mix(was, col, step(-.02, z));
      }
      col = mix(col, white, line(bar, .0150));`,
    shorts: `
      vec3 white = ${c("#f6f4f7")};
      float rim = y - .692;
      col = mix(${c("#a81422")}, ${c("#d81626")}, on(-rim));
      col = mix(col, white, line(rim, .0135));
      col = mix(col, white, line(p.x + .115, .0060) * on(z) * on(.80 - y));`,
    print: { name: "AXELSON", country: "DENMARK", ink: "#f6f4f7", flag: "dk", mark: "#f6f4f7" },
  },
  // White with a gold and black sash that runs down his right side.
  gaade: {
    skin: "#e0b090", hair: "#8a6236", build: build("gaade", { legs: 0.012, shoulders: 0.004, chest: 0.98, waist: 0.94, arm: 0.96, leg: 1.0 }), cut: cut({ sleeve: 0.375, hem: 0.84, shorts: 0.615, wide: 1.04 }),
    bands: [], neck: { v: 0, trim: "#121215", width: 0.020 }, sock: WHITE,
    shoe: { upper: "#f1f1ef", toe: "#f1f1ef", panel: "#8f9298", sole: "#f1f1ef", gum: "#c9a26b", lace: "#f1f1ef" },
    shirt: `
      vec3 gold = ${c("#c9ab3a")}, black = ${c("#121215")};
      col = ${c("#f5f5f1")} * (1. - .035 * smoothstep(.3, .7, abs(fract(y * 90.) - .5) * 2.));
      float side = z > 0. ? p.x : p.x * .9, sash = y - 1.350 - side * .52 - .5 * side * side;
      float wide = .034 + .03 * smoothstep(.05, -.16, side);
      col = mix(col, gold * (1. + .12 * sin(p.x * 60. + y * 40.)), max(line(sash, wide) * on(.215 - x), on(-.128 - p.x - .10 * smoothstep(.0, .12, abs(z))) * on(1.31 - y)));
      col = mix(col, black, line(sash - wide - .006 - .010 * smoothstep(-.05, .15, side), .003 + .012 * smoothstep(-.06, .12, side)) * on(side + .06) * on(.215 - x));
      col = mix(col, black, on(.852 - y));
      col = mix(col, black, on(x - .366));
      col = mix(col, gold, line(h - 1.491, .0022) * step(x, .085));`,
    shorts: `col = ${c("#f5f5f1")}; float s = abs(z) - .030; col = mix(col, ${c("#c9ab3a")}, on(-s) * on(x - .1)); col = mix(col, ${c("#121215")}, line(s - .003, .003) * on(x - .1));`,
    print: { name: "GAADE", country: "DENMARK", ink: "#121215", flag: "dk", at: -1, mark: "#121215" },
  },
  // Japan 2019: blue with lime, white and turquoise shards; orange shoes.
  momoto: {
    skin: "#d2a079", hair: "#151313", build: build("momoto", { shoulders: 0.003, chest: 1.0, waist: 0.97, arm: 1.02, leg: 1.05 }), cut: cut({ sleeve: 0.1, hem: 0.82, shorts: 0.60, wide: 1.05, chain: 0.0042 }),
    bands: [{ on: "leg", side: "L", from: 0.428, to: 0.455, thick: 0.0035, color: "#f1f1f1" }, { on: "arm", side: "R", from: 0.545, to: 0.556, thick: 0.004, color: "#e8703a" }, { on: "arm", side: "R", from: 0.703, to: 0.710, thick: 0.0045, color: "#f0f0ea" }],
    neck: { v: 0, trim: "#1426a0", width: 0.012 }, chain: "#14151a", sock: WHITE,
    shoe: { upper: "#ff8418", toe: "#ff8418", panel: "#ffb066", sole: "#f4f4f2", gum: "#ffffff", lace: "#ff9a3c" },
    shirt: `
      vec3 blue = ${c("#1c3cc8")}, deep = ${c("#14239a")}, lime = ${c("#c4dc28")}, white = ${c("#e9f1f2")}, aqua = ${c("#2cc4cc")}, grey = ${c("#b4c2c4")};
      col = mix(blue, deep, on(1.005 + p.x * .12 - y));
      col = mix(col, white, on(y - 1.462) * on(p.x - .075));
      {
        vec3 was = col;
        // White, grey and aqua strips join into one big Z.
        float top = y - 1.352 - p.x * .10, low = y - 1.232 - p.x * .14;
        float wedge = .030 + .060 * smoothstep(.0, -.15, p.x);
        col = mix(col, lime, on(top) * on(max(.007, wedge * step(p.x, .02)) - top));
        float mid = y - 1.125 + p.x * .52, sea = y - .960 - p.x * .55;
        col = mix(col, aqua, line(sea, .050));
        col = mix(col, lime, line(sea + .055, .005));
        col = mix(col, grey, line(mid, .047) * on(-low));
        col = mix(col, lime, line(mid + .052, .005) * on(p.x + .10));
        col = mix(col, white, on(-top) * on(low));
        col = mix(col, lime, line(low + .004, .005) * on(p.x - .0));
        col = mix(was, col, step(-.02, z));
      }
      col = mix(col, ${c("#d8345a")}, on(x - .157 - .03 * smoothstep(1.40, 1.30, y)) * on(y - 1.29));`,
    shorts: `col = ${c("#eef3f3")};`,
    print: { name: "K. MOMOTO", country: "JAPAN", ink: "#f3f4f6", flag: "jp", mark: "#16205c" },
  },
  // Paris 2024: navy with blue shards from the left shoulder, red armholes, white shorts.
  zia: {
    skin: "#cf9d78", hair: "#141212", build: build("zia", { legs: 0.010, arms: 1.01, shoulders: 0.012, chest: 1.04, waist: 1.01, arm: 1.05 }), cut: cut({ sleeve: 0.1, hem: 0.835, shorts: 0.60, wide: 1.05 }),
    bands: [], neck: { v: 0.045, trim: "#c9d3ea", width: 0.0065 }, sock: "#15151a",
    shoe: { upper: "#1c1c24", toe: "#1c1c24", panel: "#4a40c0", sole: "#39a9e6", gum: "#39a9e6", lace: "#15151a" },
    shirt: `
      vec3 navy = ${c("#1b1b3c")};
      col = navy;
      {
        vec3 was = col;
        // Long splinters that thin out towards the ribs and the right side.
        float thin = smoothstep(1.13, 1.42, y + (p.x - .05) * .75);
        for (int i = 0; i < 3; i++) {
          float k = float(i); vec2 q = rot(vec2(p.x, y), .62 + k * .30) * vec2(30. - k * 5., 7. + k * 2.) + k * 5.3, g = floor(q), u = fract(q);
          float n = hash(g + k), shard = min(u.x - u.y * .55, 1. - u.x - (1. - u.y) * .35);
          vec3 tint = n > .62 ? ${c("#6fa3ee")} : n > .12 ? ${c("#2b55c8")} : ${c("#7a1830")};
          col = mix(col, tint, on(shard - .04) * step(1. - thin * .85, hash(g * 1.7 + 3.1)));
        }
        col = mix(was, col, step(-.01, z));
      }
      col = mix(col, ${c("#e0303a")}, on(x - .155 - .03 * smoothstep(1.40, 1.30, y)) * on(y - 1.29));`,
    shorts: `
      col = ${c("#eceef5")};
      float lean = z - .045 + (y - .62) * .28;
      col = mix(col, ${c("#5b82c8")}, step(.5, fract(lean * 130.)) * line(lean, .034) * on(x - .1) * smoothstep(.64, .72, y));
      col = mix(col, ${c("#4e7db8")}, max(line(y - .622, .006), line(y - .642, .006)) * on(-.02 - z));`,
    print: { name: "LEE Z J", country: "MALAYSIA", ink: "#f3f4f6", flag: "my", mark: "#5b82c8" },
  },
  // World Championships 2025: red, white slashes across the sleeves, navy neck and underarms.
  yuki: {
    skin: "#e2b592", hair: "#8f764f", build: build("yuki", { legs: 0.016, shoulders: 0.0, chest: 0.97, waist: 0.93, arm: 0.94, leg: 0.98 }), cut: cut({ sleeve: 0.41, hem: 0.83, shorts: 0.60, wide: 1.06 }),
    bands: [], neck: { v: 0, trim: "#252b66", width: 0.018 }, sock: "#eae6ee",
    shoe: { upper: "#e9e6ec", toe: "#e9e6ec", panel: "#17171b", sole: "#e9e6ec", gum: "#17171b", lace: "#26262b" },
    shirt: `
      vec3 red = ${c("#db2b38")}, white = ${c("#f6f1f2")};
      col = red * (1. - .05 * smoothstep(.35, .65, noise(vec2(p.x * 70., y * 9.))));
      // Rows of broken slashes, each a little ragged, from the shoulder seam to the cuff.
      float seam = x - .172 + (1.45 - y) * .10, around = atan(y - 1.436, z + .064) * .073;
      float row = (x + around * .42) / .0225, cell = floor(row), torn = noise(vec2(cell * 7.3, around * 26. + cell * 3.));
      float slash = .5 - abs(fract(row) - .5) - (.17 + .26 * smoothstep(.45, .75, torn));
      col = mix(col, white, smoothstep(-.06, .06, slash) * on(seam) * on(.396 - x) * step(1.32, y));
      float wedge = .046 * smoothstep(1.13, 1.40, y) - abs(z + .020);
      col = mix(col, ${c("#1f2553")}, on(wedge) * on(1.405 - y) * on(x - .1) * on(.235 - x));`,
    shorts: `col = ${c("#d12734")}; col = mix(col, ${c("#3d3fb0")}, line(abs(z + .004) - .010 - .012 * smoothstep(.68, .60, y), .0020) * on(x - .1));`,
    print: { name: "SHI YUKI", country: "CHINA", ink: "#f6f1f2", flag: "cn", at: 0, mark: "#f6f1f2" },
  },
  // Taipei 2023: hooped teal, orange piping, black shorts.
  yin: {
    skin: "#deae8c", hair: "#1a1413", build: build("yin", { chest: 0.99, seat: 0.95, leg: 0.98, arm: 1.04, waist: 1.02 }), cut: cut({ sleeve: 0.1, hem: 0.845, shorts: 0.64, wide: 1.04, sock: 0.185 }),
    bands: [wrist("L", "#33308f", 0.068), wrist("R", "#f1f1f1", 0.018)], neck: { v: 0.030, trim: "#1b3a5c", width: 0.0085 }, sock: WHITE,
    shoe: { upper: "#f5f6f7", toe: "#f5f6f7", panel: "#c9d3da", sole: "#f5f6f7", gum: "#e9e4d8", lace: "#f5f6f7" },
    shirt: `
      vec3 deep = ${c("#1d4a6e")}, dark = ${c("#1b3a5c")}, bright = ${c("#1e86b8")}, hemmed = ${c("#2191c8")};
      float wave = y + .004 * sin(p.x * 16.) + .003 * noise(vec2(p.x * 90., 1.));
      vec3 front = mix(deep, dark, on(1.290 - wave));
      front = mix(front, bright, on(1.225 - wave));
      front = mix(front, dark, on(1.150 - wave));
      front = mix(front, bright, on(1.075 - wave) * on(p.x * .55 + wave - 1.005));
      front = mix(front, hemmed, on(.905 - wave));
      col = mix(mix(dark, ${c("#1c8fc4")}, on(1.245 - wave)), front, step(-.012, z));
      float weave = sin(length(vec2(mod(p.x + .06, .12) - .06, mod(y, .12) - .06)) * 520.);
      col *= 1. + .16 * weave * (1. - smoothstep(.0006, .003, fwidth(y)));
      col = mix(col, ${c("#f0502e")}, max(on(.020 - abs(z + .045) - (x - .075) * .5) * on(h - 1.488) * on(.108 - x), on(x - .156 - .03 * smoothstep(1.40, 1.30, y)) * on(y - 1.29)));`,
    shorts: `col = ${c("#15161b")}; col = mix(col, ${c("#f3f4f6")}, line(z - .02, .0035) * on(x - .1));`,
    print: { name: "TAI Z Y", country: "CHINESE TAIPEI", ink: "#f3f4f6", mark: "#f0562a" },
  },
  // Paris 2024: navy and red brush strokes on white, a navy skirt, the right knee wrapped.
  yong: {
    skin: "#d9a682", hair: "#17120f", build: build("yong", { legs: 0.012, shoulders: 0.008, chest: 1.0, leg: 1.02, arm: 1.05, waist: 1.04 }), cut: cut({ sleeve: 0.315, hem: 0.855, shorts: 0.70, skirt: 0.675, sock: 0.20 }),
    bands: [{ on: "leg", side: "R", from: 0.520, to: 0.625, thick: 0.0045, color: "#f1f1f3" }], neck: { v: 0.014, trim: "#232a5c", width: 0.017 }, sock: "#f3f3f5",
    shoe: { upper: "#3a2a58", toe: "#3a2a58", panel: "#6a4fa0", sole: "#f1f0f4", gum: "#4a3a66", lace: "#8468bd" },
    ink: `if (p.x > 0. && y < 1.) col = mix(col, ${c("#d9ae86")}, on(x - .112) * line(z + .030, .013) * line(y - .385, .055));`,
    shirt: `
      vec3 navy = ${c("#232a5c")}, red = ${c("#dc3046")};
      col = ${c("#f5f5f7")};
      // Dry strokes that lean and curl like an ink landscape, dense at the chest, sparse at the hem.
      vec2 q = rot(p.xy + .022 * vec2(noise(p.xy * 17.), noise(p.xy * 15. + 40.)), .42);
      float broad = noise(q * vec2(15., 40.) + 7.), dry = noise(q * vec2(34., 130.)), hue = noise(q * vec2(17., 52.) + 60.);
      float tall = smoothstep(.93, 1.40, y), side = smoothstep(.02, .11, x);
      float stroke = broad * .66 + dry * .34 - mix(.66 - .16 * side, .27, tall) - .5 * smoothstep(.90, .87, y);
      float sharp = .012 + fwidth(q.y) * 16., panel = min(.128 - x, .060 + (1.505 - y) * .85 - x);
      vec3 paint = mix(red, navy, smoothstep(-sharp, sharp, hue * .75 + dry * .25 - mix(.56, .36, smoothstep(1.12, 1.42, y))));
      col = mix(col, paint, smoothstep(-sharp, sharp, stroke) * on(panel) * step(-.01, z));
      col = mix(col, red, on(.050 - abs(z + .030) - (1.405 - y) * .55) * on(1.405 - y) * on(x - .140) * on(.232 - x));
      col = mix(col, mix(red, navy, on(z + .034)), on(x - .303) * line(z + .034, .024) * on(y - 1.38));`,
    shorts: `col = ${c("#1e2547")};`,
    print: { name: "AHN S Y", country: "KOREA", ink: "#232a5c", flag: "kr", mark: "#f5f5f7" },
  },
  // Rio 2016: the red dress with thin gold lines over black shorts, orange and purple shoes.
  marinn: {
    skin: "#e2ae8c", hair: "#2a1a14", build: build("marinn", { legs: 0.016, shoulders: 0.006, chest: 0.99, leg: 1.03, arm: 1.04, waist: 1.0 }), cut: cut({ sleeve: 0.1, hem: 0.60, shorts: 0.605, wide: 0.7, skirt: 0.690, dress: true, sock: 0.140, chain: 0.0016 }),
    bands: [wrist("R", "#d21a2b", 0.042), wrist("L", "#d21a2b", 0.042)], neck: { v: 0.062, trim: "#b81525", width: 0.005 }, chain: "#2a2226", sock: "#f3e4e6",
    shoe: { upper: "#ff6a35", toe: "#ff6a35", panel: "#5b3592", sole: "#ff6a35", gum: "#c79a5b", lace: "#ff8a58" },
    shirt: `
      col = ${c("#d81a2b")};
      // Six gold lines across the front, the lower ones shorter, and one on each strap.
      float n = clamp(floor((1.415 - y) / .070 + .5), 0., 5.), rule = line(y - 1.415 + n * .070, .0017) * on(.128 - n * .011 - x);
      rule = max(rule, line(y - 1.470, .0015) * line(x - .118, .022));
      col = mix(col, ${c("#e0b84c")}, rule * step(0., z));`,
    shorts: `
      vec3 black = ${c("#1a1a20")} * (1. + .25 * step(.8, noise(p.xy * 420.)));
      col = vPart > 5. ? ${c("#d81a2b")} : black;`,
    print: { name: "MARINN", country: "SPAIN", ink: "#f5f5f5", flag: "es", mark: "#f5f5f5" },
  },
  // Pink that deepens to plum, with falling cherry blossoms, a navy skirt and black sleeves on both calves.
  shinda: {
    skin: "#ecc4a8", hair: "#4a3022", build: build("shinda", { legs: 0.014, shoulders: 0.0, chest: 0.98, waist: 0.98, leg: 1.0, arm: 1.0 }), cut: cut({ sleeve: 0.245, hem: 0.855, shorts: 0.70, skirt: 0.680, sock: 0.175, chain: 0.0014 }),
    bands: [{ on: "leg", side: "R", from: 0.235, to: 0.455, thick: 0.0035, color: "#17181d" }, { on: "leg", side: "L", from: 0.235, to: 0.455, thick: 0.0035, color: "#17181d" }],
    neck: { v: 0.040, trim: "#1f2450", width: 0.009 }, chain: "#d9b45a", sock: WHITE,
    shoe: { upper: "#24345e", toe: "#24345e", panel: "#5fd8c6", sole: "#f1f4f6", gum: "#5fd8c6", lace: "#5fd8c6" },
    shirt: `
      vec3 pink = ${c("#ee5a9f")}, plum = ${c("#a81f63")};
      col = mix(plum, pink, smoothstep(.90, 1.30, y + p.x * .18));
      // Blossoms fall from her left shoulder to the right hip, whole ones and loose petals. The name on the back stays clear.
      float fall = smoothstep(.17, .02, abs(y - 1.27 - p.x * 1.15)) * max(step(0., z), step(y, 1.20)), soft = fwidth(p.x) + fwidth(p.y);
      for (int i = 0; i < 2; i++) {
        float k = float(i), cell = .066 - k * .030; vec2 q = p.xy + k * .019, g = floor(q / cell), u = (fract(q / cell) - .5) * cell;
        float n = hash(g + k * 17.); u = rot(u + .010 * (1. - k) * (vec2(hash(g + 5.), hash(g + 9.)) - .5), n * 6.28);
        float turn = atan(u.x, u.y), petal = abs(fract(turn / 1.2566 + .5) - .5) * 1.2566, far = length(u);
        // Five round petals, each with a nick in its tip; or a single one.
        float bloom = .0205 * (.66 + .34 * cos(petal * 5.)) - .0035 * smoothstep(.16, .0, petal) - far, loose = .0085 - length(vec2(u.x * (1.6 + u.y * 60.), u.y));
        float there = step(1. - fall * (.72 - k * .28), hash(g * 1.3 + 2. + k));
        col = mix(col, ${c("#ffd3e4")}, smoothstep(-soft, soft, k < .5 ? bloom : loose) * there);
        col = mix(col, plum, smoothstep(-soft, soft, .0032 - far) * there * (1. - k));
      }
      col = mix(col, ${c("#1f2450")}, on(.030 - abs(z + .030) - (1.405 - y) * .10) * on(1.405 - y) * on(x - .1));
      col = mix(col, ${c("#1f2450")}, on(x - .234));`,
    shorts: `col = ${c("#1f2450")}; col = mix(col, ${c("#ee5a9f")}, line(y - .694, .0030) * step(5., vPart));`,
    print: { name: "C. SHINDA", country: "JAPAN", ink: "#ffffff", flag: "jp", mark: "#ffffff" },
  },
  // Made up for him: a black shirt that falls apart into the blocks of an old video game.
  mixy: {
    skin: "#d8a884", hair: "#1d1614", build: build("mixy", { shoulders: 0.002, chest: 1.0, waist: 0.99, arm: 1.02, leg: 1.0 }), cut: cut({ sleeve: 0.395, hem: 0.83, shorts: 0.60, wide: 1.07, chain: 0.0034 }),
    bands: [wrist("L", "#35d6a4", 0.055)], neck: { v: 0, trim: "#35d6a4", width: 0.010 }, chain: "#d4d8dd", sock: "#15161b",
    shoe: { upper: "#f2f4f5", toe: "#f2f4f5", panel: "#35d6a4", sole: "#f2f4f5", gum: "#8a5cf0", lace: "#1a1b21" },
    shirt: `
      col = ${c("#15161c")};
      vec2 side = vec2(x > .24 ? p.x : p.x + p.z * .5, y), g = floor(side / .0235), u = fract(side / .0235);
      // Full at the hem, and the last loose blocks reach the chest.
      float full = smoothstep(1.24, .86, y + .05 * sin(p.x * 11. + 1.)), n = hash(g + 3.);
      // From afar a block is no bigger than a dot of the screen: the blocks run together there, or they would flicker.
      float w = max(length(vec2(dFdx(side.x), dFdy(side.x))), length(vec2(dFdx(side.y), dFdy(side.y)))) / .0235, far = smoothstep(.12, .4, w);
      float block = min(min(u.x, 1. - u.x), min(u.y, 1. - u.y)) - .05;
      vec3 tint = n < .5 ? ${c("#35d6a4")} : n < .8 ? ${c("#1f8f86")} : ${c("#8a5cf0")};
      col = mix(col, mix(tint, ${c("#329c97")}, far), mix(smoothstep(-w, w, block) * step(1. - full, hash(g * 1.7 + 11.)), full, far * .85) * step(x, .24));
      col = mix(col, ${c("#35d6a4")}, line(x - .378, .0045));`,
    shorts: `
      col = ${c("#15161c")};
      vec2 side = vec2(z, y) / .0235, g = floor(side);
      float far = smoothstep(.12, .4, max(length(vec2(dFdx(side.x), dFdy(side.x))), length(vec2(dFdx(side.y), dFdy(side.y)))));
      col = mix(col, mix(hash(g + 7.) < .6 ? ${c("#35d6a4")} : ${c("#8a5cf0")}, ${c("#5cb4ae")}, far), mix(step(.45, hash(g * 1.7 + 4.)), .55, far) * on(.036 - abs(z)) * on(x - .1));`,
    print: { name: "ĐỘ MIXY", country: "VIETNAM", ink: "#f3f4f6", flag: "vn", mark: "#35d6a4" },
  },
  // Made up for him in the red and yellow of Vietnam: yellow shoulders, and the sun and rings of a bronze drum at the hip.
  minh: {
    skin: "#cb9872", hair: "#171312", build: build("minh", { shoulders: 0.004, chest: 1.0, waist: 0.96, arm: 1.0, leg: 1.03 }), cut: cut({ sleeve: 0.385, hem: 0.84, shorts: 0.625, wide: 1.05 }),
    bands: [wrist("R", "#f6c21c", 0.050)], neck: { v: 0.030, trim: "#f6c21c", width: 0.011 }, sock: "#f4f4f2",
    shoe: { upper: "#f5f3ee", toe: "#f5f3ee", panel: "#d81f1a", sole: "#f5f3ee", gum: "#f6c21c", lace: "#d81f1a" },
    shirt: `
      col = ${c("#d81f1a")};
      vec2 q = vec2(p.x + .075, y - .985); float r = length(q), a = atan(q.y, q.x), body = step(x, .24);
      // Rays in the middle, rings around it; the teeth between two rings blend from afar.
      float turn = abs(fract(a * 14. / 6.2832) - .5) * 2., teeth = smoothstep(.5 - fwidth(r) * 60., .5 + fwidth(r) * 60., turn);
      float sun = on(.040 * mix(.38, 1., pow(turn, 2.)) - r);
      float ring = max(max(line(r - .052, .0020), line(r - .060, .0012)), max(line(r - .088, .0020), max(line(r - .096, .0012), line(r - .130, .0024))));
      ring = max(ring, teeth * on(r - .066) * on(.081 - r));
      col = mix(col, ${c("#f6c21c")}, max(sun, ring) * step(0., z) * body);
      // The shoulders, down to the sleeves along a slant.
      float yoke = x + (y - 1.45) * .9 - .125;
      col = mix(col, ${c("#f6c21c")}, on(yoke) * step(1.2, y));
      col = mix(col, ${c("#8e120f")}, line(yoke + .009, .0045) * step(1.2, y));
      col = mix(col, ${c("#d81f1a")}, on(x - .368));`,
    shorts: `col = ${c("#a81613")}; col = mix(col, ${c("#f6c21c")}, on(.011 - abs(z + .004)) * on(x - .1));`,
    print: { name: "TIẾN MINH", country: "VIETNAM", ink: "#f6d24a", flag: "vn", mark: "#f6c21c" },
  },
}

// The plain kits of the first version, in the same terms.
export function plain(k: Kit): Outfit {
  const g = k.girth
  return {
    skin: k.skin, hair: k.hair, build: { ...MAN, chest: g, waist: g, seat: g, arm: g, leg: g }, cut: cut(),
    bands: [wrist("R", "#f0f0f0", 0.048)], neck: { v: 0, trim: k.shirt, width: 0.014 }, sock: "#f0f0f0",
    shoe: { upper: k.shoes, toe: k.shoes, panel: k.shirt, sole: "#eeeeee", gum: "#c9a26b", lace: "#eeeeee" },
    shirt: `
      vec3 shirt = ${c(k.shirt)}, trim = ${c(k.trim)};
      float yoke = 1.405 + x * .16 + z * .25;
      col = mix(shirt, trim, max(on(y - yoke), line(y - yoke + .017, .0045)));
      col = mix(col, shirt * .8, on(x - .372));`,
    shorts: `col = mix(${c(k.shorts)}, ${c(k.trim)}, on(.014 + .04 * smoothstep(.72, .58, y) - abs(z - .012)) * smoothstep(.125, .14, x));`,
  }
}
