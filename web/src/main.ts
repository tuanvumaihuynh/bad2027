// Puts the game together: the hall, the match, the menus and the display over the court.
import "@fontsource-variable/archivo/wdth.css"
import "./style.css"
import * as THREE from "three"
import { Sound } from "./audio"
import { Cast } from "./cast"
import { Input } from "./input"
import { Lesson } from "./lesson"
import { CODE as ROOM } from "./net/protocol"
import { LATE, nameOf, Online } from "./online"
import { $, $$, alike, CODE, Menu, named, stripes, type Screen } from "./menu"
import { FEEDS, Play, SPEEDS, type Pick, type Tone } from "./play"
import { PLAYER_IDS, PLAYERS, RACKETS, type PlayerId } from "./roster"
import { Replayer } from "./replayer"
import { Showcase } from "./showcase"
import { LONG, NONE, PHASE, Sim, type Stroke } from "./sim"
import { Stage } from "./stage"

// On touch screens the notice goes when a key is let go. Keys pressed while it shows, and their repeats, stay out of the game.
const kept = new Set<string>()
addEventListener("keydown", e => {
  if ($("#no-keys").getClientRects().length) kept.add(e.code); else if (!e.repeat) kept.delete(e.code)
  if (kept.has(e.code)) { e.preventDefault(); e.stopImmediatePropagation() }
})
addEventListener("keyup", () => document.body.classList.add("has-keys"), { once: true })

const stage = new Stage($<HTMLCanvasElement>("#view"))
const [sim, cast] = await Promise.all([Sim.load("/sim.wasm"), Cast.load(stage), document.fonts.load("800 62px 'Archivo Variable'")])
const sound = new Sound(), input = new Input(), showcase = new Showcase(stage, cast)

// ---- The display over the court ----
let speedFor = 0, rally = -1
function say(text: string, tone: Tone, small: boolean) {
  const c = $("#hud-call")
  c.textContent = text; c.className = `hud-call${small ? " is-small" : ""}${tone === "good" ? " is-accent" : tone === "bad" ? " is-bad" : ""}`
  void c.offsetWidth; c.classList.add("is-animating")
  if (small && tone && play.mode === "practice") lesson.struck(text.startsWith("Perfect"))
}
function tip(html: string) { const t = $("#hud-tip"); t.hidden = !html; t.innerHTML = html }
function board() {
  const { told: m, score } = play
  if (play.mode === "practice") {
    $("#drill-on").textContent = `${score.on} / ${score.shots}`; $("#drill-note").textContent = score.best > 1 ? `on target, best run ${score.best}` : "on target"
    $("#drill-feeds").innerHTML = FEEDS.map((f, i) => `<li class="${i === play.feed ? "on" : ""}"><kbd>${i + 1}</kbd> ${f}</li>`).join("") + `<li class="rate"><kbd>T</kbd> Speed ${SPEEDS[play.pace] * 100}%</li>`
    return
  }
  for (const [who, i] of [["you", 0], ["opp", 1]] as const) {
    const p = PLAYERS[play.picks[i].player]
    $(`#hud-${who}-code`).textContent = CODE[p.country]; named(`#hud-${who}`, play.picks[i].name, p.name, !i); $(`#hud-${who}-pts`).textContent = String(i ? m.score1 : m.score0)
    $(`#hud-row-${who}`).classList.toggle("is-serving", m.server === i)
  }
}
const NAMES: Record<Stroke, string> = { [NONE]: "", serveHigh: "High serve", serveShort: "Short serve", clear: "Clear", drop: "Drop", smash: "Smash", drive: "Drive", net: "Net shot", lift: "Lift", block: "Block", kill: "Net kill" }
const play: Play = new Play(sim, stage, cast, sound, input, {
  say, board,
  speed(kmh, stroke, mine, counter) {
    $("#hud-speed-val").textContent = String(Math.round(kmh)); $("#hud-speed-label").textContent = counter ? "Counter-drive" : NAMES[stroke]
    $("#hud-speed").classList.toggle("is-rival", !mine); $("#hud-speed").classList.add("is-visible"); speedFor = 1.6
  },
  replay() { replayer.draw() },
  over() { ending = 2.2 },
})
const lesson = new Lesson(play, tip)
const replayer: Replayer = new Replayer(play, stage, NAMES, () => menu.screen, () => { sound.click(); menu.show("result") })
const TIPS = ["Your serve: <kbd>J</kbd> short, <kbd>K</kbd> high", "<kbd>Shift</kbd> leaves a shuttle that is flying out", "<kbd>Space</kbd> jumps for a steeper smash", "Against a smash, run to the flashing ring and press <kbd>J</kbd> to block", "<kbd>L</kbd> sends a smash straight back, if you time it"]
let ending = 0, served = 0, phase = -1

