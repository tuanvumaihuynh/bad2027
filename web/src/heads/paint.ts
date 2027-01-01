// Skin, eyes and hair materials. Edges that must stay sharp (lids, lips, irises,
// the hairline) are drawn from each point's place on the resting face, so
// blinking, gaze and a clenched mouth cost only a few uniforms.
import * as THREE from "three"
import type { Face } from "./data"

export interface Live { lid: { value: number }, gaze: { value: THREE.Vector2 }, grit: { value: number }, sway: { value: THREE.Vector3 }, neck: { value: THREE.Matrix4 }, chest: { value: THREE.Matrix4 }, free: { value: THREE.Matrix4 }, collar: { value: THREE.Vector4 } }
export const live = (): Live => ({ lid: { value: 0 }, gaze: { value: new THREE.Vector2() }, grit: { value: 0 }, sway: { value: new THREE.Vector3() }, neck: { value: new THREE.Matrix4() }, chest: { value: new THREE.Matrix4() }, free: { value: new THREE.Matrix4() }, collar: { value: new THREE.Vector4() } })

const COMMON = /* glsl */`
  varying vec3 vRest, vAlong; varying vec4 vFx; varying float vKind;
  uniform vec4 uEye, uLip; uniform vec3 uLid; uniform float uShut, uGrit, uGape;
  // Upper and lower lid at x, as in sculpt.ts.
  vec2 lids(float x) {
    float u = clamp((x - uEye.x) / uEye.y, -1., 1.), k = 1. - u * u, slant = 22. + uEye.z * u;
    float up = slant + uLid.x * (1. - pow(abs(u + .12 * k), 2.3)) * (1. - .22 * uGrit), lo = slant - uLid.y * (1. - pow(abs(u - .15 * k), 2.2)) * (1. - .35 * uGrit);
    return vec2(mix(up, lo - .1, uShut), lo);
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float edge(float d) { float w = max(fwidth(d), 1e-4); return smoothstep(-w, w, d); }
`
// The mouth opens around its line, lids roll over the eyeball, the brows drop, and loose hair trails.
const MOVE = /* glsl */`
  vRest = rest; vFx = fx; vKind = lid.w; vAlong = normalMatrix * vec3(position.x, (position.y - 1.72) * .6, position.z + .02);
  float gape = uGape + uGrit * 5.8, shut = max(uShut, .22 * uGrit);
  vec3 transformed = position;
  transformed.y += (fx.x * gape + lid.x * shut + lid.z * uGrit * (1. - uShut)) * .001;
  transformed.z += (lid.y * shut + shut * (1. - shut) * min(4., -lid.x)) * .001;
  transformed.y -= fx.y * uGrit * .0034;
  transformed.x -= sign(rest.x) * fx.y * uGrit * .0012;
`
// Light enters skin and comes out a little further on, red furthest: the shadow's edge is soft and warm.
// The head itself keeps light from behind off its front, also from lamps without a shadow map.
const SOFT = THREE.ShaderChunk.lights_physical_pars_fragment.replace("vec3 irradiance = dotNL * directLight.color;", /* glsl */`
  float clear = mix(smoothstep(-.25, .3, dot(normalize(vAlong), directLight.direction)), 1., vMeet);
  vec3 irradiance = dotNL * clear * directLight.color;`).replace("reflectedLight.directDiffuse += irradiance *", /* glsl */`
  vec3 reach = vec3(.27, .12, .08) * gSoft, bent = clamp((dot(geometryNormal, directLight.direction) + reach) / (1. + reach), 0., 1.);
  reflectedLight.directDiffuse += mix(irradiance, (bent * bent * (2. - bent) * .35 + bent * .65) * clear * directLight.color, gSoft) *`)

function wire(mat: THREE.MeshStandardMaterial, f: Face, l: Live, name: string, own: Record<string, THREE.IUniform>, head: string, color: string, extra: [string, string][] = [], move = MOVE, hang = "") {
  const uniforms: Record<string, THREE.IUniform> = {
    uEye: { value: new THREE.Vector4(f.eyeX, f.eyeW, f.slant, f.crease) }, uLid: { value: new THREE.Vector3(f.lidUp, f.lidLo, f.lash) },
    uLip: { value: new THREE.Vector4(f.mouthW, f.upH, f.loH, f.smile) }, uGape: { value: f.gape }, uNeck: l.neck, uChest: l.chest, uFree: l.free, uCollar: l.collar, uShut: l.lid, uGrit: l.grit, uGaze: l.gaze, uSway: l.sway, ...own,
  }
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 rest; attribute vec4 fx, lid; uniform vec3 uSway;\n" + COMMON.replace(/float edge.*\n/, "")).replace("#include <begin_vertex>", move)
    if (hang) sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + hang).replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = mat3(hung()) * objectNormal;")
    let s = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec2 uGaze;\n" + COMMON + head).replace("#include <color_fragment>", color)
    for (const [a, b] of extra) s = s.replace(a, b)
    sh.fragmentShader = s
  }
  mat.customProgramCacheKey = () => "head-" + name
  return mat
}
const col = (h: string) => ({ value: new THREE.Color(h) })

