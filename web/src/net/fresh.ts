import { PHASE, type Sim } from "../sim"

/** Names each hit, net touch and miss once: going back and playing forward again passes it a second time. */
export class Fresh {
  private known: string[] = ["net 0", "whiff 0"]
  of(sim: Sim): string[] {
    const { m } = sim, now = [`net ${m.nets}`, `whiff ${m.whiffs}`]
    // Before a serve `hitter` is already the server, who has hit nothing yet.
    if (m.phase === PHASE.RALLY) now.push(`hit ${m.hits} ${m.hitter}`)
    const fresh = now.filter(k => !this.known.includes(k))
    this.known.push(...fresh); if (this.known.length > 60) this.known.splice(0, 20)
    return fresh
  }
}
