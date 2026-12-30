// Every screen that is not the court: moving through them with the keyboard,
// and the choices they hold. The picture behind them belongs to main.ts.
import { NAME, cleanName } from "./net/protocol"
import { PLAYER_IDS, PLAYERS, RACKET_IDS, RACKETS, type PlayerId, type RacketId } from "./roster"

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
export const $$ = (q: string) => [...document.querySelectorAll<HTMLElement>(q)]
const wrap = (n: number, m: number) => ((n % m) + m) % m

export const CODE: Record<string, string> = { Malaysia: "MAS", China: "CHN", Indonesia: "INA", Denmark: "DEN", Japan: "JPN", "Chinese Taipei": "TPE", "South Korea": "KOR", Spain: "ESP" }
const SHORT: Record<PlayerId, string> = { wey: "Chong Wey", dang: "Lin Dang", hidaya: "Hidaya", axelson: "Axelson", gaade: "Gaade", momoto: "Momoto", zia: "Zi Jya", yuki: "Shi Yuki", yin: "Zu Yin", yong: "Se Yong", marinn: "Marinn" }
// The shirt, for the stripe beside a name.
export const SHIRT: Record<PlayerId, string> = { wey: "#f7cb08", dang: "#ee2a1f", hidaya: "#3a45e0", axelson: "#d3121b", gaade: "#e6c065", momoto: "#3340d8", zia: "#5277c9", yuki: "#ff4d5c", yin: "#1e8fc4", yong: "#f3f4f6", marinn: "#d21a2b" }
// Two shirts of one colour would give two equal stripes, so the rival's turns white, or blue beside a white one.
const REDS: PlayerId[] = ["dang", "axelson", "yuki", "marinn"]
export const stripes = (you: PlayerId, rival: PlayerId) => { const s = document.documentElement.style; s.setProperty("--kit-you", SHIRT[you]); s.setProperty("--kit-opp", you === rival || REDS.includes(you) && REDS.includes(rival) ? you === "yong" ? "#1c62d6" : "#f4f6f2" : SHIRT[rival]) }
const STATS = [["smash", "Smash"], ["speed", "Speed"], ["net", "Net"], ["defence", "Defence"], ["backhand", "Backhand"], ["guile", "Guile"], ["stamina", "Stamina"]] as const
const TRAITS = [["power", "Power"], ["swing", "Swing speed"], ["control", "Control"], ["touch", "Touch"], ["forgive", "Forgiveness"]] as const
export const LEVELS = ["Rookie", "Pro", "Ace"]

export type Screen = "home" | "howto" | "player" | "racket" | "setup" | "lobby" | "hud" | "pause" | "result" | "clips"
export interface Choice { player: PlayerId, racket: RacketId, rival: PlayerId, level: number, points: number, volume: number }
/** Whether two names would look the same. */
export const alike = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
/** Shows who someone is, with the player they chose on a second line. Without a name the player stands alone. */
export function named(row: string, name: string | undefined, player: string, mine: boolean) {
  $(`${row}-name`).textContent = name ?? player
  const who = $(`${row}-who`); who.hidden = !name; who.textContent = mine ? `You, ${player}` : player
}
export interface Result { won: boolean, you: number, rival: number, fastest: number, longest: number, clips: number, points: number, friend?: { player: PlayerId, names: [string, string] } }   // yours first
export interface MenuHooks {
  view(screen: Screen): void                 // the screen or a choice on it changed
  start(mode: "match" | "practice"): void
  lobby(): void                              // the way to a friend is open: go in, or tell of a new choice
  ready(): void
  invite(): void                             // copy the link
  points(): void                             // the number of points for a match with a friend
  leave(): void                              // out of the room
  named(): void                              // a letter of the name changed
  resume(): void
  again(): void
  volume(v: number): void                    // 0 to 1
  blip(): void
}

export class Menu {
  screen: Screen = "home"
  mode: "match" | "practice" | "online" = "match"
  readonly choice: Choice = { player: "wey", racket: "voltrix", rival: "axelson", level: 0, points: 11, volume: 8 }
  name = ""                                  // for matches against a friend; empty until given
  private at = { home: 0, setup: 0, lobby: 0, result: 0, pause: 0 }