// ---- Screens ----
const pick = (): Pick => ({ player: menu.choice.player, racket: menu.choice.racket })
const rival = (): Pick => ({ player: menu.choice.rival, racket: PLAYERS[menu.choice.rival].racket })
const COVERED: Screen[] = ["player", "racket", "setup", "lobby", "result"]   // screens with a picture of their own
let shown = ""
const draw = (from: readonly PlayerId[]) => from[Math.floor(Math.random() * from.length)]
const pair: PlayerId[] = [draw(PLAYER_IDS)]
pair.push(draw(PLAYER_IDS.filter(p => p !== pair[0])))
const demo = () => play.start("demo", pair.map(p => ({ player: p, racket: PLAYERS[p].racket })) as [Pick, Pick])
const menu: Menu = new Menu({
  view(screen) {
    const c = menu.choice, them = screen === "lobby" ? friend() : null, key = `${screen}${c.player}${c.racket}${c.rival}${them?.player}${them?.racket}`
    if (key === shown) return
    const fresh = !shown.startsWith(screen); shown = key
    if (COVERED.includes(screen)) {
      if (fresh) play.leave()
      if (screen === "player") showcase.players([[c.player, PLAYERS[c.player].racket]], 0.3)
      else if (screen === "racket") showcase.show(c.racket)
      else if (screen === "setup") showcase.players([[c.player, c.racket], [c.rival, PLAYERS[c.rival].racket]], 0.34)
      // The same player with the same racket is one model, so two of them show as one.
      else if (screen === "lobby") showcase.players(them && (them.player !== c.player || them.racket !== c.racket) ? [[c.player, c.racket], [them.player, them.racket]] : [[c.player, c.racket]], 0.34)
      else { const w = play.picks[play.told.winner]; showcase.players([[w.player, w.racket]], -0.32, true) }
    } else { showcase.clear(); if ((screen === "home" || screen === "howto") && play.mode !== "demo" || !play.athletes) demo(); else if (screen === "home" && fresh) play.resume(); else if (screen === "clips") { play.resume(); replayer.open() } }
  },
  start(mode) { begin(mode) },
  again() { if (menu.mode === "online") back(); else begin(menu.mode) },
  lobby() { if (online.open) online.tell(); else void online.enter(invited); invited = "" },
  ready() { const { peer, ready } = online.lobby; if (ready || peer?.pick?.player) online.tell({ ready: !ready, note: "" }); else copy() },
  invite: () => copy(),
  points() { const l = online.lobby; if (l.host && online.open) online.tell({ points: l.points === 11 ? 21 : 11, ready: false }) },
  leave() { online.leave(); tip("") },
  named() { online.tell() },
  resume() { input.clear(); menu.show("hud") },
  volume(v) { sound.setVolume(v) },
  blip() { sound.start(); sound.click() },
})
function begin(mode: "match" | "practice") {
  play.start(mode, [pick(), rival()], menu.choice.level, menu.choice.points)
  onCourt()
}
// The session has begun in Play: clears the display and shows the court.
function onCourt() {
  const practice = play.mode === "practice"
  showcase.clear(); ending = speedFor = served = 0; rally = phase = -1; tip("")
  stripes(play.picks[0].player, play.picks[1].player)
  $("#hud-drill").hidden = !practice; $("#hud-board").hidden = $("#hud-rally").hidden = practice
  $("#hud-speed").classList.remove("is-visible"); $("#hud-call").className = "hud-call"
  if (practice) lesson.start(); else lesson.stop()
  board(); menu.show("hud")
  // On court your own name is no news when both have the same one, so yours says so.
  const [you, friend] = play.picks.map(p => p.name ?? "")
  $("#tag-you").textContent = alike(you, friend) ? "You" : you; $("#tag-opp").textContent = friend
}
// Keeps each name under its player. Only people have one.
function tags() {
  for (const [who, i] of [["you", 0], ["opp", 1]] as const) {
    const t = $(`#tag-${who}`), to = play.picks[i].name ? play.below(i) : null
    t.hidden = !to
    if (to) t.style.transform = `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px) translate(-50%, 8px)`
  }
}

