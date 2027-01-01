// A mesh that can be refined after it is shaped, and whose points know how they follow the lids.
import * as THREE from "three"
import { Build, type V3 } from "../sculpt"

export class Fine extends Build {
  // How far a point goes down and out when the lids close, and up when they narrow, and what it is made of: see base.ts and paint.ts.
  lid: number[] = []
  override put(p: V3, rest: V3, fx: number[], lid = [0, 0, 0, 0]) { this.lid.push(...lid); return super.put(p, rest, fx) }
  move(i: number, p: V3) { this.pos[i * 3] = p[0] / 1000; this.pos[i * 3 + 1] = 1.7 + p[1] / 1000; this.pos[i * 3 + 2] = p[2] / 1000 }
  at(i: number): V3 { return [this.pos[i * 3] * 1000, (this.pos[i * 3 + 1] - 1.7) * 1000, this.pos[i * 3 + 2] * 1000] }
  // Splits edges longer than `most` metres, which may change with the height in millimetres, along the curve that the normals at their
  // ends suggest, so that an outline is round where the mesh is coarse.
  refine(most: (y: number) => number) {
    const P = this.pos, N = this.nor, halves = new Map<number, number>(), out: number[] = []
    const half = (a: number, b: number) => {
      const d = [0, 1, 2].map(c => P[b * 3 + c] - P[a * 3 + c])
      if (Math.hypot(...d) < most((P[a * 3 + 1] + P[b * 3 + 1] - 3.4) * 500)) return -1
      const key = Math.min(a, b) * 65536 + Math.max(a, b), have = halves.get(key)
      if (have !== undefined) return have
      const da = d[0] * N[a * 3] + d[1] * N[a * 3 + 1] + d[2] * N[a * 3 + 2], db = d[0] * N[b * 3] + d[1] * N[b * 3 + 1] + d[2] * N[b * 3 + 2]
      const n = [0, 1, 2].map(c => N[a * 3 + c] + N[b * 3 + c]), l = Math.hypot(...n) || 1
      for (let c = 0; c < 3; c++) { P.push((P[a * 3 + c] + P[b * 3 + c]) / 2 + (db * N[b * 3 + c] - da * N[a * 3 + c]) / 8); N.push(n[c] / l); this.rest.push((this.rest[a * 3 + c] + this.rest[b * 3 + c]) / 2) }
      for (const q of [this.fx, this.lid]) for (let c = 0; c < 4; c++) q.push((q[a * 4 + c] + q[b * 4 + c]) / 2)
      halves.set(key, this.count - 1)
      return this.count - 1
    }
    for (let i = 0; i < this.index.length; i += 3) {
      let [a, b, c] = [this.index[i], this.index[i + 1], this.index[i + 2]], [x, y, z] = [half(a, b), half(b, c), half(c, a)]
      const cuts = +(x >= 0) + +(y >= 0) + +(z >= 0)
      if (!cuts) { out.push(a, b, c); continue }
      if (cuts === 3) { out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue }
      // Turn the triangle so that the first edge is cut, and the last is not.
      while (x < 0 || z >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x]
      if (cuts === 1) out.push(a, x, c, x, b, c); else out.push(x, b, y, a, x, y, a, y, c)
    }
    this.index = out
  }
  override geometry() { return super.geometry().setAttribute("lid", new THREE.Float32BufferAttribute(this.lid, 4)) }
}
