// Paint. Every part of the body is coloured by the position each point has in
// the rest pose, so edges stay sharp at any distance. The cloth gets folds, and
// its loose ends lag behind the body. Names and small marks come from a canvas.
import * as THREE from "three"
import { buildBody, type Warp } from "./body"
import { PART, type Shape } from "./mesh"
import type { Flag, Outfit } from "./outfits"
export { KITS, type Kit } from "./outfits"

const v3 = (hex: string) => { const k = new THREE.Color(hex); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})` }
const f = (n: number) => n.toFixed(5)

const REGIONS = /* glsl */`
  varying vec3 vRest;
  // Height of the hairline around the head, low at the nape and high at the brow.
  float hairline(vec3 p) { return mix(1.635, 1.786, smoothstep(-.035, .080, p.z)) - .012 * smoothstep(.03, .08, abs(p.x)); }
`

const TOOLS = /* glsl */`
  uniform vec3 uSkin, uHair; uniform sampler2D uPrint;
  float gCloth;
  float on(float d) { float w = max(fwidth(d), 1e-5); return smoothstep(-w, w, d); }
  float line(float d, float w) { return on(w - abs(d)); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u); return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), u.x), u.y); }
  vec2 rot(vec2 p, float a) { float s = sin(a), k = cos(a); return vec2(k * p.x - s * p.y, s * p.x + k * p.y); }
  float star(vec2 p) { float a = atan(p.x, p.y), k = 6.2832 / 5.; a = abs(mod(a + k * .5, k) - k * .5); return .0062 - length(p) * (cos(a) + sin(a) * 1.35); }
  // Wrinkles: long soft ridges, bent by a slower noise so that no two run alike.
  float ridges(vec2 p) { p += .9 * vec2(noise(p * .7 + 7.), noise(p * .6 + 31.)); float n = 1. - abs(2. * noise(p) - 1.); return n * n * (3. - 2. * n); }
  // Height of the folds, in metres, at a point in the rest pose.
  float drape(vec3 p, float part) {
    float x = abs(p.x), side = p.x > 0. ? 1. : -1., around = p.x + p.z * .8;
    if (part > 2.5) { // Shorts and skirts: creases fan out from the crotch and hang towards the hem.
      vec2 q = vec2(around, p.y);
      return .0030 * ridges(rot(q, .5) * vec2(26., 9.)) + .0022 * ridges(rot(q, -.9) * vec2(10., 34.) + 9.) * smoothstep(.70, .84, p.y);
    }
    // Sleeves: rings that lean, deeper on the inside of the arm.
    float arm = smoothstep(.18, .25, x) * step(1.2, p.y), turn = (p.z + .064) * .9;
    float sleeve = .0030 * ridges(vec2(x * 30. + turn * 14., turn * 16. + side * 5.)) * (.5 + .5 * smoothstep(1.46, 1.40, p.y));
    // The trunk: drag lines from the armpit to the far hip, slack above the hips.
    float pit = smoothstep(.02, .13, x) * smoothstep(1.02, 1.22, p.y) * smoothstep(1.46, 1.36, p.y), slack = smoothstep(1.22, 1.0, p.y);
    vec2 q = vec2(around, p.y);
    return mix(.0034 * ridges(rot(q, side * .62) * vec2(9., 27.) + side * 3.) * pit + .0034 * ridges(rot(q, .25) * vec2(8., 24.) + 17.) * slack + .0022 * ridges(rot(q, -.2) * vec2(20., 6.) + 40.) * (.35 + .65 * slack), sleeve, arm);
  }
  // Halftone: dots that grow with t until they join. Far away it is a plain blend.
  float dots(vec2 p, float t) {
    vec2 q = p / .0125; float w = max(fwidth(q.x), fwidth(q.y));
    vec2 g = fract(q) - .5; float d = t * .74 - length(g);
    return mix(smoothstep(-w, w, d), clamp(3.14 * t * t * .55, 0., 1.), smoothstep(.35, .8, w));
  }
  vec3 headColor(vec3 p, vec3 skin, inout float rough) {
    float x = abs(p.x), y = p.y;
    vec3 col = skin;
    if (y > hairline(p)) { rough = .35; return uHair * (1. + .5 * sin(p.x * 260. + p.z * 60.) * .18); }
    if (p.z < .045) return col;
    float eye = length(vec2((x - .034) / .0155, (y - 1.722) / .0082));
    float iris = length(vec2(x - .0335, y - 1.7225));
    if (eye < 1.) { col = vec3(.93); rough = 0.; if (iris < .0068) col = vec3(.10, .055, .03); if (iris < .0032) col = vec3(.01); if (length(vec2(p.x - sign(p.x) * .0335 - .002, y - 1.725)) < .0014) col = vec3(1.); }
    else if (eye < 1.22 && y > 1.722) col = uHair;
    if (x > .017 && x < .053 && abs(y - 1.7445 + abs(x - .038) * .22) < .0032) col = uHair;
    if (x < .023 && abs(y - 1.652 - x * x * 5.) < .0017) col = skin * .42;
    else if (x < .018 && y < 1.651 && y > 1.644) col = skin * vec3(.92, .72, .70);
    col = mix(col, skin * vec3(1., .80, .76), .35 * smoothstep(.022, .0, length(vec2(x - .05, y - 1.688))));
    return col;
  }
