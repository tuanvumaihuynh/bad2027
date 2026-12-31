import { PHASE, winding, type Sim } from "../sim.ts"

/** Names each hit, net touch and miss once: going back and playing forward again passes it a second time. */
export class Fresh {
  private known: string[] = []
  private most = { nets: 0, whiffs: 0 }
  of(sim: Sim): string[] {
    const { m } = sim, { most } = this, fresh: string[] = []
    if (m.nets > most.nets) { most.nets = m.nets; fresh.push(`net ${m.nets}`) }
    if (m.whiffs > most.whiffs) { most.whiffs = m.whiffs; fresh.push(`whiff ${m.whiffs}`) }
    // Before a serve `hitter` is already the server, who has hit nothing yet.
    const hit = `hit ${m.hits} ${m.hitter}`
    if (m.phase === PHASE.RALLY && !winding(sim.players[1]) && !this.known.includes(hit)) { fresh.push(hit); this.known.push(hit); if (this.known.length > 60) this.known.splice(0, 20) }
    return fresh
  }
}
