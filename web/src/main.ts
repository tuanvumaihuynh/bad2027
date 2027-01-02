// Puts the game together: the hall, the match, the menus and the display over the court.
import "@fontsource-variable/archivo/wdth.css"
import "./style.css"
import * as THREE from "three"
import { actionOf, isMove, type Action, type Move, type Place } from "./actions"
import { Sound } from "./audio"
import { Cast } from "./cast"
import { device } from "./device"
import { Drill } from "./drill"
import { Input } from "./input"
import { Lesson, type Card } from "./lesson"
import { matches } from "./net/link"
import { CODE as ROOM } from "./net/protocol"
import { LATE, nameOf, Online } from "./online"
import { shrunk } from "./marks"
import { $, $$, alike, CODE, Menu, named, stripes, type Mode, type Screen } from "./menu"
import { FEEDS, Play, SPEEDS, type Pick, type Tone } from "./play"
import { Pads } from "./pads"
import { PLAYER_IDS, PLAYERS, RACKETS, type PlayerId } from "./roster"
import { Replayer } from "./replayer"
import { Showcase } from "./showcase"
import { DRILLS, FLATS, NONE, PHASE, PLACES, RISE, Sim, SMASHES, type Stroke } from "./sim"
import { Stage } from "./stage"
import { WalkOn } from "./walkon"
import { capOf, rich, speak, spoken, t, type Key } from "./words"

// The picture that covers the page until the hall, the sound and every player are there: whoever is got ready later makes
// the game stutter. Its bar counts what has come. After PATIENCE the game opens all the same and gets the rest ready as it goes.
const boot = $("#boot"), PARTS = 7 + PLAYER_IDS.length, PATIENCE = 15000
let come = 0
const part = <T>(p: T | Promise<T>) => Promise.resolve(p).then(v => { boot.style.setProperty("--at", String((1 + ++come) / (1 + PARTS))); return v }, e => { boot.classList.add("is-broken"); throw e })

// Keys pressed while the cover shows, and their repeats, stay out of the game.
const kept = new Set<string>()
addEventListener("keydown", e => {
  const covered = boot.isConnected && !boot.classList.contains("is-over")
  if (covered) kept.add(e.code); else if (!e.repeat) kept.delete(e.code)
  if (kept.has(e.code)) { if (!covered) e.preventDefault(); e.stopImmediatePropagation() }
})

const stage = new Stage($<HTMLCanvasElement>("#view"), device.graphics)
const [sim, cast] = await Promise.all([part(Sim.load("/sim.wasm")), part(Cast.load(stage)), part(document.fonts.load("800 62px 'Archivo Variable'", "aế").catch(() => { /* the system's own face will do */ }))])
const sound = new Sound(), input = new Input(), showcase = new Showcase(stage, cast)
cast.painted = a => showcase.picture(a, p => menu.face(a.id!, p))

