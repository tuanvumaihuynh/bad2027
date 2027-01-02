// Goes through every screen of the page in Chrome at the size of a computer and of two phones, there with real
// touch events, and fails when something lies outside the picture or its own box, is too small for a finger, or
// stays held. The pictures land in tmp/screens. Usage: pnpm screens [844x390] [vi]
import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { chromium } from "playwright-core"
import { createServer } from "vite"

const only = process.argv.find(a => /^\d+x\d+$/.test(a)), lang = process.argv.includes("vi") ? "vi-VN" : "en-US", OUT = new URL("../../tmp/screens/", import.meta.url).pathname
const SIZES = [[1168, 730, false], [844, 390, true], [667, 375, true]].filter(([w, h]) => !only || only === `${w}x${h}`), TAP = 44
process.env.VITE_ROOMS = "http://127.0.0.1:9"   // no room is opened anywhere: the page shows that nobody answers
await mkdir(OUT, { recursive: true })
// Each language has a cache of its own, so both can run at once.
const server = await createServer({ root: new URL("..", import.meta.url).pathname, cacheDir: `node_modules/.vite/screens-${lang}`, server: { port: 0, host: "127.0.0.1", hmr: false }, logLevel: "error" }); await server.listen()
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }), args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] })

/** What is wrong with the screen as it stands. Runs in the page. */
function look(tap) {
  const W = innerWidth, H = innerHeight, wrong = [], seen = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }), name = el => `${el.id ? "#" + el.id : el.className || el.tagName} "${el.textContent.trim().slice(0, 24)}"`
  const scrolls = (el, way) => { for (let p = el; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p)[way])) return true }
  // The marks on the court and labels over the players go where those are.
  for (const el of document.querySelectorAll("body *")) {
    if (!seen(el) || el.closest("svg, #boot")) continue
    const r = el.getBoundingClientRect(), text = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()), press = el.matches("button, input, .pad")
    if (!r.width || !r.height || !text && !press) continue
    if (!scrolls(el, "overflowX") && (r.left < -1 || r.right > W + 1) || !scrolls(el, "overflowY") && (r.top < -1 || r.bottom > H + 1)) wrong.push(`outside the picture: ${name(el)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`)
    if (text && el.scrollWidth > el.clientWidth + 1 && el.clientWidth && getComputedStyle(el).overflowX !== "visible") wrong.push(`cut off: ${name(el)}`)
    if (tap && press && (r.width < tap - .5 || r.height < tap - .5)) wrong.push(`too small for a finger: ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`)
  }
  const line = document.querySelector("#home-played")
  if (seen(line)) { const a = line.getBoundingClientRect(); for (const el of document.querySelectorAll(".home-column, .corner button")) { const b = el.getBoundingClientRect(); if (seen(el) && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) wrong.push(`${name(line)} covers ${name(el)}`) } }
  // All there is to know about a player shows without scrolling.
  for (const el of document.querySelectorAll("#player-dossier, #racket-dossier")) if (seen(el) && el.scrollHeight > el.clientHeight + 1) wrong.push(`does not fit its card: ${name(el)}, ${el.scrollHeight} in ${el.clientHeight}`)
  // The buttons of a match cover nothing that can be read, and nothing on the court.
  const pads = [...document.querySelectorAll(".pad")].filter(seen).map(p => { const r = p.getBoundingClientRect(); return { what: p.dataset.pad, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 } })
  const over = (x, y, what) => { for (const p of pads) if (Math.hypot(x - p.x, y - p.y) < p.r) wrong.push(`${p.what} covers ${what}`) }
  for (const a of pads) for (const b of pads) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + 2) wrong.push(`${a.what} touches ${b.what}`)
  if (pads.length) {
    const { camera } = game.stage, v = camera.position.clone()
    for (const [x, y, z] of [[2.59, 0, 6.7], [2.59, 1.7, 6.7], [2.59, 0, 2], [2.59, 0, -6.7], [-2.59, 0, 6.7]]) { v.set(x, y, z).project(camera); over((v.x + 1) * W / 2, (1 - v.y) * H / 2, `the court at ${x} ${y} ${z}`) }
    for (const el of document.querySelectorAll("#screen-hud *")) if (seen(el) && !el.childElementCount && el.textContent.trim()) { const r = el.getBoundingClientRect(); for (const p of pads) if (Math.hypot(p.x - Math.max(r.left, Math.min(r.right, p.x)), p.y - Math.max(r.top, Math.min(r.bottom, p.y))) < p.r) wrong.push(`${p.what} covers ${name(el)}`) }
  }
  return wrong
}

