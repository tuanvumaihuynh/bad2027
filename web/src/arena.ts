// The hall: court, net, stands, crowd and lights. Everything static is merged
// or instanced, so the whole hall costs a few dozen draw calls.
import * as THREE from "three"

const LINE = 0.04, W = 6.1, L = 13.4

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement("canvas"); el.width = w; el.height = h
  draw(el.getContext("2d")!)
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

const crowdTime = { value: 0 }, crowdJoy = { value: 0 }

export interface Arena { group: THREE.Group, chair: THREE.Group, net: THREE.Group, update(dt: number, joy: number): void, shakeNet(x: number, power: number): void }

export function buildArena(scene: THREE.Scene): Arena {
  const group = new THREE.Group()
  scene.add(group)
  scene.background = new THREE.Color(0x070a10)
  scene.fog = new THREE.Fog(0x070a10, 20, 46)

  // Floor and court mat.
  const boards = canvas(1024, 1024, c => {
    c.fillStyle = "#2a2d36"; c.fillRect(0, 0, 1024, 1024)
    for (let y = 0; y < 1024; y += 32) for (let x = -((y / 32) % 3) * 90; x < 1024; x += 270) {
      const v = 38 + Math.random() * 9
      c.fillStyle = `rgb(${v},${v + 3},${v + 12})`; c.fillRect(x + 1, y + 1, 268, 30)
    }
  })
  boards.wrapS = boards.wrapT = THREE.RepeatWrapping; boards.repeat.set(9, 9)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), new THREE.MeshStandardMaterial({ map: boards, roughness: 0.82 }))
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.012; floor.receiveShadow = true
  const grain = canvas(512, 512, c => {
    c.fillStyle = "#808080"; c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 26000; i++) { const v = 110 + Math.random() * 40; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5) }
  })
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(8, 14); grain.colorSpace = THREE.NoColorSpace
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(W + 2.4, L + 3), new THREE.MeshStandardMaterial({ color: 0x0f6b4f, roughness: 0.78, bumpMap: grain, bumpScale: 0.6 }))
  mat.rotation.x = -Math.PI / 2; mat.position.y = 0; mat.receiveShadow = true
  group.add(floor, mat)

  const quads: number[] = []
  const line = (x: number, z: number, w: number, l: number) => { const a = x - w / 2, b = x + w / 2, c = z - l / 2, d = z + l / 2; quads.push(a, 0, d, b, 0, d, b, 0, c, a, 0, d, b, 0, c, a, 0, c) }
  for (const s of [1, -1]) {
    line(s * (W / 2 - LINE / 2), 0, LINE, L); line(s * (2.59 - LINE / 2), 0, LINE, L)
    line(0, s * (L / 2 - LINE / 2), W, LINE); line(0, s * (L / 2 - 0.76 - LINE / 2), W, LINE); line(0, s * (1.98 + LINE / 2), W, LINE)
    line(0, s * (1.98 + (L / 2 - 1.98) / 2), LINE, L / 2 - 1.98)
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(quads, 3)); lg.computeVertexNormals()
  const lines = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: 0xf6f8f5, roughness: 0.7 })); lines.position.y = 0.004; lines.receiveShadow = true
  group.add(lines)

  // Net.
  const netting = new THREE.Group(); group.add(netting)
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c2027, roughness: 0.4, metalness: 0.7 })
  for (const s of [1, -1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.55, 14), steel); post.position.set(s * 3.07, 0.775, 0)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.5), steel); foot.position.set(s * 3.22, 0.035, 0)
    post.castShadow = foot.castShadow = true; netting.add(post, foot)
  }
  const mesh = canvas(64, 64, c => { c.clearRect(0, 0, 64, 64); c.strokeStyle = "rgba(235,238,240,.85)"; c.lineWidth = 7; c.strokeRect(0, 0, 64, 64) })
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping; mesh.repeat.set(6.1 / 0.045, 0.72 / 0.045)
  const sag = { t: { value: 9 }, x: { value: 0 }, p: { value: 0 } }
  const bend = (m: THREE.Material) => {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uT: sag.t, uX: sag.x, uP: sag.p })
      sh.vertexShader = "uniform float uT, uX, uP;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
        vec3 transformed = position; vec4 w = modelMatrix * vec4(position, 1.);
        float e = 1. - pow(abs(w.x) / 3.05, 2.);
        transformed.y -= .026 * e;
        transformed.z += e * uP * exp(-uT * 4.) * sin(uT * 24. - abs(w.x - uX) * 3.) * exp(-abs(w.x - uX)) ;`)
    }
    return m
  }
  const net = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.72, 40, 4), bend(new THREE.MeshStandardMaterial({ map: mesh, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })))
  net.position.y = 1.155
  const tape = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.075, 0.012, 40, 1, 1), bend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })))
  tape.position.y = 1.5125; tape.castShadow = true
  netting.add(net, tape)

  // Boards around the court.
  const ad = canvas(2048, 96, c => {
    const g = c.createLinearGradient(0, 0, 2048, 0); g.addColorStop(0, "#0d2b66"); g.addColorStop(0.5, "#1550b8"); g.addColorStop(1, "#0d2b66")
    c.fillStyle = g; c.fillRect(0, 0, 2048, 96)
    c.font = "800 62px 'Archivo Variable', sans-serif"; c.textBaseline = "middle"; c.fillStyle = "#fff"
    ;["BAD2027", "WORLD TOUR", "BAD2027", "FEATHER CUP"].forEach((t, i) => { c.globalAlpha = i % 2 ? 0.55 : 1; c.textAlign = "center"; c.fillText(t, 256 + i * 512, 50) })
  })
  const boardMat = new THREE.MeshStandardMaterial({ map: ad, emissive: 0xffffff, emissiveMap: ad, emissiveIntensity: 0.55, roughness: 0.5 })
  const board = (x: number, z: number, w: number, ry: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.62, 0.06), boardMat); b.position.set(x, 0.31, z); b.rotation.y = ry; b.castShadow = true; group.add(b) }
  board(0, -10.2, 13, 0); board(-6.6, 1, 22, Math.PI / 2); board(6.6, 1, 22, -Math.PI / 2)

  // Umpire's chair.
  const chair = new THREE.Group()
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; chair.add(b) }
  const cloth = new THREE.MeshStandardMaterial({ color: 0x20304f, roughness: 0.9 }), skin = new THREE.MeshStandardMaterial({ color: 0xc58f68, roughness: 0.7 })
  for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) box(0.05, 1.5, 0.05, x, 0.75, z, steel)
  box(0.7, 0.06, 0.7, 0, 1.5, 0, steel); box(0.06, 0.6, 0.6, 0.32, 1.8, 0, steel)
  box(0.24, 0.55, 0.42, 0.12, 1.82, 0, cloth); box(0.45, 0.16, 0.36, -0.12, 1.6, 0, cloth); box(0.14, 0.5, 0.32, -0.36, 1.3, 0, cloth)
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), skin); hd.position.set(0.08, 2.25, 0); hd.castShadow = true; chair.add(hd)
  chair.position.set(4.15, 0, 0); group.add(chair)

  // Stands and crowd.
  const step = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.95 })
  const seats: { x: number, y: number, z: number, r: number }[] = []
  const tier = (n: number, len: number, place: (i: number) => [number, number, number, number]) => {
    for (let i = 0; i < n; i++) {
      const [x, y, z, r] = place(i)
      const s = new THREE.Mesh(new THREE.BoxGeometry(len, 0.55, 0.95), step); s.position.set(x, y - 0.27, z); s.rotation.y = r; s.receiveShadow = true; group.add(s)
      for (let u = -len / 2 + 0.35; u < len / 2 - 0.3; u += 0.56) if (Math.random() < 0.9) seats.push({ x: x + Math.cos(r) * u, y, z: z - Math.sin(r) * u, r })
    }
  }
  const ROWS = 11
  tier(ROWS, 19, i => [0, 1.1 + i * 0.52, -12.6 - i * 0.92, 0])
  tier(ROWS, 32, i => [-9.2 - i * 0.92, 1.1 + i * 0.52, 3, Math.PI / 2])
  tier(ROWS, 32, i => [9.2 + i * 0.92, 1.1 + i * 0.52, 3, -Math.PI / 2])
  const lift = (m: THREE.Material) => {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: crowdTime, uJoy: crowdJoy })
      sh.vertexShader = "uniform float uTime, uJoy;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
        vec3 transformed = position;
        float id = float(gl_InstanceID), ph = fract(sin(id * 12.9898) * 43758.5453);
        transformed.y += uJoy * (.10 + .20 * ph) * abs(sin(uTime * (7. + 3. * ph) + ph * 40.));
        transformed.x += .02 * sin(uTime * (.6 + ph) + ph * 30.);`)
    }
    return m
  }
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.34, 3, 8), lift(new THREE.MeshLambertMaterial()), seats.length)
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 8), lift(new THREE.MeshLambertMaterial()), seats.length)
  const m4 = new THREE.Matrix4(), col = new THREE.Color()
  const shirts = ["#b5313a", "#2f59a8", "#d9d6cf", "#2c313d", "#d8a13a", "#3a7d5c", "#7a4a8c", "#51606f"], skins = ["#8d5a3b", "#c58f68", "#e0b08a", "#a8734d"]
  seats.forEach((s, i) => {
    const j = (Math.random() - 0.5) * 0.12
    bodies.setMatrixAt(i, m4.makeTranslation(s.x + j, s.y + 0.36, s.z + j)); bodies.setColorAt(i, col.set(shirts[Math.random() * shirts.length | 0]).lerp(new THREE.Color(0x2a3550), 0.5).multiplyScalar(0.22 + Math.random() * 0.2))
    heads.setMatrixAt(i, m4.makeTranslation(s.x + j, s.y + 0.82, s.z + j)); heads.setColorAt(i, col.set(skins[Math.random() * skins.length | 0]).multiplyScalar(0.2))
  })
  group.add(bodies, heads)

  // Lights: one shadow-casting key over the court, soft fill, and a dim hall.
  const key = new THREE.DirectionalLight(0xfff4e4, 3.1)
  key.position.set(-3.5, 13, 5); key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 10, bottom: -10, near: 2, far: 26 })
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 3
  const rim = new THREE.DirectionalLight(0x8fb8ff, 1.2); rim.position.set(5, 7, -10)
  scene.add(key, rim, new THREE.HemisphereLight(0xcfe0ff, 0x27503f, 0.75))
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
  const truss = new THREE.MeshStandardMaterial({ color: 0x0c0f15, roughness: 0.8 })
  for (const z of [-9, -3, 3]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(20, 0.14, 0.4), truss); t.position.set(0, 9.6, z); group.add(t)
    for (let x = -8; x <= 8; x += 2) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.34), lamp); p.position.set(x, 9.5, z); group.add(p) }
  }
  return {
    group,
    chair, net: netting,
    update(dt, joy) { crowdTime.value += dt; crowdJoy.value += (joy - crowdJoy.value) * Math.min(1, dt * 3.5); sag.t.value += dt },
    shakeNet(x, power) { sag.t.value = 0; sag.x.value = x; sag.p.value = power },
  }
}