// The neck bends: `hang` says how much of a point follows the neck and the chest, and how close it is to the body's own skin.
// Skin that comes down on the collar, as at the nape of a head tipped back, lies on it in folds. `uFree` undoes the
// movement of the chest, and `uCollar` gives the height above the collar.
const HANG = "attribute vec3 hang; uniform mat4 uNeck, uChest, uFree; uniform vec4 uCollar; varying float vMeet;\nmat4 hung() { return mat4(1. - hang.x - hang.y) + uNeck * hang.x + uChest * hang.y; }\n"
const BENT = "{ float high = dot(uCollar, vec4(transformed, 1.)); transformed = (hung() * vec4(transformed, 1.)).xyz; if (high > 0.) transformed += mat3(uChest) * vec3(0., max(0., high * .25 - dot(uCollar, uFree * vec4(transformed, 1.))) * smoothstep(.06, .03, high), 0.); }"
// The shadow of the same skin.
export function skinShadow(l: Live): THREE.Material {
  const mat = new THREE.MeshDepthMaterial({ side: THREE.BackSide })
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uNeck: l.neck, uChest: l.chest, uFree: l.free, uCollar: l.collar })
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + HANG).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + BENT)
  }
  mat.customProgramCacheKey = () => "head-shadow"
  return mat
}

