// The dev server and a headless Chrome, driven over its debugging socket, so the
// face tools need no packages. Set CHROME when it is installed elsewhere.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { COLS, here } from "./measure.mjs"
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

// Resolves with the first match in what a program prints.
const says = (p, pattern) => new Promise((done, fail) => {
  let text = ""
  const read = d => { text += d; const m = text.replace(/\x1b\[[\d;]*m/g, "").match(pattern); if (m) done(m[1]) }
  p.stdout?.on("data", read); p.stderr?.on("data", read)
  p.on("error", fail); p.on("exit", c => fail(new Error(`${p.spawnfile} stopped (${c}): ${text.slice(-400)}`)))
})

export async function launch() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "faces-")), running = []
  const close = async () => { await Promise.all(running.map(p => p.exitCode ?? new Promise(r => { p.once("exit", r); p.kill() }))); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
  try {
    const vite = spawn(process.execPath, [here("../../web/node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", "5230"], { cwd: here("../../web/"), stdio: ["ignore", "pipe", "pipe"] })
    running.push(vite)
    const base = await says(vite, /(http:\/\/127\.0\.0\.1:\d+)/)
    const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${home}`, "--use-angle=metal", "--ignore-gpu-blocklist", "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] })
    running.push(chrome)
    const ws = new WebSocket(await says(chrome, /DevTools listening on (ws:\S+)/))
    await new Promise((r, f) => { ws.onopen = r; ws.onerror = () => f(new Error("no connection to Chrome")) })
    let n = 0; const waiting = new Map()
    ws.onmessage = e => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result) } }
    const send = (method, params = {}, sessionId) => new Promise((r, f) => { waiting.set(++n, [r, f]); ws.send(JSON.stringify({ id: n, method, params, sessionId })) })
    const open = async (url, scale = 1, width = 1168) => {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }), to = (m, p) => send(m, p, sessionId)
      await to("Page.enable")
      await to("Emulation.setDeviceMetricsOverride", { width, height: 730, deviceScaleFactor: scale, mobile: false })
      // Gaze and blinks are random in play; a fixed seed makes a picture repeatable.
      // Three announces its scenes to developer tools, which hands us the heads.
      await to("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.scenes = []; globalThis.__THREE_DEVTOOLS__ = new EventTarget(); __THREE_DEVTOOLS__.addEventListener('observe', e => { if (e.detail.isScene) scenes.push(e.detail) }); { let s = 7; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647 }" })
      await to("Page.navigate", { url: base + url })
      const run = async code => { const r = await to("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value }
      const until = async (code, ms = 20000) => { for (const end = Date.now() + ms; !(await run(code).catch(() => false));) { if (Date.now() > end) throw new Error(`${url}: timed out waiting for ${code}`); await new Promise(r => setTimeout(r, 100)) } }
      const shot = async file => { fs.writeFileSync(file, Buffer.from((await to("Page.captureScreenshot", { format: "png" })).data, "base64")); return file }
      return { run, until, shot, close: () => send("Target.closeTarget", { targetId }) }
    }
    // Every face at rest, or clenched with effort 1; turned ones stand further back to fit.
    const faces = async (file, effort = 0, turn = 0, bald = false) => {
      const p = await open(`/heads.html?names=0&still=1&effort=${effort}${turn ? `&dist=1.5&turn=${turn}` : ""}`, 2, Math.round(COLS * 1168 / 6)) // wide enough that no head touches the next
      await p.until(`document.title === "ready"`)
      if (bald) await p.run(`(() => { let n = 0; for (const s of scenes) s.traverse(o => { if (/head-(hair|cloth)/.test(o.material?.customProgramCacheKey())) { o.visible = false; n++ } const skin = o.geometry?.userData.lashes; if (skin) o.geometry.setDrawRange(0, skin) }); if (!n) throw new Error("no hair to take off") })()`)
      await p.run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
      await p.shot(file); await p.close(); return file
    }
    return { open, faces, close }
  } catch (e) { await close(); throw e }
}
if (process.argv[1] === here("browser.mjs")) { const b = await launch(); try { await b.faces(process.argv[2] ?? "shot.png") } finally { await b.close() } }