  constructor(private hooks: MenuHooks) {
    try {
      const c = JSON.parse(localStorage.getItem("bad2027.choice") ?? "{}") as Partial<Choice>
      if (c.player && c.player in PLAYERS && c.rival && c.rival in PLAYERS && c.racket && c.racket in RACKETS) Object.assign(this.choice, c)
    } catch { /* a damaged save just means the defaults */ }
    try { this.name = cleanName(localStorage.getItem("bad2027.name")) } catch { /* private window */ }
    // Newcomers start on the practice court, where the lesson is.
    let known = false
    try { known = localStorage.getItem("bad2027.learned") === "1" } catch { /* private window */ }
    if (!known) { this.at.home = 2; $("[data-home-idx='2'] .mode-note").textContent = "Start here to learn the keys" }
    this.build()
  }
  private save() { try { localStorage.setItem("bad2027.choice", JSON.stringify(this.choice)) } catch { /* private window */ } }

  show(screen: Screen) {
    $("#l-name").blur()   // a match may start while a name is being typed
    this.screen = screen; document.body.dataset.screen = screen
    for (const el of $$(".screen")) el.hidden = el.id !== `screen-${screen}` && !(screen === "pause" && el.id === "screen-hud")
    this.draw(0); this.hooks.view(screen)
  }
  /** Asks for the picture again after something else than a choice here has changed. */
  look() { this.hooks.view(this.screen) }
  /** Someone followed an invitation: choose a player, then into the room. */
  invited() { this.mode = "online"; this.at.lobby = 3; this.show("player") }
  result(r: Result) {
    const c = this.choice, set = (who: string, id: PlayerId, pts: number, won: boolean) => {
      $(`#res-${who}-code`).textContent = CODE[PLAYERS[id].country]; $(`#res-${who}-name`).textContent = PLAYERS[id].name; $(`#res-${who}-pts`).textContent = String(pts)
      $(`#res-${who}-pts`).parentElement!.classList.toggle("is-winner", won)
    }
    const f = r.friend, rival = f?.player ?? c.rival, same = !!f && alike(...f.names)
    $("#res-context").textContent = f ? `Against a friend, first to ${r.points}` : this.terms(); $("#res-title").textContent = r.won ? "You win" : f ? same ? "Your friend wins" : `${f.names[1]} wins` : `${SHORT[c.rival]} wins`
    $("#res-title").classList.toggle("is-long", !!f && !r.won)
    set("you", c.player, r.you, r.won); set("opp", rival, r.rival, !r.won)
    for (const [who, i] of [["you", 0], ["opp", 1]] as const) named(`#res-${who}`, f?.names[i], PLAYERS[i ? rival : c.player].name, !i)
    $("#res-smash").textContent = r.fastest > 0 ? `${Math.round(r.fastest * 3.6)} km/h` : "None"; $("#res-rally").textContent = `${r.longest} shots`
    $("[data-res-idx='1']").parentElement!.hidden = !r.clips; $("#res-clips").textContent = r.clips === 1 ? "1 point" : `${r.clips} points`
    this.at.result = 0; this.show("result")
  }
  private terms() { return `${LEVELS[this.choice.level]}, first to ${this.choice.points}` }