export function skinMaterial(f: Face, hair: string, fade: number, buzz: number, l: Live): THREE.Material {
  return wire(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide, roughness: 0.5, sheen: 0.12, sheenRoughness: 0.45, sheenColor: new THREE.Color(f.skin).multiplyScalar(0.6) }), f, l, "skin", {
    uSkin: col(f.skin), uLipColor: col(f.lip), uHair: col(hair), uBuzz: { value: buzz }, uBeard: { value: new THREE.Vector4(f.beard, f.moustache, fade, f.blush) },
    uMole: { value: new THREE.Vector3(...f.mole) }, uNose: { value: new THREE.Vector3(f.noseW, f.fold, f.dimple) },
    uBrow: col(f.browColor ?? hair), uBrowAt: { value: new THREE.Vector4(f.browIn - 1, f.browOut + 2, f.browY - 1.5, f.browTall) }, uBrowBend: { value: new THREE.Vector2(f.browSlant, f.browArch) },
  }, "uniform vec3 uSkin, uLipColor, uHair, uMole, uBrow; uniform vec4 uBrowAt; uniform vec2 uBrowBend; uniform vec4 uBeard; uniform vec3 uNose; uniform float uBuzz; varying float vMeet; float gGloss, gBump, gSoft;\n", /* glsl */`
    float x = abs(vRest.x), y = vRest.y, face = smoothstep(20., 45., vRest.z), ear = step(190., y);
    vec3 c = uSkin; gGloss = .5; gSoft = 1.;
    // Skin is never one colour: blotches, pores that fade with distance, a forehead
    // yellower than the middle of the face, red where the blood is near.
    float blot = noise(vRest.xy * .11 + 7.) * .55 + noise(vRest.xy * .31) * .3 + noise(vRest.xy * .9) * .15, near = 1. - smoothstep(.12, .5, fwidth(vRest.y));
    vec2 flat_ = vec2(vRest.x - sign(vRest.x) * vRest.z * .8, y); // as if unrolled, so nothing stretches on the sides
    float pore = noise(flat_ * mat2(1.5, 1.1, -1.1, 1.5)) * .45 + noise(flat_ * mat2(2.6, -3.4, 3.4, 2.6)) * .55;
    c *= mix(vec3(1.08, 1.07, 1.04), vec3(.93, .82, .78), blot) * (1. + .22 * near * (pore - .5));
    c *= mix(vec3(1.), vec3(1.01, 1.01, .95), smoothstep(36., 60., y));
    vec3 warm = uSkin * vec3(1.02, .72, .66);
    c = mix(c, warm, face * uBeard.w * (.9 * exp(-pow(length(vec2(x - 42., y + 2.) / vec2(17., 13.)), 2.)) + .95 * exp(-pow(length(vec2(x, y + 9.) / vec2(uNose.x, 8.)), 2.)) + .3 * exp(-pow(length(vec2(x, y + 64.) / vec2(14., 9.)), 2.))));
    if (ear > 0.) c = mix(c, warm, .5);
    // The middle of the face is the oiliest part.
    gGloss += face * (.06 - .14 * exp(-pow(x / 14., 2.)) * smoothstep(-16., 2., y) - .07 * smoothstep(40., 56., y) * smoothstep(46., 20., x)) - .12 * near * (pore - .5);
    gBump = pore * .07 * near * (1. - ear);
    // Beard and moustache as a cool shadow with single short hairs in it.
    float jaw = smoothstep(-22., -46., y + max(0., x - 34.) * -.45) * smoothstep(-96., -78., y) * smoothstep(-15., 25., vRest.z);
    float tash = exp(-pow((y + 25. + x * x * .012) / 4., 2.)) * smoothstep(uLip.x + 4., uLip.x - 5., x) * mix(.25, 1., smoothstep(1., 11., x));
    float stubble = mix(.5, .3 + .75 * smoothstep(.5, .85, noise(vec2((vRest.x + vRest.z * .6) * 4.5, y * 2.4 + vRest.z))), near);
    float hairy = max(jaw * uBeard.x, tash * uBeard.y * face) * (.55 + .6 * stubble);
    float v = y + 36., u = x / uLip.x, m = 0.;
    // Lips melt into the skin; the upper one has its bow and a pale edge.
    if (face > 0. && u < 1.1 && abs(v) < 16.) {
      float k = max(0., 1. - u * u), up = uLip.y * (pow(k, .75) * .9 + k * (.13 * exp(-pow((x - 4.5) / 4., 2.)) - .1 * exp(-x * x / 6.8))), lo = uLip.z * pow(k, .62);
      float d = v > 0. ? up - v : lo + v;
      m = smoothstep(-.9, 1.3, d + .5 * (noise(vRest.xy * 1.3) - .5)) * smoothstep(1.03, .84, u);
      hairy *= 1. - m;
      float line = noise(vec2(vRest.x * 1.5, v * .22)) * .6 + noise(vec2(vRest.x * 3.4, v * .3)) * .4;
      vec3 lip = uLipColor * mix(1.06, .84, smoothstep(-1.5, 1., v)) * mix(1., .86, smoothstep(.35, 1., u)) * (.90 + .2 * line);
      c = mix(c, lip, m * .94);
      c *= 1. + .07 * exp(-pow((d + 1.3) / .9, 2.)) * step(0., v) * smoothstep(1., .6, u);
      c = mix(c, uLipColor * vec3(.36, .22, .21), exp(-pow(v / .8, 2.)) * smoothstep(.95, .5, u) * .75);
      gGloss = mix(gGloss, .40 - .08 * line, m); gBump = mix(gBump, line * .22 * near, m);
    }
    c = mix(c, uHair * .7 + uSkin * .12, clamp(hairy, 0., .9));
    // Scalp under and around the hair: single hairs start before the hair is dense.
    float grain = (noise(vec2(vRest.x * .9 + vRest.z * .9, y * .35)) - .5) * 5.;
    float fade = mix(min(uBeard.z, 9.), uBeard.z, smoothstep(36., 56., x)), cut = smoothstep(-2.5, fade, vFx.z + grain * min(1., fade * .2));
    cut = max(cut, .7 * smoothstep(.45, .7, noise(vec2((vRest.x + vRest.z * .7) * 2.4, y * .16)) + (vFx.z - 1.) * .05) * smoothstep(-11., -1., vFx.z) * step(fade, 20.)); // a long fade needs none
    c = mix(c, vec3(dot(c, vec3(.3, .55, .15))) * vec3(.9, .8, .74), cut * .7);
    c = mix(c, uHair * (.16 + .3 * noise(vec2((vRest.x + vRest.z) * 1.6, y * .35))), cut * mix(uBuzz, .995, smoothstep(12., 32., vFx.z))); // clipped hair gets longer on the way up
    gGloss = mix(gGloss, .9, cut); gSoft *= 1. - cut; gBump *= 1. - cut;
    if (face > 0. && ear == 0.) {
      // Nostrils and the crease of the wing.
      float nos = length(vec2((x - uNose.x * .47 - (y + 15.) * .3) / (uNose.x * .27), (y + 15.4 - x * .1) / 2.));
      c = mix(c, uSkin * vec3(.16, .07, .06), smoothstep(1.35, .5, nos) * .3);
      // The lash line, the wet edge of the lids, the fold and the thin skin around the eye.
      vec2 e = lids(x); float eu = (x - uEye.x) / uEye.y, above = y - e.x, below = e.y - y, span = smoothstep(1.1, .98, eu) * smoothstep(-.98, -.5, eu);
      c = mix(c, warm * .74, .34 * exp(-pow(length(vec2((x - uEye.x) / 19., (y - 21.) / 9.)), 4.)));
      c *= 1. - vec3(.10, .15, .13) * exp(-pow(length(vec2((x - uEye.x + 6.) / 12., (y - 13.) / 4.)), 2.));
      c = mix(c, vec3(.045, .028, .024), (1. - smoothstep(.45, 1., above / (.4 + uLid.z * .75 * smoothstep(-1., .3, eu)))) * step(-.3, above) * span * .92);
      c = mix(c, vec3(.10, .055, .045), .5 * smoothstep(.9, .1, below) * step(-.3, below) * smoothstep(1.1, .9, eu) * smoothstep(-.7, .4, eu));
      c = mix(c, vec3(.05, .03, .025), smoothstep(1.2, .2, abs(y - e.x - (eu - 1.) * .6)) * smoothstep(.9, 1., eu) * smoothstep(1. + uLid.z * .08, 1., eu));
      if (vKind > .02 && vKind < 1.5 && y > 0.) { c = mix(uSkin * vec3(.60, .33, .28), vec3(.05, .03, .025), step(22. + uEye.z * eu, y) * smoothstep(-.75, -.2, eu) * smoothstep(.9, .3, vKind) * .8); gGloss = .5; gBump = 0.; }
      float foldY = e.x + mix(.9, uEye.w, smoothstep(-1.1, -.25, eu)) * mix(1., 1.15, smoothstep(.2, 1., eu));
      c *= 1. - vec3(.30, .37, .38) * step(0., above) * smoothstep(.3, -.3, y - foldY) * span; // the lid itself is thin and lies in the brow's shade
      c *= 1. - vec3(.28, .33, .33) * exp(-pow((y - foldY) / .55, 2.)) * smoothstep(1.28, .9, eu) * smoothstep(-1.1, -.7, eu);
      // Brows: fine hairs that lean outwards, dense in the middle and thin at the tail.
      float bt = (x - uBrowAt.x) / (uBrowAt.y - uBrowAt.x);
      if (bt > -.1 && bt < 1.1) {
        float mid = uBrowAt.z + uBrowBend.x * (bt - .5) + uBrowBend.y * (1. - pow((bt - .62) / .62, 2.));
        float tall = 1.7 * uBrowAt.w * (1. - .68 * smoothstep(.45, 1.05, bt)), bv = (y - mid) / tall;
        float lean = mix(1.1, .25, smoothstep(.0, .5, bt)), hairs = noise(vec2((x - (y - mid) * (1.6 - lean)) * 1.5, (y - mid) * lean * .5 + x * .12)) * .6 + noise(vec2((x - (y - mid) * (1.8 - lean)) * 3.1, (y - mid) * lean * .6 + x * .2)) * .4;
        hairs = mix(.5, hairs, 1. - smoothstep(.35, 1., fwidth(y)));
        float body = smoothstep(1.15, .2, abs(bv) + .35 * (hairs - .5)) * smoothstep(-.1, .5, bt + .08 * (hairs - .5) - .04 * bv) * smoothstep(1.06, .76, bt);
        c = mix(c, uBrow * (.55 + .35 * hairs), body * (.74 + .26 * smoothstep(.3, .6, hairs))); gGloss = mix(gGloss, .8, body); gBump = mix(gBump, hairs * .3 * near, body);
      }
      // Creases that show with effort: frown lines and the cheeks.
      c *= 1. - .3 * uGrit * exp(-pow((x - 5.5) / 1.1, 2.) - pow((y - 38.) / 6., 2.));
      float along = uNose.x + 3. + (-12. - y) * .5;
      c *= 1. - (.06 * uNose.y + .16 * uGrit) * exp(-pow((x - along) / 1.8, 2.)) * smoothstep(-44., -34., y) * smoothstep(-8., -15., y);
      c *= 1. - .13 * uNose.z * exp(-pow((x - uLip.x - 13. - v * .12) / 1.7, 2.)) * smoothstep(-62., -48., y) * smoothstep(-14., -28., y);
    }
    if (uMole.z > 0.) c = mix(c, vec3(.03, .016, .012), smoothstep(uMole.z + .3, uMole.z - .3, length(vRest.xy - uMole.xy)) * face);
    float ao = clamp(vFx.w, 0., 1.);
    c *= mix(vec3(.50, .27, .22), vec3(1.), ao);
    if (vKind > .02 && vKind < 1.98 && y < 0.) { c = uLipColor * vec3(.35, .2, .2); gGloss = .8; gBump = 0.; }
    if (vKind > 1.98 && vKind < 3.5) { // teeth, seen between parted lips
      float t = vKind - 2., gap = smoothstep(.92, .99, abs(sin(vRest.x * .46 + 1.57))) * .3;
      c = mix(vec3(.84, .80, .71) * (1. - gap) * (1. - .8 * smoothstep(.4, .9, u)), vec3(.25, .10, .09), .7 * exp(-pow((t - .7) / .04, 2.))) * mix(.6, 1., smoothstep(0., .3, t)) * smoothstep(0., 3., uGape + uGrit * 5.8); gGloss = .4; // unseen behind shut lips
 gSoft = 0.; gBump = 0.;
    }
    if (vKind > 3.9) { c = vec3(.02, .013, .011); gGloss = .8; gSoft = 0.; gBump = 0.; }
    // The skin of the body goes on below, plain.
    c = mix(c, uSkin, vMeet); gSoft *= 1. - vMeet; gBump *= 1. - vMeet;
    if (!gl_FrontFacing) { c = vec3(.03, .010, .010); gSoft = 0.; gGloss = .9; } // the inside of the mouth
    diffuseColor.rgb = c;
  `, [["#include <lights_physical_pars_fragment>", SOFT], ["#include <roughnessmap_fragment>", "float roughnessFactor = gGloss;"], ["#include <aomap_fragment>", "reflectedLight.directSpecular *= smoothstep(.45, .95, vFx.w); // nothing glints in a corner"], ["#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.sheenColor *= gSoft;"],
    // Pores, the lines of the lips and the hairs of the brows stand out a little, in millimetres.
    ["#include <normal_fragment_maps>", /* glsl */`
      { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 g = sign(det) * (dFdx(gBump) * r1 + dFdy(gBump) * r2) * .001;
        normal = normalize(abs(det) * normal - g); }`],
    ["#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * (vec3(.05, .015, .008) * gSoft + vec3(.055, .018, .010) * vMeet + .4 * step(1.98, vKind) * step(vKind, 3.5)); // teeth would drown in the shadow of the lips\n#include <opaque_fragment>"]], MOVE + "vAlong = mat3(modelViewMatrix) * mat3(hung()) * vec3(position.x, (position.y - 1.72) * .6, position.z + .02); vMeet = hang.z;" + BENT, HANG)
}

