// Plays through real key events: runs to the ring, holds a shot, steers, lets go.
// Load it in the page with import("/dev/bot.js"), then bot.on = true.
const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }))
const held = new Set()
const set = (code, on) => { if (on && !held.has(code)) { held.add(code); key("keydown", code) } else if (!on && held.has(code)) { held.delete(code); key("keyup", code) } }
export const bot = { on: false, late: 0, shot: null, aim: 1, log: [], worst: 0 }
const { game } = window, { play, menu } = game
let tick = 0, last = performance.now(), slowest = 0, frames = 0, since = last, hits = 0
let own = true   // false while bot.run drives the clock itself
function loop() { requestAnimationFrame(loop); if (own) step() }
function step() {
  const now = performance.now(); slowest = Math.max(slowest, now - last); last = now; frames++
  bot.fps = () => { const r = { fps: Math.round(frames / (performance.now() - since) * 1000), slowest: Math.round(slowest) }; frames = 0; slowest = 0; since = performance.now(); return r }
  if (!bot.on || menu.screen !== "hud") { for (const k of [...held]) set(k, false); return }
  const m = play.m, me = play.me
  if (m.hits !== hits) { hits = m.hits; bot.shot = null }
  if (m.phase === 0) { const mine = m.server === 0; set("KeyK", mine && m.timer > 0.6 && tick++ % 20 < 10); return }
  if (m.hitter !== 1 && m.tell < 0.5 || m.cue > 8 || m.phase !== 1) { for (const k of [...held]) set(k, false); return }
  if (!bot.shot) { bot.shot = me.cy > 2.1 ? (Math.random() < 0.6 ? "KeyL" : "KeyJ") : Math.random() < 0.5 ? "KeyK" : "KeyJ"; bot.aim = Math.random() < 0.5 ? 1 : -1 }
  const hold = m.cue < 0.45 && m.cue > 0.01 + bot.late
  const locked = m.lock > 0.5 && me.hold > 0, there = Math.hypot(m.spot_x - me.x, m.spot_z - me.z) < 0.65 && m.fit === 1, dx = there ? 0 : m.spot_x - me.x, dz = there ? 0 : m.spot_z - me.z
  if (locked) { set("KeyD", bot.aim > 0 && m.mark_x < 1.7); set("KeyA", bot.aim < 0 && m.mark_x > -1.7); set("KeyW", false); set("KeyS", false) }
  else { set("KeyD", dx > 0.12); set("KeyA", dx < -0.12); set("KeyS", dz > 0.12); set("KeyW", dz < -0.12) }
  set(bot.shot, hold)
}
// Plays `seconds` of the game as fast as it will go, and returns the cost of a frame.
bot.run = (seconds, until = () => false) => {
  own = false; const t0 = performance.now(); let n = 0, worst = 0
  while (n < seconds * 60 && performance.now() - t0 < 12000 && !until()) { const a = performance.now(); step(); game.tick(1 / 60); worst = Math.max(worst, performance.now() - a); n++ }
  own = true; return { played: Math.round(n / 60), ms: +((performance.now() - t0) / n).toFixed(2), worst: Math.round(worst) }
}
loop()
window.bot = bot