async function tour(w, h, touch) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch, locale: lang }), page = await ctx.newPage(), wrong = [], shown = []
  page.on("pageerror", e => wrong.push(`${w}x${h}: ${e}`))
  // Stands in for the server that counts matches: a long number, one more with each report.
  let played = 1234567, reads = 0, reports = 0
  await page.route("**/matches", r => { if (r.request().method() === "POST") { played++; reports++ } else reads++; return r.fulfill({ json: { matches: played }, headers: { "Access-Control-Allow-Origin": "*" } }) })
  const counted = async n => { const got = (await page.textContent("#home-played")).replace(/\D/g, ""), plain = await page.isVisible("#home-played"); if (!plain || got !== String(n) || reads !== 1) wrong.push(`${w}x${h}: the menu counts ${plain ? got : "nothing"} instead of ${n}, after ${reads} reads`) }
  const url = server.resolvedUrls.local[0], wait = ms => page.waitForTimeout(ms), press = async sel => { await (touch ? page.tap(sel) : page.click(sel)); await wait(250) }, ev = (f, a) => page.evaluate(f, a)
  const see = async name => { await wait(300); await page.screenshot({ path: `${OUT}${w}${lang === "vi-VN" ? "-vi" : ""}-${name}.png` }); shown.push(name); for (const s of new Set(await ev(look, touch ? TAP : 0))) wrong.push(`${w}x${h} ${name}: ${s}`) }
  const back = () => touch ? press("[data-act=back]") : page.keyboard.press("Escape").then(() => wait(250)), pause = () => touch ? press("[data-act=pause]") : page.keyboard.press("Escape").then(() => wait(250))
  // Plays on without drawing, until `over` says so. Every serve of one's own goes up, and nothing comes back.
  const run = over => ev(over => { const done = Function(`return ${over}`), { play, input: { keys, thumbs }, device } = game; for (let i = 0; i < 120000 && !done(); i++) { if (play.sim.m.phase === 0 && !play.sim.m.server && i % 40 === 0) { if (device.touch) { thumbs.press("clear"); thumbs.release("clear") } else { keys.press("KeyK"); keys.release("KeyK") } } game.tick(1 / 60) } if (!done()) throw Error(`never: ${over}`) }, over)
  await page.goto(url); await page.waitForFunction(() => !document.querySelector("#boot"), null, { timeout: 60000 })
  await see("welcome"); await press("[data-welcome-idx='0']"); await wait(600); await see("lesson"); if (touch) await lesson(); await ev(() => { while (game.lesson.on && !document.querySelector(".lesson.is-last")) game.lesson.next() }); await see("lesson-last")
  await pause(); await see("lesson-pause"); await ev(() => game.menu.show("home")); await see("home"); await counted(1234567)
  await press("[data-action=howto]"); await see("howto"); await back()
  await press("[data-action=online]"); await wait(500); await press("#player-confirm"); await press("#racket-confirm"); await wait(700); await see("friend"); await back(); await back(); await back()
  await press("[data-action=match]"); await wait(400); await see("player")
  if (!touch) { await page.setViewportSize({ width: w, height: 600 }); await see("player-low"); await page.setViewportSize({ width: w, height: h }) }   // a small laptop
  await press("#player-confirm"); await see("racket"); await press("#racket-confirm"); await see("setup"); await press("#s-opp-val"); await see("rival"); await press("[data-p='momoto']"); await press("#player-confirm"); assert.deepEqual(await ev(() => [game.menu.screen, game.menu.choice.rival]), ["setup", "momoto"], "the opponent is chosen from the tiles")
  await press("[data-level='0']"); await press("#setup-start"); await wait(700); await see("walkon"); await (touch ? page.touchscreen.tap(w - 33, 31) : page.keyboard.press("Enter")); await wait(700); await see("serve"); assert.equal(await ev(() => game.menu.screen), "hud", "skipping the walk-on pauses nothing")
  if (touch) await fingers(); else await taunt()
  await run("game.play.sim.m.phase === 1 && game.play.sim.m.rally > 0"); await see("rally"); await pause(); await see("pause"); await press("[data-pause-idx='0']")
  // No replay starts by itself, and the one that is asked for begins at the serve.
  await run("game.play.canRepeat"); if (await ev(() => game.play.tape.playing)) wrong.push(`${w}x${h}: a replay started by itself`)
  await press("#repeat"); if (!await ev(() => { const { tape } = game.play; return tape.playing && tape.clip.steps[0] && game.play.sim.m.phase === 0 })) wrong.push(`${w}x${h}: a replay does not begin at the serve`)
  await see("replay"); await press("[data-replay=close]")
  await run("game.menu.screen === 'result'"); await see("result"); if (reports !== 1) wrong.push(`${w}x${h}: one match was reported ${reports} times`); await press("[data-res-action=clips]"); await see("highlights")
  const clip = async (n, paused, what) => { const s = await ev(() => { const { tape } = game.play; return [tape.clips.indexOf(tape.clip), tape.paused] }); if (s[0] !== n || s[1] !== paused) wrong.push(`${w}x${h} highlights after ${what}: number ${s[0] + 1}, ${s[1] ? "stopped" : "running"}`) }
  await clip(0, false, "opening"); await press("[data-replay=following]"); await clip(1, false, "next"); await press("[data-replay=previous]"); await clip(0, false, "previous")
  await (touch ? page.touchscreen.tap(w / 2, h / 3) : page.mouse.click(w / 2, h / 3)); await wait(250); await clip(0, true, "a tap on the picture"); await press("[data-replay=stepOn]"); await clip(0, true, "a step"); await press("#replay-at"); await clip(0, true, "the slider"); await press("[data-replay=play]"); await clip(0, false, "play"); await press("[data-replay=play]"); await see("highlights-stopped"); await press("#replay-close")
  await press("[data-res-action=home]"); await counted(1234568); await press("[data-action=practice]"); await press("#player-confirm"); await press("#racket-confirm"); await wait(600); await see("practice"); await pause(); await see("practice-pause"); await drives()
  if (touch) { await page.setViewportSize({ width: h, height: w }); await see("upright"); assert.equal(await ev(() => game.menu.screen), "pause", "turning the phone stops the game") }
  if (reports !== 1) wrong.push(`${w}x${h}: practice was reported as a match`)
  await ctx.close(); return { wrong, shown }

  // The dance of the one who serves, with the shuttle in hand. A key that runs ends it at once, and a replay shows it again.
  async function taunt() {
    const on = () => ev(() => game.play.athletes.map(a => a.tauntT >= 0))
    if (!(await ev(() => game.play.serving))) await run("game.play.serving")
    await page.keyboard.press("Digit1"); await wait(500); await see("taunt"); if (!(await on())[0]) wrong.push(`${w}x${h}: no taunt`)
    await page.keyboard.down("KeyD"); await wait(80); await page.keyboard.up("KeyD"); if ((await on())[0]) wrong.push(`${w}x${h}: a taunt goes on after another key`)
    await wait(700); await page.keyboard.press("Digit1"); await wait(200); await page.keyboard.press("KeyK"); await wait(150); if (!(await ev(() => game.play.me.stroke))) wrong.push(`${w}x${h}: a taunt holds up the serve`)
  }
  // The drill of drives: chosen on the pause screen, and with its key, then one sent at the body is driven back.
  async function drives() {
    for (let i = 0; i < 3; i++) await press("[data-pause-idx='2']")
    for (let i = 0; i < (touch ? 3 : 1); i++) await press("[data-pause-idx='3']")
    await see("drives-pause"); await press("[data-pause-idx='0']"); if (!touch) for (let i = 0; i < 2; i++) await page.keyboard.press("Digit4")
    const [place, on] = await ev(() => {
      const { play, input: { keys, thumbs }, device } = game, { m } = play; let held = false
      for (let i = 0; i < 3600 && play.drill.score.on < 3; i++) {
        const hold = m.phase === 1 && m.hitter === 1 && m.cue > 0
        if (hold !== held) { held = hold; if (device.touch) thumbs[held ? "press" : "release"]("smash"); else keys[held ? "press" : "release"]("KeyL") }
        game.tick(1 / 60)
      }
      return [play.drill.place, play.drill.score.on]
    })
    if (place !== 4 || on < 3) wrong.push(`${w}x${h} drives: ${on} driven back at place ${place}`)
    await see("drives")
  }
  // Thumbs that come up do not turn the pages of the lesson; its button does, by one.
  async function lesson() {
    const title = () => page.textContent("#lesson-title"), first = await title()
    await page.touchscreen.tap(110, h - 110); for (const pad of ["clear", "smash", "jump"]) { const b = await page.locator(`[data-pad=${pad}]`).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2) }
    if (await title() !== first) wrong.push(`${w}x${h} lesson: a thumb turned the page`)
    await press("#lesson-next"); if (await ev(() => document.querySelectorAll("#lesson-dots .is-done").length) !== 1) wrong.push(`${w}x${h} lesson: the button did not go on by one step`)
  }
  // Whatever happens to the fingers, nothing stays down.
  async function fingers() {
    const cdp = await ctx.newCDPSession(page), at = async sel => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }, send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints })
    const run = { id: 1, x: 110, y: h - 110 }, drop = { id: 2, ...await at("[data-pad=drop]") }, clear = { id: 3, ...await at("[data-pad=clear]") }
    const free = async what => { await wait(150); const s = await ev(() => [game.pads.fingers.size, document.querySelectorAll(".pad.is-down, #stick:not(.is-idle)").length, game.input.thumbs.run, ["drop", "clear", "smash"].filter(s => game.input.thumbs.holds(s)).length]); if (s.some(Boolean)) wrong.push(`${w}x${h} ${what}: something stays held, ${s}`) }
    const hold = async () => { await send("touchStart", [run]); await send("touchMove", [{ ...run, x: 160 }]); await send("touchStart", [{ ...run, x: 160 }, drop]); await send("touchStart", [{ ...run, x: 160 }, drop, clear]); await wait(60); assert.equal(await ev(() => game.pads.fingers.size), 3, "three fingers are down") }
    await hold(); await see("held"); await send("touchCancel", []); await free("fingers taken by the phone")
    await hold(); await ev(() => dispatchEvent(new Event("blur"))); await free("window left"); await send("touchEnd", [run, drop, clear]); await press("[data-pause-idx='0']"); await free("window left, and back")
  }
}

const got = await Promise.all(SIZES.map(s => tour(...s))).finally(async () => { await browser.close(); await server.close() })
const wrong = got.flatMap(g => g.wrong)
assert(!wrong.length, `\n${wrong.join("\n")}`)
console.log(`ok ${got[0].shown.length} screens or more at ${SIZES.map(([w, h]) => `${w}x${h}`).join(", ")}, pictures in tmp/screens`)