`

// The colour of one point: which part it is on, then the outfit's own paint.
function paint(o: Outfit, flip: boolean): string {
  const s = o.shoe, n = o.neck, vb = 1.487 - n.v
  // How far a point lies inside the neck opening, for the trim around it.
  const open = n.v ? `(y - ${f(vb)} - x * ${f(n.v / 0.068)} - max(0., .03 - z) * 2.)` : "-1."
  return /* glsl */`
    vec3 p = vec3(${flip ? "-" : ""}vRest.x, vRest.y, vRest.z), col = uSkin;
    float x = abs(p.x), y = p.y, z = p.z, h = y + (z + .03) * .34;
    gCloth = 0.;
    vec4 back = texture2D(uPrint, vec2(.5 - p.x / .32, .5 + (y - 1.255) / .32)), front = texture2D(uPrint, vec2(.5 + p.x / .32, (y - 1.255) / .32));
    if (vPart < .5) { if (y > 1.54) col = headColor(p, col, gCloth); }
    else if (vPart < 1.5) {
      // The shade of the jaw, as the heads have it.
      col *= 1. - .30 * smoothstep(1.525, 1.60, y);
      { ${o.ink ?? ""} }
      if (y < 1.) {
        gCloth = on(${f(o.cut.sock)} - y);
        col = mix(col, ${v3(o.sock)} * (1. - .07 * step(.5, fract(y * 210.)) * step(${f(o.cut.sock - 0.03)}, y)), gCloth);
      }
    }
    else if (vPart < 2.5) {
      gCloth = 1.;
      { ${o.shirt} }
      float hem = min(y - ${f(o.cut.hem)}, ${o.cut.sleeve < 0.2 ? "9." : `${f(o.cut.sleeve)} - x`});
      col *= 1. - .22 * line(hem - .013, .0007);
      float gap = ${open}, brim = 1.504 - h;
      col = mix(col, ${v3(n.trim)}, max(on(${f(n.width)} - brim - 1.1 * max(0., length(vec2(x, z + .028)) - .076)) * on(.11 - length(vec2(x, z + .028))), on(gap + ${f(n.width)})));
      vec4 ink = z < 0. ? back : front;
      col = mix(col, ink.rgb / max(ink.a, .01), ink.a * step(1.257, y) * step(y, 1.413) * step(x, .158));
    }
    else if (vPart < 3.5 || abs(vPart - 6.) < .5) {
      gCloth = 1.;
      { ${o.shorts} }
      float hem = y - (vPart > 5. ? ${f(o.cut.skirt)} : ${f(o.cut.shorts)});
      col *= 1. - .25 * line(hem - .014, .0008);
${o.print ? `
      // The house mark near the hem of the left leg, as two strokes.
      vec2 q = vec2(p.x - .118, hem - .05);
      col = mix(col, ${v3(o.print.mark)}, step(0., z) * max(line(q.y - q.x * .9, .0022) * line(q.x, .012), line(q.y - .008 - q.x * .9, .0022) * line(q.x - .003, .009)));` : ""}
    }
    else if (vPart < 4.5) {
      float sx = x - .090 - .004 * smoothstep(0., .1, z), up = y - (.118 - .070 * smoothstep(.025, .150, z));
      gCloth = .55;
      col = mix(${v3(s.upper)}, ${v3(s.toe)}, on(z - .128 + abs(sx) * .5));
      // Overlays: a claw on each side, a heel cup, and the lacing over the tongue.
      float claw = max(line(z - .040 - (y - .02) * .75, .0085), max(line(z - .068 - (y - .02) * .55, .0065), line(z - .008 - (y - .02) * .9, .0060)));
      col = mix(col, ${v3(s.panel)}, max(claw * on(abs(sx) - .017) * on(.088 - y), on(-.066 - z + y * .22)));
      float tongue = on(.0165 - abs(sx)) * on(.112 - z) * on(z - .012);
      col = mix(col, ${v3(s.upper)} * .72, tongue);
      col = mix(col, ${v3(s.lace)}, tongue * line(mod(z + abs(sx) * .25, .0145) - .007, .0032));
      col *= 1. - .45 * on(y - .112 + .070 * smoothstep(.025, .150, z) - .5 * step(.03, z));
      col *= 1. - .30 * line(z - .128 + abs(sx) * .5, .0009);
    }
    else if (vPart < 5.5) { col = ${v3(o.collar ?? "#ffffff")}; gCloth = 1.; }
    else if (vPart < 7.5) { col = mix(${v3(s.sole)}, ${v3(s.gum)}, on(.0075 - y)); col = mix(col, ${v3(s.panel)}, line(y - .019, .0016) * step(z, .02)); gCloth = .6; }
    else if (vPart < 8.5) { col = ${v3(o.chain ?? "#ffffff")}; gCloth = -.6; }
    ${o.bands.map((b, i) => `else if (vPart < ${PART.BAND + i}.5) { col = ${v3(b.color)}; gCloth = 1.; col *= 1. - .10 * step(.5, fract(${b.on === "arm" ? "x" : "y"} * 260.)); }`).join("\n    ")}
    if (gCloth > .9 && ((vPart > 1.5 && vPart < 3.5) || abs(vPart - 6.) < .5)) col *= .86 + 28. * drape(vRest, vPart);
    // The inside of cloth, seen through an opening, lies in shade.
    diffuseColor.rgb = gl_FrontFacing ? col : col * (vPart < 1.5 ? .75 : .4);`
}

export interface Dressed { sway: THREE.Vector3, head: THREE.Group, skin: THREE.Color }

// The rig of a left-hander is mirrored, so its sides swap.
export function shapeOf(o: Outfit, flip: boolean): Shape {
  return { build: o.build, cut: o.cut, v: o.neck.v, bands: o.bands.map(({ color: _, ...b }) => flip ? { ...b, side: b.side === "L" ? "R" as const : "L" as const } : b) }
}

// `head` hangs from the head bone, upright and facing +Z, with its origin at the
// bone; `painted` draws the simple face used when there is no modelled one.
export function dress(model: THREE.Object3D, headBone: THREE.Bone, headRest: THREE.Quaternion, headPos: THREE.Vector3, o: Outfit, warp: Warp, rests: Map<string, THREE.Matrix4>, flip: boolean, painted: boolean): Dressed {
  const sway = new THREE.Vector3(), skin = new THREE.Color(o.skin)
  const mesh = buildBody(model, shapeOf(o, flip), warp, rests, painted)
  const uniforms = { uSkin: { value: skin }, uHair: { value: new THREE.Color(o.hair) }, uPrint: { value: print(o) }, uSway: { value: sway } }
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.72, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), code = paint(o, flip)
  // Each outfit is its own program; without a key three would share the first.
  mat.customProgramCacheKey = () => code
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float part, loose; attribute vec3 paint; varying float vPart; uniform vec3 uSway;\n" + REGIONS)
      .replace("#include <begin_vertex>", /* glsl */`
        vRest = paint; vPart = part;
        float mane = smoothstep(-.004, .012, paint.y - hairline(paint)) * step(1.6, paint.y) * step(abs(paint.x), .12) * step(part, .5);
        vec3 transformed = position + objectNormal * mane * .012;`)
      .replace("#include <skinning_vertex>", /* glsl */`
        #include <skinning_vertex>
        // The hem trails the body and ripples as it moves.
        float ripple = sin(paint.x * 34. + paint.y * 21. + paint.z * 40. + uSway.x * 60. + uSway.z * 60.);
        // Where the drag presses cloth against the body, the body holds it.
        // Away from the limb inside: a turned hem has to move with the cloth in front of it.
        vec3 away = paint.y > 1.2 && abs(paint.x) > .24 ? vec3(0., paint.y - 1.436, paint.z + .064) : vec3(paint.x - (abs(part - 3.) < .5 ? sign(paint.x) * .09 : 0.), 0., paint.z);
        away = normalize(mat3(skinMatrix) * away + 1e-5);
        vec3 drag = uSway - away * min(0., dot(uSway, away)) * .95;
        transformed += loose * (drag + away * (.5 + .5 * ripple) * (.16 * length(uSway) + .004));`)
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vPart;\n" + REGIONS + TOOLS)
      .replace("#include <color_fragment>", code)
      .replace("#include <normal_fragment_maps>", /* glsl */`
        #include <normal_fragment_maps>
        if (gCloth > .9 && ((vPart > 1.5 && vPart < 3.5) || abs(vPart - 6.) < .5)) {
          float h = drape(vRest, vPart) * 1.5;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 push = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) / max(abs(det), 1e-9);
          normal = normalize(normal - push * min(1., .6 / max(length(push), 1e-6)));
        }`)
      // The same light bleeding past the shadow edge as on the modelled heads.
      .replace("#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * vec3(.055, .018, .010) * (1. - clamp(abs(gCloth), 0., 1.));\n#include <opaque_fragment>")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.50, .88, gCloth);")
  }
  mesh.material = mat
  // Cloth is a single layer, so both its sides cast; the offset keeps it out of its own shadow.
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 6 })
  const head = new THREE.Group()
  // Undo the bone's rest rotation, so the head is modelled upright, facing +Z.
  head.quaternion.copy(headRest).invert()
  headBone.add(head)
  if (painted) face(head, o, headPos)
  return { sway, head, skin }
}

// Nose, ears and hair volume; the rest of the face is painted in the shader.
function face(head: THREE.Group, o: Outfit, origin: THREE.Vector3) {
  const hair = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.6 }), skin = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.55 })
  const ball = new THREE.SphereGeometry(1, 18, 12)
  const add = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
    const b = new THREE.Mesh(ball, m)
    b.position.set(x, y, z).sub(origin); b.scale.set(sx, sy, sz); b.rotation.set(rx, ry, rz); b.castShadow = true; head.add(b)
  }
  add(skin, 0, 1.692, 0.113, 0.0095, 0.019, 0.013, -0.35)
  for (const s of [1, -1]) add(skin, s * 0.088, 1.704, -0.004, 0.009, 0.024, 0.015, 0, 0, s * -0.12)
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2
    add(hair, a * 0.066, 1.818 - a * a * 0.022, 0.058 - a * a * 0.03, 0.020, 0.017, 0.042, -0.55, a * 0.5, -a * 0.5)
    add(hair, a * 0.060, 1.834 - a * a * 0.024, 0.008 - a * a * 0.01, 0.022, 0.014, 0.048, -0.2, a * 0.3, -a * 0.5)
  }
}

// ---- The printed layer: back lettering above, chest marks below, each 32 x 16 cm ----
const FONT = `"Archivo Variable", "Arial Narrow", Arial, sans-serif`

function print(o: Outfit): THREE.Texture {
  // Outside a browser (the measuring scripts) there is nothing to draw on.
  if (typeof document === "undefined" || !o.print) { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t }
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!, k = o.print
  canvas.width = canvas.height = 1024
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  const text = (s: string, y: number, size: number, wide: number, ink: string) => {
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 ${size}px ${FONT}`
    g.save(); g.translate(512, y); g.scale(Math.min(1, wide / g.measureText(s).width), 1); g.fillText(s, 0, 0); g.restore()
  }
  const draw = () => {
    g.clearRect(0, 0, 1024, 1024)
    text(k.name, 190, 136, 640, k.ink)
    text(k.country, 318, 104, 560, k.ink)
    feather(g, 512, 430, 46, k.ink)
    // On the chest: the flag, and the mark across from it.
    const at = k.at ?? 1
    feather(g, at < 0 ? 762 : 262, 606, 42, k.mark)
    if (k.flag) flag(g, k.flag, 440 + 250 * at, 560, 144, 96)
    t.needsUpdate = true
  }
  draw()
  document.fonts?.load(`800 100px ${FONT}`).then(draw, () => {})
  return t
}