  // ---- Drawing ----
  private focus(kind: string, i: number) { for (const b of $$(`[data-${kind}-idx]`)) b.classList.toggle("is-focused", Number(b.dataset[kind + "Idx"]) === i) }
  private crumbs(step: number) {
    const c = this.choice, items = [["Player", step > 0 ? PLAYERS[c.player].name : ""], ["Racket", step > 1 ? RACKETS[c.racket].name : ""], ...(this.mode === "match" ? [["Match", ""]] : this.mode === "online" ? [["Friend", ""]] : [])]
    $(`#${this.screen}-crumbs`).innerHTML = items.map(([label, pick], i) => `<li class="${i === step ? "is-current" : i < step ? "is-done" : ""}">${label}${pick ? `<span class="crumb-pick">${pick}</span>` : ""}</li>`).join("")
  }
  private kick(el: HTMLElement, dir: number) {
    if (!dir) return
    el.classList.remove("is-kick-left", "is-kick-right"); void el.offsetWidth; el.classList.add(dir > 0 ? "is-kick-right" : "is-kick-left")
  }
  private strip(kind: "p" | "r", id: string) {
    for (const t of $$(`[data-${kind}]`)) { const on = t.dataset[kind] === id; t.classList.toggle("is-focused", on); t.setAttribute("aria-selected", String(on)); if (on) t.scrollIntoView({ block: "nearest", inline: "center" }) }
  }
  private draw(dir: number) {
    const c = this.choice, p = PLAYERS[c.player], r = RACKETS[c.racket], set = (q: string, t: string) => { $(q).textContent = t }
    switch (this.screen) {
      case "home": this.focus("home", this.at.home); set("#home-sound-val", `${c.volume} / 10`); break
      case "howto": $("#howto-back").classList.add("is-focused"); break
      case "pause": {
        // A match against a friend goes on behind this screen.
        const alone = this.mode !== "online"
        set("#pause-title", alone ? "Paused" : "The match goes on"); set("#pause-leave", alone ? "Main menu" : "Leave the match"); $("[data-pause-idx='1']").parentElement!.hidden = !alone
        this.focus("pause", this.at.pause); set("#pause-sound", `${c.volume} / 10`); break
      }
      case "lobby": this.crumbs(2); this.focus("lobby", this.at.lobby); break
      case "result": this.focus("res", this.at.result); break
      case "player": {
        this.crumbs(0)
        set("#p-country", p.country); set("#p-index", `${PLAYER_IDS.indexOf(c.player) + 1} / ${PLAYER_IDS.length}`); set("#p-name", p.name); set("#p-line", p.line)
        set("#p-height", `${p.height.toFixed(2)} m`); set("#p-weight", `${p.weight} kg`); set("#p-hand", p.hand === "left" ? "Left" : "Right"); set("#p-racket-note", `Starts with ${RACKETS[p.racket].name}`)
        $("#p-stats").innerHTML = STATS.map(([k, label]) => {
          const v = p.stats[k]
          return `<div class="stat-row ${v >= 9 ? "is-peak" : v <= 5 ? "is-low" : ""}"><span class="stat-label">${label}</span><div class="stat-ticks" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? "on" : ""}"></i>`).join("")}</div><span class="stat-val">${v}</span></div>`
        }).join("")
        this.kick($("#player-dossier"), dir); this.strip("p", c.player); break
      }
      case "racket": {
        this.crumbs(1)
        const tag = $("#r-default-tag"); tag.textContent = `${SHORT[c.player]}'s racket`; tag.classList.toggle("is-empty", p.racket !== c.racket)
        set("#r-index", `${RACKET_IDS.indexOf(c.racket) + 1} / ${RACKET_IDS.length}`); set("#r-name", r.name); set("#r-line", r.line); set("#r-grams", `${r.grams} g`)
        set("#r-balance", `${r.balance} mm, ${r.balance >= 302 ? "head-heavy" : r.balance <= 293 ? "head-light" : "even"}`); set("#r-player-note", `For ${p.name}`)
        $("#r-traits").innerHTML = TRAITS.map(([k, label]) => {
          const v = r[k], w = Math.abs(v) * 50
          const fill = v > 0 ? `<div class="trait-fill ${v >= 0.5 ? "pos-strong" : "pos"}" style="width:${w}%"></div>` : v < 0 ? `<div class="trait-fill neg" style="left:${50 - w}%;width:${w}%"></div>` : `<span class="trait-zero-dot"></span>`
          return `<div class="trait-row"><span class="trait-label">${label}</span><div class="trait-track">${fill}<span class="trait-zero"></span></div><span class="trait-val ${v >= 0.5 ? "is-pos" : v < 0 ? "is-neg" : v ? "" : "is-zero"}">${v > 0 ? "+" : ""}${v.toFixed(1)}</span></div>`
        }).join("")
        for (const t of $$("[data-r]")) t.querySelector<HTMLElement>(".tile-dot")!.hidden = t.dataset.r !== p.racket
        this.kick($("#racket-dossier"), dir); this.strip("r", c.racket); break
      }
      case "setup": {
        stripes(c.player, c.rival)
        const o = PLAYERS[c.rival]
        this.crumbs(2); this.focus("setup", this.at.setup)
        set("#s-you-name", p.name); set("#s-you-meta", `${p.country}, ${r.name}`); set("#s-opp-name", o.name); set("#s-opp-meta", `${o.country}, ${RACKETS[o.racket].name}`)
        set("#s-opp-val", o.name); set("#s-opp-line", `${o.height.toFixed(2)} m, ${o.hand}-handed. ${o.line}`); set("#s-start-summary", this.terms())
        for (const b of $$("[data-level]")) b.classList.toggle("is-selected", Number(b.dataset.level) === c.level)
        for (const b of $$("[data-points]")) b.classList.toggle("is-selected", Number(b.dataset.points) === c.points)
      }
    }
  }
  private changed(dir = 0) { this.save(); this.draw(dir); this.hooks.blip(); this.hooks.view(this.screen) }

