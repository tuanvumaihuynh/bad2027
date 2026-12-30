// The keyboard as the bits the simulation reads.
export const KEYS: Record<string, number> = {
  ArrowLeft: 1, KeyA: 1, ArrowRight: 2, KeyD: 2, ArrowUp: 4, KeyW: 4, ArrowDown: 8, KeyS: 8,
  KeyJ: 32, KeyZ: 32, KeyK: 16, KeyX: 16, KeyL: 64, KeyC: 64, Space: 128, ShiftLeft: 256, ShiftRight: 256,
}

export class Input {
  readonly down = new Set<string>()
  private tapped = 0
  constructor() {
    addEventListener("keyup", e => this.down.delete(e.code))
    addEventListener("blur", () => this.down.clear())
  }
  // Returns true when the key belongs to the game.
  press(e: KeyboardEvent): boolean {
    if (!(e.code in KEYS) || e.metaKey || e.ctrlKey) return false
    e.preventDefault()
    if (!e.repeat) { this.down.add(e.code); this.tapped |= KEYS[e.code] }
    return true
  }
  tap(bits: number) { this.tapped |= bits }
  // A tap shorter than one step still counts once.
  take(): number { let b = this.tapped; this.tapped = 0; for (const k of this.down) b |= KEYS[k]; return b }
  clear() { this.down.clear(); this.tapped = 0 }
}