// ---- The display over the court ----
let speedFor = 0, rally = -1
function say(text: string, tone: Tone, small: boolean) {
  const c = $("#hud-call")
  c.textContent = text; c.className = `hud-call${small ? " is-small" : ""}${tone === "good" ? " is-accent" : tone === "bad" ? " is-bad" : ""}`
  void c.offsetWidth; c.classList.add("is-animating")
}
function tip(html: string) { const t = $("#hud-tip"); t.hidden = !html; t.innerHTML = html }
function board() {
  const { told: m, score } = play
  if (play.mode === "practice") {
    const { drill } = play, flat = play.feed === FLATS, { on, shots, best, streak } = drill?.score ?? score, rate = $("#drill-pace")
    $("#drill-on").textContent = `${on} / ${shots}`; $("#drill-note").textContent = drill ? t(flat ? "driven back" : "saved") : best > 1 ? t("on target, best run {0}", best) : t("on target")
    $("#drill-run").hidden = !drill; $("#drill-hint").hidden = !flat; $("#drill-hint").innerHTML = rich("Hold {smash} early, let go as the rings meet: it goes back flat"); $("#drill-streak").textContent = String(streak); $("#drill-best").textContent = String(best)
    // It is lit when the last one made the next faster.
    if (drill) { rate.classList.toggle("is-up", drill.risen); rate.textContent = String(Math.round(drill.speed * 3.6)) }
    const places = drill && `<ul class="drill-places">${DRILLS[drill.feed].places.map(i => `<li class="${i === drill.place ? "on" : ""}">${t(PLACES[i])}</li>`).join("")}</ul><small>${rich(flat ? "{feed4} again: next place" : "{feed5} again: next place")}<br>${t("Faster after every {0} in a row", RISE)}</small>`
    $("#drill-feeds").innerHTML = FEEDS.map((f, i) => `<li class="${i === play.feed ? "on" : ""}">${capOf(`feed${i + 1}` as Action)} ${t(f)}${places && i === play.feed ? places : ""}</li>`).join("") + `<li class="rate">${capOf("pace")} ${t("Speed {0}%", SPEEDS[play.pace] * 100)}</li>`
    return
  }
  for (const [who, i] of [["you", 0], ["opp", 1]] as const) {
    const p = PLAYERS[play.picks[i].player]
    $(`#hud-${who}-code`).textContent = CODE[p.country]; named(`#hud-${who}`, play.picks[i].name, p.name, !i); $(`#hud-${who}-pts`).textContent = String(i ? m.score1 : m.score0)
    $(`#hud-row-${who}`).classList.toggle("is-serving", m.server === i)
  }
}
const NAMES: Record<Stroke, Key> = { [NONE]: "None", serveHigh: "High serve", serveShort: "Short serve", clear: "Clear", drop: "Drop", smash: "Smash", drive: "Drive", net: "Net shot", lift: "Lift", block: "Block", kill: "Net kill", chop: "Chop" }
const play: Play = new Play(sim, stage, cast, sound, input, {
  say, board,
  speed(kmh, mine) {
    $("#hud-speed-val").textContent = String(Math.round(kmh))
    $("#hud-speed").classList.toggle("is-rival", !mine); $("#hud-speed").classList.add("is-visible"); speedFor = 1.6
  },
  replay() { replayer.draw() },
  // A match against a friend ends on two computers, and the one that opened the room reports it.
  over() { ending = 2.2; if (play.mode === "match" || online.lobby.host) void matches(true).then(n => menu.count(n)); else behind = true },
})
function card(c: Card | null) {
  const box = $("#hud-lesson")
  box.hidden = !c
  if (!c) return
  const last = c.at === c.of - 1
  $("#lesson-dots").innerHTML = Array.from({ length: c.of }, (_, i) => `<li class="${i < c.at ? "is-done" : i === c.at ? "is-current" : ""}"></li>`).join("")
  $("#lesson-title").textContent = t(c.title); $("#lesson-text").innerHTML = rich(c.text); $("#lesson-skip").textContent = t(last ? "Go on" : "Skip this step")
  $("#lesson-keys").innerHTML = c.needs.map(move => `<span data-move="${move}">${capOf(move)}</span>`).join("")
  box.classList.toggle("is-last", last); box.classList.remove("is-new"); void box.offsetWidth; box.classList.add("is-new")
}
// What the card asks for goes down as it is done.
function press() { for (const el of $$("#lesson-keys [data-move]")) el.classList.toggle("is-down", input.holds(el.dataset.move as Move)) }
const lesson = new Lesson(play, card, () => learned())
$("#lesson-next").onclick = () => lesson.next()
const replayer: Replayer = new Replayer(play, stage, NAMES, () => menu.screen, () => { sound.click(); menu.show("result") })
const TIPS: Key[] = ["Your serve: {drop} short, {clear} high, aim with {aim}", "{leave} leaves a shuttle that is flying out", "{jump} jumps for a steeper smash", "{jump} with {drop} chops: it looks like a jump smash and falls short", "Just out of reach? Keep running at it with a shot held: you may still save it", "Hold {smash} and press {drop} as the rings meet: a smash that turns into a drop", "Use {up} as you let go of a smash to follow it to the net", "{clear} aimed long with {aimUp} clears fast over a rival at the net", "Against a smash, run into the ring and press {drop} to block", "{smash} sends a smash straight back, if you time it"]
let ending = 0, served = 0, phase = -1
let behind = true   // the matches played are not known yet, or a friend has reported one since