// ---- A match against a friend ----
const known = (id: string): id is PlayerId => Object.hasOwn(PLAYERS, id)
const friend = (): Pick | null => { const p = online.lobby.peer?.pick; return p && known(p.player) && Object.hasOwn(RACKETS, p.racket) ? p as Pick : null }
const online: Online = new Online(play, "/sim.wasm", () => ({ ...pick(), name: menu.name }), {
  lobby: () => lobby(),
  start(_, points) { matchTo = points; if (document.hidden) document.title = "Your match is on | BAD2027"; sound.start(); sound.click(); onCourt(); say(`First to ${points}`, "", false) },
  ended() { input.clear(); tip(""); play.leave(); menu.show("lobby"); lobby() },
  // Holds a name from the other computer, so it must stay text.
  wait(text) { tip(""); $("#hud-tip").textContent = text; $("#hud-tip").hidden = !text },
})
let invited = ROOM.test(location.hash.slice(1)) ? location.hash.slice(1) : "", matchTo = 11, copied = 0
function back() { menu.show("lobby"); if (online.open) online.tell({ ready: false, note: "" }); else void online.enter() }
async function copy() {
  if (!online.lobby.code) { if (!online.open) void online.enter(); return }
  try { await navigator.clipboard.writeText(online.invitation); copied = performance.now(); setTimeout(lobby, 2100); lobby() } catch { /* the link stays on screen to be copied by hand */ }
}
// A VPN that leaves the network in a far country is the usual reason, and only the one who has it can turn it off.
const blame = (rtt: number, own: number) => !own ? "If one of you uses a VPN, turn it off." : own > rtt * 0.4 ? "Most of it is on your side: turn off any VPN, or try a cable." : "Most of it is on your friend's side: ask them to turn off any VPN."
function lobby() {
  const l = online.lobby, c = menu.choice, you = PLAYERS[c.player], f = friend(), them = f && PLAYERS[f.player], set = (q: string, t: string) => { $(q).textContent = t }
  if (f) void cast.ready(f.player)
  if (menu.screen !== "lobby") return
  set("#l-you-state", l.ready ? "You, ready" : "You"); set("#l-you-name", nameOf(menu.name, l.host ? 0 : 1)); set("#l-you-meta", `${you.name}, ${RACKETS[c.racket].name}`)
  set("#l-opp-state", !l.peer ? "Friend" : l.away ? "Friend, in another window" : l.peer.ready ? "Friend, ready" : "Friend"); set("#l-opp-name", them ? nameOf(l.peer?.pick?.name, l.host ? 1 : 0) : l.peer ? "Choosing" : "Not here yet"); set("#l-opp-meta", f && them ? `${them.name}, ${RACKETS[f.racket].name}` : "")
  stripes(c.player, f ? f.player : c.rival)
  const way = Math.round(l.rtt / 2)
  set("#l-note", l.note || !l.rtt || !l.peer ? l.note || (l.code ? l.peer ? "Connecting…" : "Send the link to a friend and keep this page open." : "Opening a room…")
    : `${way} ms between you. ${way <= 60 ? "Plays like a match in one hall." : way <= LATE ? "Good enough. A fast smash may jump now and then." : `That is slow: shots will jump. ${blame(l.rtt, l.own)}`}`)
  $("#l-note").classList.toggle("is-bad", !!l.note || way > LATE)
  $<HTMLInputElement>("#l-name").placeholder = nameOf("", l.host ? 0 : 1)
  set("#l-code", l.code || "…"); set("#l-link", performance.now() - copied < 2000 ? "Copied. Send it to your friend." : l.code ? `${online.invitation.replace(/^https?:\/\//, "")}\nPress Enter to copy` : "Press Enter to make a new room")
  for (const b of $$("[data-far-points]")) { b.classList.toggle("is-selected", Number(b.dataset.farPoints) === l.points); b.toggleAttribute("disabled", !l.host) }
  set("#l-ready", l.ready ? "Not ready" : f ? "Ready" : "Copy the link"); set("#l-ready-note", l.ready ? "Waiting for your friend" : `First to ${l.points}`)
  menu.look()
}
addEventListener("hashchange", () => { const code = location.hash.slice(1); if (ROOM.test(code) && code !== online.lobby.code) location.reload() })