export function eyeMaterial(f: Face, l: Live, at: [number, number]): THREE.Material {
  return wire(new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 0.1, specularIntensity: 0.5, clearcoatRoughness: 0.08, envMapIntensity: 0.22 }), f, l, "eye", { uIrisAt: { value: at }, uIris: col(f.iris), uIrisR: { value: f.irisR * 1.08 } }, "uniform vec2 uIrisAt; uniform vec3 uIris; uniform float uIrisR; float gCatch;\n", /* glsl */`
    float s = sign(vRest.x), x = abs(vRest.x), y = vRest.y; vec2 e = lids(x);
    vec2 d = vec2(vRest.x - s * uIrisAt.x, y - uIrisAt.y) - uGaze;
    float r = length(d) / uIrisR, a = atan(d.y, d.x), eu = (x - uEye.x) / uEye.y;
    vec3 c = mix(vec3(.36, .335, .315), vec3(.20, .125, .11), smoothstep(.3, 1.05, abs(eu)));
    c = mix(c, vec3(.40, .20, .17), smoothstep(-.86, -1., eu));
    float ray = noise(vec2(a * 9., r * 2.)) * .5 + noise(vec2(a * 23., r * 3.)) * .5;
    vec3 iris = uIris * .68 * (.55 + .9 * ray) * (1. + .9 * smoothstep(.3, -1., d.y / uIrisR));
    iris *= 1. - .8 * smoothstep(.62, 1., r);
    float w = max(fwidth(r), .02);
    c = mix(c, iris, smoothstep(1. + w, 1. - w, r));
    c = mix(c, vec3(.008), smoothstep(.45 + w, .45 - w, r));
    // The upper lid shades the ball; two small lights keep it alive.
    c *= mix(.12, 1., smoothstep(-.1, 5., e.x - y));
    c = mix(vec3(.36, .19, .15), c, smoothstep(.1, .9, y - e.y)); // the wet rim
    vec2 q = vec2(vRest.x - s * uIrisAt.x, y - uIrisAt.y) - uGaze * .75;
    gCatch = smoothstep(.75, .4, length(q - vec2(1.5, 1.7)));
    gCatch *= step(y, e.x);
    diffuseColor.rgb = c;
  `, [["#include <opaque_fragment>", "outgoingLight += vec3(.75) * gCatch;\n#include <opaque_fragment>"]])
}