// ---- Screens ----
const pick = (): Pick => ({ player: menu.choice.player, racket: menu.choice.racket })
const rival = (): Pick => ({ player: menu.choice.rival, racket: PLAYERS[menu.choice.rival].racket })
const COVERED: Screen[] = ["player", "racket", "setup", "lobby", "result"]   // screens with a picture of their own
const DEMO: Screen[] = ["welcome", "home", "howto"]   // a match of the computer plays behind these
let shown = ""
const draw = (from: readonly PlayerId[]) => from[Math.floor(Math.random() * from.length)]
const pair: PlayerId[] = [draw(PLAYER_IDS)]
pair.push(draw(PLAYER_IDS.filter(p => p !== pair[0])))
const demo = () => play.start("demo", pair.map(p => ({ player: p, racket: PLAYERS[p].racket })) as [Pick, Pick])
const menu: Menu = new Menu(device, {
  view(screen) {
    const c = menu.choice, them = screen === "lobby" ? friend() : null, key = `${screen}${c.player}${c.racket}${c.rival}${them?.player}${them?.racket}${menu.picking}`
    if (key === shown) return
    const fresh = !shown.startsWith(screen); shown = key
    if (screen === "home" && behind) void matches().then(n => { behind = !n; menu.count(n) })
    if (COVERED.includes(screen)) {
      if (fresh) play.leave()
      if (screen === "player") { const id = c[menu.picking]; showcase.fit(menu.room); showcase.players([[id, PLAYERS[id].racket]], 0) }
      else if (screen === "racket") showcase.show(c.racket)
      else if (screen === "setup") showcase.players([[c.player, c.racket], [c.rival, PLAYERS[c.rival].racket]], 0.34)
      // The same player with the same racket is one model, so two of them show as one.
      else if (screen === "lobby") showcase.players(them && (them.player !== c.player || them.racket !== c.racket) ? [[c.player, c.racket], [them.player, them.racket]] : [[c.player, c.racket]], 0.34)
      else { const w = play.picks[play.told.winner]; showcase.players([[w.player, w.racket]], -0.32, true) }
    } else { showcase.clear(); if (DEMO.includes(screen) && play.mode !== "demo" || !play.athletes) demo(); else if (screen === "home" && fresh) play.resume(); else if (screen === "clips") { play.resume(); replayer.open() } }
  },
  start(mode) { begin(mode) },
  again() { if (menu.mode === "online") back(); else begin(menu.mode) },
  lobby() { if (online.open) online.tell(); else void online.enter(invited); invited = "" },
  ready() { const { peer, ready } = online.lobby; if (ready || peer?.pick?.player) online.tell({ ready: !ready, note: "" }); else copy() },
  invite: () => copy(),
  points() { const l = online.lobby; if (l.host && online.open) online.tell({ points: l.points === 11 ? 21 : 11, ready: false }) },
  leave() { online.leave(); invited = ""; tip("") },
  named() { online.tell() },
  welcomed: () => learned(),
  keys: () => keys(!menu.keysShown),
  resume() { input.clear(); menu.show("hud") },
  volume(v) { sound.setVolume(v) },
  machine: () => ({ feed: t(FEEDS[play.feed]), to: t(play.feed === FLATS ? "Drives to" : "Smashes to"), place: play.drill ? t(PLACES[play.drill.place]) : "" }),
  feed(by) { play.choose((play.feed + by + FEEDS.length) % FEEDS.length); board() },
  place(by) { play.drill?.turn(by); board() },
  blip() { sound.start(); sound.click() },
})
addEventListener("resize", () => { if (menu.screen === "player") showcase.fit(menu.room) })
// The keys stay beside the court until the first match is over, or for as long as someone wants them.
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null /* private window */ } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* private window */ } }
function keys(on: boolean, save = true) { menu.keysShown = on; $("#hud-keys").hidden = !on || lesson.on; if (save) write("bad2027.keys", on ? "1" : "0") }
// The lesson is over, or not wanted: on to the friend who waits, or to a first match.
function learned() {
  const taught = menu.mode === "lesson"
  write("bad2027.learned", "1"); lesson.stop()
  if (invited) menu.invited(); else if (taught) { menu.mode = "match"; menu.show("player") } else menu.show("home")
}
function begin(mode: Mode) {
  play.start(mode === "match" ? mode : "practice", [pick(), rival()], menu.choice.level, menu.choice.points)
  if (mode === "lesson") play.drills[SMASHES] = new Drill(SMASHES, 0, true)
  onCourt()
  if (mode === "match" && walkOn.wanted(play.picks.map(p => p.player))) { $("#screen-hud").classList.add("is-waiting"); walkOn.start(play.athletes) }
}
const walkOn = new WalkOn(stage, () => { play.take(); $("#screen-hud").classList.remove("is-waiting") })
// The session has begun in Play: clears the display and shows the court.
function onCourt() {
  const practice = play.mode === "practice"
  showcase.clear(); ending = speedFor = served = 0; rally = phase = -1; tip("")
  stripes(play.picks[0].player, play.picks[1].player)
  $("#hud-drill").hidden = !practice || menu.mode === "lesson"; $("#hud-board").hidden = $("#hud-rally").hidden = $("#key-taunt").hidden = practice
  $("#hud-speed").classList.remove("is-visible"); $("#hud-call").className = "hud-call"
  if (menu.mode === "lesson") lesson.start(); else lesson.stop()
  keys(menu.keysShown, false)
  board(); menu.show("hud")
  // On court your own name is no news when both have the same one, so yours says so.
  const [you, friend] = play.picks.map(p => p.name ?? "")
  $("#tag-you").textContent = alike(you, friend) ? t("You") : you; $("#tag-opp").textContent = friend
}
// Keeps each name under its player. Only people have one.
function tags() {
  for (const [who, i] of [["you", 0], ["opp", 1]] as const) {
    const t = $(`#tag-${who}`), to = play.picks[i].name ? play.below(i) : null
    t.hidden = !to
    if (to) t.style.transform = `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px) translate(-50%, ${8 * Math.sqrt(shrunk())}px)`
  }
}

