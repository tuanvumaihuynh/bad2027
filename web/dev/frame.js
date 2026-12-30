// Times the running game and throws if it is too slow. On the home page, in a
// window of 1168 x 730: await (await import("/dev/frame.js")).frame()
export async function frame(limit = 8, count = 240) {
  const { game } = window, { stage, cast } = game, r = stage.renderer, gl = r.getContext(), pixel = new Uint8Array(4), cost = []
  await cast.warm()
  // The game lowers its resolution on a slow machine, which would hide the problem.
  const was = r.getPixelRatio(), ratio = Math.min(devicePixelRatio, 2)
  r.setPixelRatio(ratio)
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
  // Reading a pixel back waits for the graphics card, so its share counts too.
  for (let i = 0; i < count; i++) { const t = performance.now(); game.tick(1 / 60); stage.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); cost.push(performance.now() - t) }
  r.setPixelRatio(was)
  cost.sort((a, b) => a - b)
  const out = { width, height, median: +cost[count >> 1].toFixed(2), p95: +cost[Math.floor(count * 0.95)].toFixed(2), limit }
  if (width !== Math.floor(innerWidth * ratio) || height !== Math.floor(innerHeight * ratio) || width < 1168 || height < 730) throw new Error(`drawn too small: ${JSON.stringify(out)}`)
  if (out.median >= limit / 2 || out.p95 >= limit) throw new Error(`frames are too slow: ${JSON.stringify(out)}`)
  return out
}
