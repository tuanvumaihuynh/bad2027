// Pictures of all players on the select screen, on one canvas over the page.
// In the page: await import("/dev/sheet.js").
import { PLAYER_IDS } from "/src/roster.ts"
const { game } = window, wait = ms => new Promise(r => setTimeout(r, ms))
export async function sheet() {
  game.menu.screen === "player" || (() => { throw new Error("open the player screen first") })()
  const src = game.stage.renderer.domElement, out = document.createElement("canvas"), W = 194, H = 365, COLS = Math.ceil(PLAYER_IDS.length / 2)
  out.width = W * COLS * devicePixelRatio; out.height = H * 2 * devicePixelRatio
  out.style.cssText = "position:fixed;inset:0;z-index:99;width:1168px;height:730px;object-fit:contain;background:#111"
  const g = out.getContext("2d"), press = c => { for (const t of ["keydown", "keyup"]) dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true, cancelable: true })) }
  while (game.menu.choice.player !== "wey") { press("KeyD"); await wait(30) }
  for (let i = 0; i < PLAYER_IDS.length; i++) {
    for (let k = 0; k < 90; k++) game.tick(1 / 60)
    game.stage.render()
    const s = src.width / innerWidth, w = 270, h = w * H / W, x = innerWidth * 0.335 - w / 2
    g.drawImage(src, x * s, 20 * s, w * s, h * s, i % COLS * W * devicePixelRatio, Math.floor(i / COLS) * H * devicePixelRatio, W * devicePixelRatio, H * devicePixelRatio)
    press("KeyD"); await wait(100)
  }
  document.body.append(out)
}
