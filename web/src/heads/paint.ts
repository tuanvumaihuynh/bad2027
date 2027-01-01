// Skin, eyes and hair materials. Edges that must stay sharp (lids, lips, irises,
// the hairline) are drawn from each point's place on the resting face, so
// blinking, gaze and a clenched mouth cost only a few uniforms.
import * as THREE from "three"
import type { Face } from "./data"

export interface Live { lid: { value: number }, gaze: { value: THREE.Vector2 }, grit: { value: number }, sway: { value: THREE.Vector3 } }
export const live = (): Live => ({ lid: { value: 0 }, gaze: { value: new THREE.Vector2() }, grit: { value: 0 }, sway: { value: new THREE.Vector3() } })

const COMMON = /* glsl */`
  varying vec3 vRest, vAlong; varying vec4 vFx;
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
// The mouth opens around its line, the brows drop, and loose hair trails.
const MOVE = /* glsl */`
  vRest = rest; vFx = fx;
  float gape = uGape + uGrit * 3.6;
  vec3 transformed = position;
  transformed.y += fx.x * gape * .001;
  transformed.y -= fx.y * uGrit * .0034;
  transformed.x -= sign(rest.x) * fx.y * uGrit * .0012;
  transformed.z -= smoothstep(1.4, .0, abs(rest.y + 36.)) * step(.01, abs(fx.x)) * min(gape, 2.) * .0006;