const LAST: Key[] = ["Dive", "Between the legs", "Behind the back"]   // by the number of the save, from 1
// The shot being held, over the player's head: its name, the hand that will play it and how far it is loaded.
let beside = 0   // the side of me that it is on, until the shot is over: that of the middle of the court
function loading() {
  const l = menu.screen === "hud" ? play.loading : null, box = $("#loading")
  box.hidden = !l
  if (!l) { beside = 0; return }
  const name = t(l.save ? LAST[l.save - 1] : l.counter ? "Counter-drive" : NAMES[l.stroke]), said = l.back && !l.save ? t("Backhand {0}", name.toLowerCase()) : name, load = Math.round(l.load * 100)
  $("#loading-name").textContent = said[0].toUpperCase() + said.slice(1); $("#loading-val").textContent = `${load}%`
  box.classList.toggle("is-back", l.back); box.style.setProperty("--load", `${load}%`)
  // It clears the way for the shuttle, which must be seen all the way to the racket.
  // On a low screen the rival and their stamina are right over my head, so there it stands beside me.
  const { offsetWidth: w, offsetHeight: h } = box
  beside ||= l.low.x > innerWidth / 2 ? -1 : 1
  const x = device.low ? l.low.x + beside * (w / 2 + 40) : l.at.x, y = device.low ? l.low.y : l.at.y
  box.classList.toggle("is-faint", Math.abs(l.shuttle.x - x) < w / 2 + 24 && l.shuttle.y < y + 24 && l.shuttle.y > y - h - 24)
  box.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
}