  // ---- Choices ----
  private step(kind: "player" | "racket" | "rival", dir: number) {
    const c = this.choice
    if (kind === "racket") c.racket = RACKET_IDS[wrap(RACKET_IDS.indexOf(c.racket) + dir, RACKET_IDS.length)]
    else {
      let i = PLAYER_IDS.indexOf(c[kind])
      do i = wrap(i + dir, PLAYER_IDS.length); while (kind === "rival" && PLAYER_IDS[i] === c.player)
      c[kind] = PLAYER_IDS[i]
      if (kind === "player") c.racket = PLAYERS[c.player].racket
    }
    this.changed(dir)
  }
  private volume(v: number) { this.choice.volume = Math.max(0, Math.min(10, v)); this.hooks.volume(this.choice.volume / 10); this.changed() }
  private confirm() {
    const c = this.choice, at = this.at
    this.hooks.blip()
    switch (this.screen) {
      case "home":
        if (at.home < 3) { this.mode = (["match", "online", "practice"] as const)[at.home]; at.lobby = 1; this.show("player") }
        else if (at.home === 3) this.volume(c.volume === 10 ? 0 : c.volume + 1)
        else this.show("howto")
        break
      case "howto": this.show("home"); break
      case "player": this.show("racket"); break
      case "racket":
        if (this.mode === "practice") this.hooks.start("practice")
        else if (this.mode === "online") { this.show("lobby"); this.hooks.lobby() }
        else { if (c.rival === c.player) this.step("rival", 1); at.setup = 3; this.show("setup") }
        break
      case "setup": if (at.setup === 3) this.hooks.start("match"); else { at.setup++; this.changed() } break
      case "lobby": if (at.lobby === 0) $("#l-name").focus(); else if (at.lobby === 1) this.hooks.invite(); else if (at.lobby === 2) this.hooks.points(); else this.hooks.ready(); break
      case "pause":
        if (at.pause === 0) this.hooks.resume(); else if (at.pause === 1) this.hooks.again(); else if (at.pause === 2) this.volume(c.volume === 10 ? 0 : c.volume + 1); else this.home()
        break
      case "result": if (at.result === 0) this.hooks.again(); else if (at.result === 3) this.home(); else this.show((["clips", "player", "home"] as const)[at.result - 1])
    }
  }
  private home() { if (this.mode === "online") this.hooks.leave(); this.show("home") }
  private back() {
    const to: Partial<Record<Screen, Screen>> = { howto: "home", racket: "player", setup: "racket", lobby: "racket" }
    if (this.screen === "player" || this.screen === "result") { this.hooks.blip(); this.home(); return }
    if (this.screen === "pause") this.hooks.resume(); else if (to[this.screen]) { this.hooks.blip(); this.show(to[this.screen]!) }
  }
  pause() { this.at.pause = 0; this.show("pause") }