`

export function wire(mat: THREE.MeshStandardMaterial, f: Face, l: Live, name: string, own: Record<string, THREE.IUniform>, head: string, color: string, extra: [string, string][] = [], move = MOVE) {
  const uniforms: Record<string, THREE.IUniform> = {
    uEye: { value: new THREE.Vector4(f.eyeX, f.eyeW, f.slant, f.crease) }, uLid: { value: new THREE.Vector3(f.lidUp, f.lidLo, f.lash) },
    uLip: { value: new THREE.Vector4(f.mouthW, f.upH, f.loH, f.smile) }, uGape: { value: f.gape }, uShut: l.lid, uGrit: l.grit, uGaze: l.gaze, uSway: l.sway, ...own,
  }
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 rest; attribute vec4 fx; uniform vec3 uSway;\n" + COMMON.replace(/float edge.*\n/, "")).replace("#include <begin_vertex>", move)
    let s = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec2 uGaze;\n" + COMMON + head).replace("#include <color_fragment>", color)
    for (const [a, b] of extra) s = s.replace(a, b)
    sh.fragmentShader = s
  }
  mat.customProgramCacheKey = () => "head-" + name
  return mat
}
export const col = (h: string) => ({ value: new THREE.Color(h) })

export function skinMaterial(f: Face, hair: string, fade: number, buzz: number, l: Live): THREE.Material {
  // Both sides are drawn: from the side one looks past the eyeball at the skin's inside.
  return wire(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide, roughness: 0.5, sheen: 0.15, sheenRoughness: 0.5, sheenColor: new THREE.Color(f.skin).multiplyScalar(0.6) }), f, l, "skin", {
    uSkin: col(f.skin), uLipColor: col(f.lip), uHair: col(hair), uBuzz: { value: buzz }, uBeard: { value: new THREE.Vector4(f.beard, f.moustache, fade, f.blush) },
    uMole: { value: new THREE.Vector3(...f.mole) }, uNose: { value: new THREE.Vector3(f.noseW, f.fold, f.dimple) },
    uBrow: col(f.browColor ?? hair), uBrowAt: { value: new THREE.Vector4(f.browIn - 1, f.browOut + 2, f.browY - 1.5, f.browTall) }, uBrowBend: { value: new THREE.Vector2(f.browSlant, f.browArch) },
  }, "uniform vec3 uSkin, uLipColor, uHair, uMole, uBrow; uniform vec4 uBrowAt; uniform vec2 uBrowBend; uniform vec4 uBeard; uniform vec3 uNose; uniform float uBuzz; float gGloss;\n", /* glsl */`
    float x = abs(vRest.x), y = vRest.y, face = smoothstep(20., 45., vRest.z);
    vec3 c = uSkin; gGloss = .52;
    // Skin is never one colour: blotches, pores that fade with distance, and
    // a forehead yellower than the middle of the face.
    float blot = noise(vRest.xy * .11 + 7.) * .6 + noise(vRest.xy * .27) * .4, near = 1. - smoothstep(.12, .5, fwidth(vRest.y));
    float pore = noise(vRest.xy * 2.3) * .5 + noise(vRest.xy * 4.9) * .5;
    c *= mix(vec3(1.03, 1.02, 1.), vec3(.99, .93, .91), blot) * (1. + .16 * near * (pore - .5));
    c *= mix(vec3(1.), vec3(1.01, 1.01, .95), smoothstep(36., 60., y));
    vec3 warm = uSkin * vec3(1.03, .74, .68);
    c = mix(c, warm, face * uBeard.w * (exp(-pow(length(vec2(x - 44., y + 3.) / vec2(17., 14.)), 2.)) + .8 * exp(-pow(length(vec2(x, y + 9.) / vec2(12., 9.)), 2.))));
    if (y > 190.) c = mix(c, warm, .3);
    gGloss += face * (.05 - .13 * exp(-pow(x / 13., 2.)) * smoothstep(-14., 0., y)) - .1 * near * (pore - .5);
    // Beard and moustache as a cool shadow with a little grain.
    float jaw = smoothstep(-22., -46., y + max(0., x - 34.) * -.45) * smoothstep(-96., -78., y) * smoothstep(-15., 25., vRest.z);
    float tash = exp(-pow((y + 26.5 + x * .16) / 4.6, 2.)) * smoothstep(23., 15., x) * (1. - .5 * exp(-x * x / 5.));
    float hairy = max(jaw * uBeard.x, tash * uBeard.y * face) * (.7 + .6 * noise(vRest.xy * 2.6));
    float v = y + 36., u = x / uLip.x;
    // Lips, with the bow of the upper one.
    if (face > 0. && u < 1.) {
      float k = 1. - u * u, up = uLip.y * (pow(k, .75) * .9 + .13 * exp(-pow((x - 4.5) / 4., 2.)) - .08 * exp(-x * x / 5.)), lo = uLip.z * pow(k, .62);
      float d = v > 0. ? up - v : lo + v, m = smoothstep(-.8, 1.1, d) * smoothstep(1., .86, u);
      hairy *= 1. - m;
      c = mix(c, uLipColor * mix(1.04, .8, smoothstep(-1.5, 1., v)) * mix(1., .88, smoothstep(.3, 1., u)) * (.94 + .1 * noise(vec2(vRest.x * 1.6, y * .4))), m);
      gGloss = mix(gGloss, .36, m);
    }
    c = mix(c, uHair * .7 + uSkin * .12, clamp(hairy, 0., .9));
    // Scalp under and around the hair: a cropped fade with a grainy edge.
    float grain = (noise(vec2(vRest.x * .9 + vRest.z * .9, y * .35)) - .5) * 5.;
    float cut = smoothstep(-1.5, uBeard.z, vFx.z + grain * min(1., uBeard.z * .2));
    // Single hairs reach down over the edge.
    cut = max(cut, .6 * smoothstep(.5, .72, noise(vec2((vRest.x + vRest.z * .7) * 2.4, y * .16)) + (vFx.z - 1.) * .07) * smoothstep(-6., -1., vFx.z));
    c = mix(c, vec3(dot(c, vec3(.3, .55, .15))) * vec3(.9, .8, .74), cut * .7);
    c = mix(c, uHair * .8, cut * uBuzz); gGloss = mix(gGloss, .9, cut);
    if (face > 0. && y < 190.) {
      // Nostrils, the crease of the wing, the mouth and its corner.
      float nos = length(vec2((x - uNose.x * .47 - (y + 16.) * .3) / (uNose.x * .27), (y + 15.6 - x * .12) / 1.9));
      c = mix(c, uSkin * vec3(.16, .07, .06), smoothstep(1.5, .45, nos) * .8);
      float alar = length(vec2(x - uNose.x + 4.5, y + 10.) / vec2(6.6, 7.6));
      c *= 1. - .26 * exp(-pow((alar - 1.) / .16, 2.)) * smoothstep(uNose.x - 5., uNose.x + 1., x + .5 * (y + 10.)) * smoothstep(-19., -14., y);
      float open = uGape + uGrit * 3.6, inside = smoothstep(1.02, .9, u + abs(v) * .04) * smoothstep(mix(.75, 1.15, min(1., open)), mix(.1, .95, min(1., open)), abs(v)) * mix(.8, 1., min(1., open));
      vec3 deep = mix(uLipColor * vec3(.22, .13, .13), vec3(.10, .025, .025), min(1., open));
      float bite = mix(-.35, -2., smoothstep(.1, .5, uGrit)), gap = smoothstep(.93, .99, abs(sin(vRest.x * .46 + 1.57))) * .28;
      vec3 teeth = vec3(.88, .85, .78) * (1. - gap) * (1. - .75 * smoothstep(.45, .95, u)) * mix(1., .72, smoothstep(.1, -.1, v) * step(-1.5, bite));
      vec3 hole = mix(deep, teeth, smoothstep(.35, .9, open) * smoothstep(bite - .1, bite + .1, v) * smoothstep(.95, .6, v));
      c = mix(c, hole, inside); gGloss = mix(gGloss, .3, inside);
      c *= 1. - .35 * exp(-pow((x - uLip.x) / 2., 2.) - pow((v - 0.) / 1.6, 2.));
      // Lids: cut the opening, darken the lash line, warm the rim and the fold.
      vec2 e = lids(x); float eu = (x - uEye.x) / uEye.y, in_ = step(abs(eu), 1.);
      if (gl_FrontFacing && in_ > 0. && y < e.x && y > e.y) discard;
      float lash = (uLid.z + .35) * (1. + .5 * smoothstep(-.4, .9, eu)) * smoothstep(1.16, .92, abs(eu));
      float above = y - e.x;
      c = mix(c, vec3(.04, .024, .02), smoothstep(lash + .7, lash - .2, above) * step(-.6, above) * step(abs(eu), 1.14));
      c = mix(c, uSkin * vec3(.82, .56, .50), .6 * smoothstep(1.5, .2, e.y - y) * step(-.2, e.y - y) * step(abs(eu), 1.));
      float foldY = lids(x).x * (1. - uShut) + uShut * 22. + uEye.w * mix(1., 1.6, uShut);
      c *= 1. - .34 * exp(-pow((y - foldY) / .75, 2.)) * smoothstep(1.2, .8, abs(eu));
      c *= 1. - vec3(.10, .15, .13) * exp(-pow(length(vec2((x - uEye.x + 5.) / 13., (y - 13.) / 4.5)), 2.));
      c = mix(c, warm * .78, .5 * exp(-pow(length(vec2((x - uEye.x) / 19., (y - 21.) / 9.)), 4.)));
      // Brows: fine hairs that lean outwards, dense in the middle and thin at the tail.
      float bt = (x - uBrowAt.x) / (uBrowAt.y - uBrowAt.x);
      if (bt > -.1 && bt < 1.1) {
        float mid = uBrowAt.z + uBrowBend.x * (bt - .5) + uBrowBend.y * (1. - pow((bt - .62) / .62, 2.));
        float tall = 1.7 * uBrowAt.w * (1. - .68 * smoothstep(.45, 1.05, bt)), bv = (y - mid) / tall;
        float lean = mix(1.1, .25, smoothstep(.0, .5, bt)), hairs = noise(vec2((x - (y - mid) * (1.6 - lean)) * 1.15, (y - mid) * lean * .5 + x * .12));
        float body = smoothstep(1.12, .45, abs(bv) + .38 * (hairs - .5)) * smoothstep(-.06, .16, bt + .08 * (hairs - .5) - .05 * bv) * smoothstep(1.04, .84, bt);
        c = mix(c, uBrow * (.55 + .5 * hairs), body * (.74 + .26 * hairs)); gGloss = mix(gGloss, .8, body);
      }
      // Creases that show with effort: frown lines and the cheeks.
      c *= 1. - .3 * uGrit * exp(-pow((x - 5.5) / 1.1, 2.) - pow((y - 38.) / 6., 2.));
      float along = uNose.x + 4. + (-16. - y) * .5;
      c *= 1. - (.07 * uNose.y + .16 * uGrit) * exp(-pow((x - along) / 1.5, 2.)) * smoothstep(-44., -34., y) * smoothstep(-8., -15., y);
      c *= 1. - .13 * uNose.z * exp(-pow((x - uLip.x - 13. - v * .12) / 1.7, 2.)) * smoothstep(-62., -48., y) * smoothstep(-14., -28., y);
    }
    if (uMole.z > 0.) c = mix(c, vec3(.09, .05, .04), smoothstep(uMole.z + .3, uMole.z - .3, length(vRest.xy - uMole.xy)) * face);
    float ao = clamp(vFx.w, 0., 1.);
    c *= mix(vec3(.62, .42, .38), vec3(1.), ao);
    if (!gl_FrontFacing) c = uSkin * vec3(.30, .14, .11);
    diffuseColor.rgb = c;
  `, [["#include <roughnessmap_fragment>", "float roughnessFactor = gGloss;"], ["#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.sheenColor *= 1. - cut;"],
    // Light bleeds a little past the shadow edge, as it does in skin.
    ["#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * vec3(.055, .018, .010) * (1. - cut);\n#include <opaque_fragment>"]])
}

export function eyeMaterial(f: Face, l: Live): THREE.Material {
  return wire(new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 0.4, clearcoatRoughness: 0.08, envMapIntensity: 0.35 }), f, l, "eye", { uIris: col(f.iris), uIrisR: { value: f.irisR * 1.08 } }, "uniform vec3 uIris; uniform float uIrisR; float gCatch;\n", /* glsl */`
    float s = sign(vRest.x), x = abs(vRest.x), y = vRest.y; vec2 e = lids(x);
    vec2 d = vec2(vRest.x - s * (uEye.x - .5), y - 22.4) - uGaze;
    float r = length(d) / uIrisR, a = atan(d.y, d.x), eu = (x - uEye.x) / uEye.y;
    vec3 c = mix(vec3(.48, .455, .43), vec3(.36, .24, .21), smoothstep(.5, 1.05, abs(eu)));
    c = mix(c, vec3(.40, .20, .17), smoothstep(-.86, -1., eu));
    float ray = noise(vec2(a * 9., r * 2.)) * .5 + noise(vec2(a * 23., r * 3.)) * .5;
    vec3 iris = uIris * (.55 + .9 * ray) * (1. + .9 * smoothstep(.3, -1., d.y / uIrisR));
    iris *= 1. - .72 * smoothstep(.72, 1., r);
    float w = max(fwidth(r), .02);
    c = mix(c, iris, smoothstep(1. + w, 1. - w, r));
    c = mix(c, vec3(.008), smoothstep(.45 + w, .45 - w, r));
    // The upper lid shades the ball; two small lights keep it alive.
    c *= mix(.2, 1., smoothstep(-.1, 3.4, e.x - y));
    c = mix(vec3(.36, .19, .15), c, smoothstep(.1, .9, y - e.y)); // the wet rim
    vec2 q = vec2(vRest.x - s * (uEye.x - .5), y - 22.4) - uGaze * .75;
    gCatch = smoothstep(1., .6, length(q - vec2(1.6, 1.5))) + .1 * smoothstep(.8, .4, length(q - vec2(-1.8, -2.)));
    gCatch *= step(y, e.x);
    diffuseColor.rgb = c;
  `, [["#include <opaque_fragment>", "outgoingLight += vec3(.75) * gCatch;\n#include <opaque_fragment>"]])
}

// fx for hair: share of the sway, the brow, a number that changes across the
// strands, and how open the point is to the light. `rest` is the strand direction.
export function hairMaterial(f: Face, hair: string, tips: string, shine: number, l: Live): THREE.Material {
  return wire(new THREE.MeshPhysicalMaterial({ roughness: 0.62, specularIntensity: 0.35, side: THREE.DoubleSide }), f, l, "hair", { uHair: col(hair), uTips: col(tips), uShine: { value: shine }, uRoot: { value: 0.3 + 0.5 * Math.min(1, new THREE.Color(hair).r * 6) } }, "uniform vec3 uHair, uTips; uniform float uShine, uRoot; float gStrand;\n", /* glsl */`
    gStrand = noise(vec2(vFx.z, .5)) * .6 + noise(vec2(vFx.z * 2.7, 3.)) * .4;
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
    vRest = vec3(sign(position.x), 0., 0.); vFx = fx; vAlong = normalMatrix * rest;
    vec3 transformed = position;
    if (fx.y > 0.) { transformed.y -= fx.y * uGrit * .0034; transformed.x -= sign(position.x) * fx.y * uGrit * .0012; }
    else transformed += uSway * fx.x * fx.x;
  `)
}
// Headbands, ties and earrings, coloured by corner; loose ends swing with the hair.
export function clothMaterial(f: Face, l: Live): THREE.Material {
  return wire(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), f, l, "cloth", {}, "", "#include <color_fragment>", [], /* glsl */`
    vRest = vec3(0.); vFx = fx; vAlong = vec3(0.);
    vec3 transformed = position + uSway * fx.x * fx.x;
  `)
}
