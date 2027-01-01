// Measures how the page stutters from the moment the cover lifts. Usage: node dev/gaps.mjs
import { chromium } from "playwright-core"
import { build, preview } from "vite"
const root = new URL("..", import.meta.url).pathname
if (!process.argv.includes("built")) await build({ root, logLevel: "error" })
const server = await preview({ root, preview: { port: 0, host: "127.0.0.1" }, logLevel: "error" })
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] })
const page = await (await browser.newContext({ viewport: { width: 1168, height: 730 } })).newPage()
await page.addInitScript(() => {
  try { localStorage.setItem("bad2027.learned", "1") } catch {}
  const log = window.__log = { gaps: [], long: [], over: 0, marks: {} }; let last = performance.now()
  new PerformanceObserver(l => { for (const e of l.getEntries()) log.long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: "longtask", buffered: true })
  const f = t => { if (!log.over && document.querySelector("#boot")?.classList.contains("is-over")) log.over = t; if (t - last > 30) log.gaps.push([Math.round(t), Math.round(t - last)]); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f)
})
await page.goto(server.resolvedUrls.local[0])
await page.waitForFunction(() => window.__log.over, null, { timeout: 120000 })
const mark = n => page.evaluate(n => { window.__log.marks[n] = Math.round(performance.now()) }, n)
const wait = process.argv.includes("quick") ? 300 : 15000
await page.waitForTimeout(wait)
// Through the menus into a match.
for (let i = 0; i < 6 && await page.evaluate(() => document.body.dataset.screen !== "hud"); i++) { await mark("press" + i + " " + await page.evaluate(() => document.body.dataset.screen)); await page.keyboard.press("Enter"); await page.waitForTimeout(700) }
await mark("end of menus " + await page.evaluate(() => document.body.dataset.screen)); await page.waitForTimeout(12000)
const r = await page.evaluate(() => window.__log), rel = a => a.filter(x => x[0] > r.over).map(x => `${((x[0] - r.over) / 1000).toFixed(1)}s:${x[1]}`).join(" ")
console.log("cover lifts at", Math.round(r.over), "ms"); console.log("marks", Object.entries(r.marks).map(([k, v]) => `${k}@${((v - r.over) / 1000).toFixed(1)}s`).join(" | ")); console.log("frames over 30 ms:", rel(r.gaps)); console.log("long tasks:", rel(r.long))
await browser.close(); process.exit(0)