// The house mark, drawn for this game: three feathers of a shuttle.
function feather(g: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string) {
  g.save(); g.translate(x, y); g.fillStyle = ink
  for (const a of [-0.55, 0, 0.55]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(0, r * 0.75); g.lineTo(-r * 0.2, -r * 0.65); g.lineTo(r * 0.12, -r); g.lineTo(r * 0.2, -r * 0.6); g.fill(); g.restore() }
  g.restore()
}

function flag(g: CanvasRenderingContext2D, of: Flag, x: number, y: number, w: number, h: number) {
  const box = (c: string, a: number, b: number, d: number, e: number) => { g.fillStyle = c; g.fillRect(x + a * w, y + b * h, d * w, e * h) }
  const disc = (c: string, a: number, b: number, r: number, from = 0, to = 7) => { g.fillStyle = c; g.beginPath(); g.arc(x + a * w, y + b * h, r * h, from, to); g.fill() }
  const star = (c: string, a: number, b: number, r: number, points = 5, inner = 0.4) => {
    g.fillStyle = c; g.beginPath()
    for (let i = 0; i < points * 2; i++) { const q = i * Math.PI / points - Math.PI / 2, d = r * h * (i & 1 ? inner : 1); g.lineTo(x + a * w + Math.cos(q) * d, y + b * h + Math.sin(q) * d) }
    g.fill()
  }
  if (of === "my") { box("#ffffff", 0, 0, 1, 1); for (let i = 0; i < 7; i++) box("#d4202a", 0, i * 2 / 14, 1, 1 / 14); box("#16266e", 0, 0, 0.5, 8 / 14); disc("#ffcc00", 0.19, 0.29, 0.21); disc("#16266e", 0.23, 0.29, 0.18); star("#ffcc00", 0.34, 0.29, 0.16, 14, 0.6) }
  if (of === "cn") { box("#d8131c", 0, 0, 1, 1); star("#ffde00", 0.18, 0.28, 0.17); for (const [a, b] of [[0.35, 0.1], [0.42, 0.22], [0.42, 0.38], [0.35, 0.5]]) star("#ffde00", a, b, 0.06) }
  if (of === "id") { box("#ce1126", 0, 0, 1, 0.5); box("#ffffff", 0, 0.5, 1, 0.5) }
  if (of === "dk") { box("#c8102e", 0, 0, 1, 1); box("#ffffff", 0.32, 0, 0.12, 1); box("#ffffff", 0, 0.42, 1, 0.16) }
  if (of === "jp") { box("#ffffff", 0, 0, 1, 1); disc("#bc002d", 0.5, 0.5, 0.31) }
  if (of === "vn") { box("#da251d", 0, 0, 1, 1); star("#ffdd00", 0.5, 0.52, 0.32) }
  if (of === "es") { box("#c60b1e", 0, 0, 1, 1); box("#ffc400", 0, 0.25, 1, 0.5); box("#b5722a", 0.24, 0.36, 0.12, 0.28) }
  // Red shirts need an edge around red flags.
  if (of === "cn" || of === "es" || of === "vn" || of === "dk") { g.strokeStyle = of === "dk" ? "#ffffff" : "#ffd95a"; g.lineWidth = 5; g.strokeRect(x, y, w, h) }
  if (of === "kr") {
    box("#ffffff", 0, 0, 1, 1); disc("#0047a0", 0.5, 0.5, 0.25); disc("#cd2e3a", 0.5, 0.5, 0.25, Math.PI, 0); disc("#cd2e3a", 0.4167, 0.5, 0.125); disc("#0047a0", 0.5833, 0.5, 0.125)
    for (const [a, b, r] of [[0.2, 0.22, -0.6], [0.8, 0.22, 0.6], [0.2, 0.78, 0.6], [0.8, 0.78, -0.6]]) { g.save(); g.translate(x + a * w, y + b * h); g.rotate(r + Math.PI / 2); g.fillStyle = "#111"; for (const i of [-1, 0, 1]) g.fillRect(-h * 0.11, i * h * 0.065 - 2, h * 0.22, 4); g.restore() }
  }
}