addEventListener("keydown", e => {
  if (replayer.key(e)) return
  if (menu.screen !== "hud") { menu.key(e); return }
  if (e.code === "Escape") { if (!e.repeat) menu.pause(); return }
  if (play.mode === "practice" && !e.repeat) {
    const n = Number(e.code.replace("Digit", "")) - 1
    if (n >= 0 && n < FEEDS.length) { play.feed = n; board(); return }
    if (e.code === "KeyT") { play.pace = (play.pace + 1) % SPEEDS.length; board(); return }
  }
  input.press(e)
})
// A stopped replay stays in view for whoever leaves to take a picture of it.
addEventListener("blur", () => { if (play.tape.playing) play.pauseReplay(true); else if (menu.screen === "hud" && play.mode !== "online") menu.pause() })

document.addEventListener("visibilitychange", () => { if (!document.hidden) { document.title = "BAD2027"; if (play.mode === "online") input.clear() } })

// ---- Frame ----
const eye = new THREE.Vector3(), at = new THREE.Vector3()
let last = performance.now(), clock = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const real = Math.min(0.05, (now - last) / 1000); last = now
  if (document.hidden || real <= 0) return
  tick(real)
  stage.render(); stage.tune(real)
}
function tick(real: number) {
  clock += real
  online.update()
  // Someone who goes back to choose again is not ready.
  if (online.lobby.ready && menu.screen !== "lobby") online.tell({ ready: false })
  const screen = menu.screen, m = play.told
  if (COVERED.includes(screen)) { showcase.update(real); stage.arena.update(real, screen === "result" ? 0.6 : 0); return }
  if (screen !== "pause" || play.mode === "online") play.frame(real, screen === "hud")
  if (screen === "home" || screen === "howto") {
    // A slow walk along the side of the court, with the menu on the left.
    const a = 0.62 + Math.sin(clock * 0.07) * 0.22
    stage.frame(real, eye.set(Math.sin(a) * 11.5, 3.3, Math.cos(a) * 11.5), at.set(-2.1 * Math.cos(a), 0.9, 2.1 * Math.sin(a)), 40, 2)
    return
  }
  if (screen === "hud" || screen === "clips" || play.mode === "online") play.camera(real)
  tags()
  replayer.update()
  if (screen === "clips") return
  if (speedFor > 0 && (speedFor -= real) <= 0) $("#hud-speed").classList.remove("is-visible")
  if (play.mode === "practice") lesson.update(real)
  else {
    if (m.rally !== rally) {
      rally = m.rally; $("#hud-rally-val").textContent = String(rally)
      const long = rally >= LONG - 1; $("#hud-rally").classList.toggle("is-long", long); $("#hud-rally-note").hidden = !long
    }
    // A few reminders between the first points. A replay goes through the phases again and counts for none.
    if (m.phase !== phase && !play.tape.playing && !online.waiting) {
      phase = m.phase
      // The first one is about your own serve, and against a friend theirs may come first.
      if (phase !== PHASE.SERVE || !served && m.server) tip(""); else if (served < TIPS.length) { tip(TIPS[served]); served++ } else if (m.server === 0) tip(TIPS[0])
    }
  }
  if (ending > 0 && m.phase === PHASE.OVER && (ending -= real) <= 0) {
    const friend = play.mode === "online" ? { player: play.picks[1].player, names: play.picks.map(p => p.name) as [string, string] } : undefined
    if (friend) online.finish()
    menu.result({ friend, points: friend ? matchTo : menu.choice.points, won: m.winner === 0, you: m.score0, rival: m.score1, fastest: m.fastest, longest: m.longest, clips: play.tape.clips.length })
  }
}

await Promise.all(pair.map(id => cast.ready(id)))
sound.setVolume(menu.choice.volume / 10)
menu.show("home")
if (invited) menu.invited()
requestAnimationFrame(t => { last = t; frame(t) })
void cast.ready(menu.choice.player).then(() => cast.warm())
if (import.meta.env.DEV) Object.assign(window, { game: { sim, play, menu, stage, input, showcase, cast, lesson, tick, online } })
