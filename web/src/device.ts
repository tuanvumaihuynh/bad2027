// What the game runs on. This is the only place that asks: what the player uses right now, how the screen
// is held, and how much the graphics card is given to do.

/** How a picture is drawn: the most pixels to a point of the page, and the size of the map that holds the shadows. */
export const GRAPHICS = { full: { ratio: 2, shadows: 2048 }, light: { ratio: 1.5, shadows: 1024 } } as const
export type Graphics = (typeof GRAPHICS)[keyof typeof GRAPHICS]
export type Hands = "keys" | "touch"

// A trackpad or a mouse means a computer, whichever pointer the browser puts first.
const handheld = matchMedia("(hover: none) and (pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches
const portrait = matchMedia("(orientation: portrait)"), low = matchMedia("(max-height: 520px)")

class Device {
  /** What was used last. It changes over at once, also on a laptop with a touch screen. */
  hands: Hands = "keys"
  readonly graphics: Graphics = handheld ? GRAPHICS.light : GRAPHICS.full
  /** Not on an iPhone, which keeps its bars. */
  readonly fills = document.fullscreenEnabled
  private told: (() => void)[] = []

  constructor() {
    addEventListener("pointerdown", e => { if (e.pointerType === "touch") this.use("touch") }, { capture: true, passive: true })
    portrait.addEventListener("change", () => this.tell())
    this.use(handheld ? "touch" : "keys")
  }
  use(hands: Hands) { if (hands !== this.hands || !document.body.dataset.hands) { this.hands = hands; document.body.dataset.hands = hands; this.tell() } }
  get touch() { return this.hands === "touch" }
  /** Held upright by someone who plays with the thumbs. The court needs the wide side. */
  get upright() { return this.touch && portrait.matches }
  /** As low as a phone on its side; the style sheet asks the same. */
  get low() { return low.matches }
  /** `then` is called whenever one of these changes. */
  changes(then: () => void) { this.told.push(then) }
  private tell() { for (const then of this.told) then() }

  /** The whole screen, on its side where the browser can turn it. Once more goes back. */
  async fill() {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return }
      await document.documentElement.requestFullscreen({ navigationUI: "hide" })
      await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.("landscape")
    } catch { /* the browser says no, and the game goes on as it was */ }
  }
}
export const device = new Device()
export type { Device }