// fx for hair: share of the sway, the brow, a number that changes across the
// strands, and how open the point is to the light. `rest` is the strand direction.
export function hairMaterial(f: Face, hair: string, tips: string, shine: number, l: Live): THREE.Material {
  return wire(new THREE.MeshPhysicalMaterial({ roughness: 0.62, specularIntensity: 0.35, side: THREE.DoubleSide, alphaToCoverage: true }), f, l, "hair", { uHair: col(hair), uTips: col(tips), uShine: { value: shine }, uRoot: { value: 0.3 + 0.5 * Math.min(1, new THREE.Color(hair).r * 6) } }, "uniform vec3 uHair, uTips; uniform float uShine, uRoot; float gStrand;\n", /* glsl */`
    // The cap's edge frays into hairs, smoothly for the samples of a pixel.
    float fray = min(vKind, 20.), dense = .12 + .88 * smoothstep(-.5, 12., fray * mix(.35, 1.7, noise(vec2(vFx.z * .9, 11.)) * .5 + noise(vec2(vFx.z * 2.3, 5.)) * .5)) + .1 * step(12., fray) - noise(vec2(vFx.z * 4.5, 1.)) * .6 - noise(vec2(vFx.z * 12., 7.)) * .4, soft = max(fwidth(vFx.z) * .8, .02);
    diffuseColor.a = smoothstep(-min(soft, .2), min(soft, .2), dense); if (diffuseColor.a < .05) discard;
    gStrand = noise(vec2(vFx.z, .5)) * .3 + noise(vec2(vFx.z * 2.7, 3.)) * .3 + mix(.5, noise(vec2(vFx.z * 8., 5.)), 1. - smoothstep(.1, .3, fwidth(vFx.z * 2.))) * .4;
    diffuseColor.rgb = mix(uHair, uTips, smoothstep(.55, 1., vFx.w)) * mix(uRoot, 1.05, vFx.w) * (.66 + .68 * gStrand);
  `, [["#include <normal_fragment_maps>", /* glsl */`
      normal *= faceDirection; // Clumps are lit by the side they grow on, seen from either side.
      vec3 over = cross(normal, normalize(vAlong));
      normal = normalize(normal + over * (gStrand - .5) * 1.1);`],
    ["#include <opaque_fragment>", /* glsl */`
      // A band of light across the strands, from a lamp above and in front.
      { vec3 T = normalize(vAlong), H = normalize(normalize(vViewPosition) + normalize((viewMatrix * vec4(.35, 1., .45, 0.)).xyz));
        float th = dot(T, H) + (gStrand - .5) * .22, sp = pow(max(0., 1. - th * th), 34.) * smoothstep(-.1, .5, dot(normal, H));
        outgoingLight += (uHair * 1.8 + .045) * sp * uShine * vFx.w; }
      #include <opaque_fragment>`]], /* glsl */`
    vRest = vec3(sign(position.x), 0., 0.); vFx = fx; vKind = lid.w; vAlong = normalMatrix * rest;
    vec3 transformed = position;
    if (fx.y > 0.) { transformed.y -= fx.y * uGrit * .0034; transformed.x -= sign(position.x) * fx.y * uGrit * .0012; }
    else transformed += uSway * fx.x * fx.x;
  `)
}
// Headbands, ties and earrings, coloured by corner; loose ends swing with the hair.
export function clothMaterial(f: Face, l: Live): THREE.Material {
  return wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), f, l, "cloth", {}, "", "#include <color_fragment>", [], /* glsl */`
    vRest = vec3(0.); vFx = fx; vKind = 0.; vAlong = vec3(0.);
    vec3 transformed = position + uSway * fx.x * fx.x;
  `)
}