  key(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || this.screen === "hud") return
    const k = e.code, y = Number(k === "ArrowDown" || k === "KeyS") - Number(k === "ArrowUp" || k === "KeyW"), x = Number(k === "ArrowRight" || k === "KeyD") - Number(k === "ArrowLeft" || k === "KeyA"), yes = k === "Enter" || k === "KeyJ" || k === "Space"
    if (!x && !y && !yes && k !== "Escape") return
    e.preventDefault()
    if (yes) { if (!e.repeat) this.confirm(); return }
    if (k === "Escape") { if (!e.repeat) this.back(); return }
    const c = this.choice, at = this.at
    if (this.screen === "player" || this.screen === "racket") return this.step(this.screen, x || y)
    if (y) {
      if (this.screen === "home") at.home = wrap(at.home + y, 5)
      else if (this.screen === "pause") do at.pause = wrap(at.pause + y, 4); while ($(`[data-pause-idx="${at.pause}"]`).parentElement!.hidden)
      else if (this.screen === "lobby") at.lobby = wrap(at.lobby + y, 4)
      else if (this.screen === "setup") at.setup = wrap(at.setup + y, 4)
      else if (this.screen === "result") do at.result = wrap(at.result + y, 4); while ($(`[data-res-idx="${at.result}"]`).parentElement!.hidden)
      this.draw(0); this.hooks.blip()
    } else if (this.screen === "home" && at.home === 3 || this.screen === "pause" && at.pause === 2) this.volume(c.volume + x)
    else if (this.screen === "lobby") { if (at.lobby === 2) this.hooks.points() }
    else if (this.screen === "setup") {
      if (at.setup === 0) this.step("rival", x)
      else if (at.setup === 1) { c.level = wrap(c.level + x, LEVELS.length); this.changed() } else if (at.setup === 2) { c.points = c.points === 11 ? 21 : 11; this.changed() }
    }
  }

  // ---- A name for matches against a friend ----
  private typing(field: HTMLInputElement) {
    let composing = false
    field.value = this.name
    const take = () => {
      if (!composing && [...field.value.normalize("NFC")].length > NAME) field.value = cleanName(field.value)
      this.name = cleanName(field.value)
      try { localStorage.setItem("bad2027.name", this.name) } catch { /* private window */ }
      this.hooks.named()
    }
    field.oninput = take
    // An input method may use Enter and the arrows for itself while it puts a letter together.
    field.addEventListener("compositionstart", () => { composing = true })
    field.addEventListener("compositionend", () => { composing = false; take() })
    field.onfocus = () => { this.at.lobby = 0; this.draw(0); field.select() }
    field.onblur = () => { field.value = this.name }
    field.onkeydown = e => {
      e.stopPropagation()   // letters go here and nowhere else
      const y = Number(e.key === "ArrowDown" || e.key === "Enter" || e.key === "Tab") - Number(e.key === "ArrowUp")
      if (e.isComposing || composing || !y && e.key !== "Escape") return
      e.preventDefault(); field.blur()
      if (y) { this.at.lobby = wrap(this.at.lobby + y, 4); this.draw(0); this.hooks.blip() }
    }
  }

  // ---- The mouse works too ----
  private build() {
    const field = $<HTMLInputElement>("#l-name")
    this.typing(field)
    $("#player-strip").innerHTML = PLAYER_IDS.map((id, i) => `<button type="button" tabindex="-1" class="strip-tile" role="option" data-p="${id}"><span class="tile-meta"><span>${CODE[PLAYERS[id].country]}</span><span>${i + 1}</span></span><span class="tile-name">${SHORT[id]}</span></button>`).join("")
    $("#racket-strip").innerHTML = RACKET_IDS.map(id => `<button type="button" tabindex="-1" class="strip-tile" role="option" data-r="${id}"><span class="tile-meta"><span>${RACKETS[id].grams} g</span><span class="tile-dot" hidden></span></span><span class="tile-name">${RACKETS[id].name}</span></button>`).join("")
    const c = this.choice
    for (const t of $$("[data-p]")) t.onclick = () => { const id = t.dataset.p as PlayerId; if (id === c.player) this.confirm(); else { const d = PLAYER_IDS.indexOf(id) - PLAYER_IDS.indexOf(c.player); c.player = id; c.racket = PLAYERS[id].racket; this.changed(d) } }
    for (const t of $$("[data-r]")) t.onclick = () => { const id = t.dataset.r as RacketId; if (id === c.racket) this.confirm(); else { const d = RACKET_IDS.indexOf(id) - RACKET_IDS.indexOf(c.racket); c.racket = id; this.changed(d) } }
    for (const q of ["#player-confirm", "#racket-confirm", "#howto-back"]) $(q).onclick = () => this.confirm()
    for (const [kind, key] of [["home", "home"], ["pause", "pause"], ["res", "result"], ["lobby", "lobby"]] as const) for (const b of $$(`[data-${kind}-idx]`)) {
      const i = Number(b.dataset[kind + "Idx"])
      b.onmouseenter = () => { this.at[key] = i; this.draw(0) }
      b.onclick = () => { this.at[key] = i; this.confirm() }
    }
    for (const row of $$("[data-setup-idx]")) row.onmouseenter = () => { this.at.setup = Number(row.dataset.setupIdx); this.draw(0) }
    for (const b of $$("[data-step]")) b.onclick = () => this.step("rival", Number(b.dataset.step))
    for (const b of $$("[data-far-points]")) b.onclick = e => { e.stopPropagation(); this.at.lobby = 2; if (!b.classList.contains("is-selected")) this.hooks.points() }
    for (const b of $$("[data-level]")) b.onclick = () => { c.level = Number(b.dataset.level); this.changed() }
    for (const b of $$("[data-points]")) b.onclick = () => { c.points = Number(b.dataset.points); this.changed() }
    $("#setup-start").onclick = () => { this.at.setup = 3; this.confirm() }
    // Focus stays with this class, so a click never leaves a second highlight behind.
    // The controls of a replay are no menu, so Tab reaches them.
    for (const b of $$("button")) { if (!b.matches("#repeat, [data-replay]")) b.tabIndex = -1; b.onmousedown = e => { e.preventDefault(); field.blur() } }
  }
}