// ---- A match against a friend ----
const known = (id: string): id is PlayerId => Object.hasOwn(PLAYERS, id)
const friend = (): Pick | null => { const p = online.lobby.peer?.pick; return p && known(p.player) && Object.hasOwn(RACKETS, p.racket) ? p as Pick : null }
const online: Online = new Online(play, "/sim.wasm", () => ({ ...pick(), name: menu.name }), {
  lobby: () => lobby(),
  start(_, points) { matchTo = points; if (document.hidden) document.title = t("Your match is on | BAD2027"); sound.start(); sound.click(); onCourt(); say(t("First to {0}", points), "", false) },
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
const blame = (rtt: number, own: number) => !own ? t("If one of you uses a VPN, turn it off.") : own > rtt * 0.4 ? t("Most of it is on your side: turn off any VPN, or try a cable.") : t("Most of it is on your friend's side: ask them to turn off any VPN.")
function lobby() {
  const l = online.lobby, c = menu.choice, you = PLAYERS[c.player], f = friend(), them = f && PLAYERS[f.player], set = (q: string, t: string) => { $(q).textContent = t }
  if (f) void cast.ready(f.player)
  if (menu.screen !== "lobby") return
  set("#l-you-state", t(l.ready ? "You, ready" : "You")); set("#l-you-name", nameOf(menu.name, l.host ? 0 : 1)); set("#l-you-meta", `${you.name}, ${RACKETS[c.racket].name}`)
  set("#l-opp-state", t(!l.peer ? "Friend" : l.away ? "Friend, in another window" : l.peer.ready ? "Friend, ready" : "Friend")); set("#l-opp-name", them ? nameOf(l.peer?.pick?.name, l.host ? 1 : 0) : t(l.peer ? "Choosing" : "Not here yet")); set("#l-opp-meta", f && them ? `${them.name}, ${RACKETS[f.racket].name}` : "")
  stripes(c.player, f ? f.player : c.rival)
  const way = Math.round(l.rtt / 2)
  set("#l-note", l.note || !l.rtt || !l.peer ? l.note || t(l.code ? l.peer ? "Connecting…" : "Send the link to a friend and keep this page open." : "Opening a room…")
    : `${t("{0} ms between you.", way)} ${way <= 60 ? t("Plays like a match in one hall.") : way <= LATE ? t("Good enough. A fast smash may jump now and then.") : `${t("That is slow: shots will jump.")} ${blame(l.rtt, l.own)}`}`)
  $("#l-note").classList.toggle("is-bad", !!l.note || way > LATE)
  $<HTMLInputElement>("#l-name").placeholder = nameOf("", l.host ? 0 : 1)
  set("#l-code", l.code || "…"); set("#l-link", performance.now() - copied < 2000 ? t("Copied. Send it to your friend.") : l.code ? `${online.invitation.replace(/^https?:\/\//, "")}\n${t("Press {ok} to copy")}` : t("Press {ok} to make a new room"))
  for (const b of $$("[data-far-points]")) { b.classList.toggle("is-selected", Number(b.dataset.farPoints) === l.points); b.toggleAttribute("disabled", !l.host) }
  set("#l-ready", t(l.ready ? "Not ready" : f ? "Ready" : "Copy the link")); set("#l-ready-note", l.ready ? t("Waiting for your friend") : t("First to {0}", l.points))
  menu.look()
}
// Once a second, so that it can be read, but at once when it becomes known. The colours follow the words of the room, which counts one way.
let pinged = -1
function ping() {
  const el = $("#hud-ping"), at = Math.floor(clock)
  if (el.hidden = !online.playing) { pinged = -1; return }
  if (at === pinged) return
  const ms = online.ping, text = ms ? `Ping ${ms} ms` : "Ping …"
  pinged = ms ? at : -1
  if (el.textContent !== text) el.textContent = text
  el.dataset.state = ms > LATE * 2 || !ms && online.waiting ? "bad" : ms > 120 ? "fair" : ms ? "good" : ""
}
addEventListener("hashchange", () => { const code = location.hash.slice(1); if (ROOM.test(code) && code !== online.lobby.code) location.reload() })

// ---- What the player does ----
// Where an action counts now. What a key means depends on it.
const place = (): Place => walkOn.on ? "court" : play.tape.playing && menu.screen !== "pause" ? replayer.alone ? "clips" : "replay" : menu.screen === "hud" ? play.mode === "practice" ? "court" : "match" : "menu"
// Every source ends here, but for what it holds down on court. `again` means the action is held and repeats.
function act(a: Action, again = false) {
  // Anything goes straight to the serve, and does nothing else. What chose the match may still be down.
  if (walkOn.on) { if (!again && (isMove(a) || a === "next" || a === "pause")) walkOn.end(); return }
  if (play.tape.playing && menu.screen !== "pause" && replayer.act(a, again)) return
  if (menu.screen !== "hud") { menu.act(a, again); return }
  if (again) return
  if (a === "pause") menu.pause()
  else if (a === "repeat") replayer.repeat()
  else if (lesson.on) { if (a === "next") lesson.next() }
  else if (a === "hints") keys(!menu.keysShown)
  else if (play.mode === "practice") {
    if (a.startsWith("feed")) { play.choose(Number(a.slice(4)) - 1); board() }
    else if (a === "pace") { play.pace = (play.pace + 1) % SPEEDS.length; board() }
  }
}
addEventListener("keydown", e => {
  const at = place(), a = actionOf(at, e.code)
  if (a) device.use("keys")
  if (!a || e.metaKey || e.ctrlKey || e.altKey && at !== "court" && at !== "match" || !walkOn.on && replayer.keeps(e)) return
  e.preventDefault()
  if ((at === "court" || at === "match") && !walkOn.on && isMove(a)) { if (!e.repeat) input.keys.press(e.code, at) } else act(a, e.repeat)
})
addEventListener("keyup", e => input.keys.release(e.code))
// A stopped replay stays in view for whoever leaves to take a picture of it.
function rest() { input.keys.letGo(); pads.clear(); walkOn.end(); if (play.tape.playing) play.pauseReplay(true); else if (menu.screen === "hud" && play.mode !== "online") menu.pause() }
addEventListener("blur", rest)

// ---- Fingers ----
const pads = new Pads(input.thumbs)
for (const b of $$("[data-act]")) b.onclick = () => act(b.dataset.act as Action)
// A tap anywhere goes on to the serve, and is not also a click on the pause button that then comes up. The tap that began the walk-on is used up already.
addEventListener("touchend", e => { if (walkOn.on && !e.defaultPrevented) { if (e.cancelable) e.preventDefault(); walkOn.end() } }, { passive: false })
$("#full").hidden = !device.fills; $("#full").onclick = () => void device.fill()
// A phone lets sound start only as a finger comes up, and stops it while another app is in front.
addEventListener("touchend", () => sound.start(), { capture: true, passive: true })
// Every name of a control on the screen follows the hands.
let hands = device.hands
input.use(device.touch ? "thumbs" : "keys")
device.changes(() => {
  if (device.upright) rest()
  if (hands === device.hands) return
  hands = device.hands; input.use(device.touch ? "thumbs" : "keys")
  speak(spoken(), hands); tip(""); menu.redraw(); lesson.redraw(); if (play.athletes) board(); lobby()
})

document.addEventListener("visibilitychange", () => { if (document.hidden && device.touch) rest(); if (!document.hidden) { document.title = "BAD2027"; if (play.mode === "online") input.clear() } })

// ---- Frame ----
const eye = new THREE.Vector3(), at = new THREE.Vector3()
let last = performance.now(), clock = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const since = (now - last) / 1000, real = Math.min(0.05, since); last = now
  if (document.hidden || real <= 0) return
  tick(real)
  stage.render(); stage.tune(since)
}
function tick(real: number) {
  clock += real
  pads.update(device.touch && !device.upright && menu.screen === "hud" && !play.tape.playing && !walkOn.on, play.serving)
  online.update()
  // Someone who goes back to choose again is not ready.
  if (online.lobby.ready && menu.screen !== "lobby") online.tell({ ready: false })
  if (walkOn.on) { walkOn.update(real); return }
  const screen = menu.screen, m = play.told
  if (COVERED.includes(screen)) { showcase.update(real); stage.arena.update(real); return }
  if (screen !== "pause" || play.mode === "online") play.frame(real, screen === "hud")
  if (DEMO.includes(screen)) {
    // A slow walk along the side of the court, with the menu on the left.
    const a = 0.62 + Math.sin(clock * 0.07) * 0.22
    stage.frame(real, eye.set(Math.sin(a) * 11.5, 3.3, Math.cos(a) * 11.5), at.set(-2.1 * Math.cos(a), 0.9, 2.1 * Math.sin(a)), 40, 2)
    return
  }
  if (screen === "hud" || screen === "clips" || play.mode === "online") play.camera(real)
  tags(); loading(); ping()
  $("#tension").classList.toggle("is-on", screen === "hud" && play.tense)
  replayer.update()
  if (screen === "clips") return
  if (speedFor > 0 && (speedFor -= real) <= 0) $("#hud-speed").classList.remove("is-visible")
  if (lesson.on) { if (screen === "hud") { press(); lesson.update(real) } }
  else if (play.mode !== "practice") {
    if (m.rally !== rally) {
      rally = m.rally; $("#hud-rally-val").textContent = String(rally)
    }
    // A few reminders between the first points. A replay goes through the phases again and counts for none.
    if (m.phase !== phase && !play.tape.playing && !online.waiting) {
      phase = m.phase
      // The first one is about your own serve, and against a friend theirs may come first.
      if (phase !== PHASE.SERVE || !served && m.server) tip(""); else if (served < TIPS.length) { tip(rich(TIPS[served])); served++ } else if (m.server === 0) tip(rich(TIPS[0]))
    }
  }
  if (ending > 0 && m.phase === PHASE.OVER && (ending -= real) <= 0) {
    const friend = play.mode === "online" ? { player: play.picks[1].player, names: play.picks.map(p => p.name) as [string, string] } : undefined
    if (friend) online.finish()
    if (!read("bad2027.keys")) keys(false)
    menu.result({ friend, points: friend ? matchTo : menu.choice.points, won: m.winner === 0, you: m.score0, rival: m.score1, fastest: m.fastest, longest: m.longest, clips: play.tape.clips.length })
  }
}

sound.setVolume(menu.choice.volume / 10)
await part(stage.ready())
try { sound.prepare() } catch { /* a game without sound */ }
void part(null)
const everyone = cast.warm([...pair, menu.choice.player], () => void part(null))
// Without the two on court there is nothing to show.
await part(Promise.all(pair.map(id => cast.ready(id))))
await Promise.race([everyone, new Promise(ok => setTimeout(ok, PATIENCE))])
menu.keysShown = read("bad2027.keys") !== "0"
if (read("bad2027.learned") !== "1") { menu.awaited = !!invited; menu.show("welcome") } else { menu.show("home"); if (invited) menu.invited() }
requestAnimationFrame(t => { last = t; frame(t) })
// The first frames send every picture to the graphics card, which takes a moment nobody needs to see.
void part(new Promise(ok => { let n = 0; const wait = () => ++n < 4 ? requestAnimationFrame(wait) : ok(0); wait() })).then(() => { if (boot.classList.contains("is-broken")) return; boot.classList.add("is-over"); setTimeout(() => boot.remove(), 500) })
if (import.meta.env.DEV) Object.assign(window, { game: { device, pads, sound, sim, play, menu, stage, input, showcase, cast, lesson, tick, online, walkOn } })
