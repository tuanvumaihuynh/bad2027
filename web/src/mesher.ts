// The worker that meshes bodies while the page stays smooth.
import { shape, type Shape } from "./mesh"

onmessage = (e: MessageEvent<Shape>) => {
  const m = shape(e.data), out = { pos: new Float32Array(m.pos), nor: new Float32Array(m.nor), part: new Float32Array(m.part), index: new Uint32Array(m.index) }
  postMessage(out, { transfer: Object.values(out).map(a => a.buffer) })
}
