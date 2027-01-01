// Builds the players and keeps them. The slow part, meshing a body, happens in
// workers, and the graphics card compiles each player's paint before they appear.
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { clone } from "three/addons/utils/SkeletonUtils.js"
import { Athlete } from "./athlete"
import { loadBase } from "./heads/moulded/base"
import { shapeOf } from "./kit"
import { stock, type Made } from "./mesh"
import { OUTFITS } from "./outfits"
import { PLAYER_IDS, PLAYERS, type PlayerId, type RacketId } from "./roster"
import type { Stage } from "./stage"

export class Cast {
  private made = new Map<string, Athlete>()
  private meshed = new Map<PlayerId, Promise<void>>()
  private done = new Map<PlayerId, Promise<void>>()
  private dead = new Set<Worker>()   // their script did not load
  private free = [0, 1].map(() => { const w = new Worker(new URL("./mesher.ts", import.meta.url), { type: "module" }); w.onerror = e => { e.preventDefault(); this.dead.add(w) }; return w })
  private waiting: ((w: Worker) => void)[] = []
  /** Called once for each player, as soon as they can be drawn without a stutter. */
  painted = (_: Athlete) => { /* nobody waits */ }
  private constructor(private model: THREE.Object3D, private stage: Stage) {}
  static async load(stage: Stage): Promise<Cast> { const [body] = await Promise.all([new GLTFLoader().loadAsync("/models/athlete.glb"), loadBase()]); return new Cast(body.scene, stage) }

  private mesh(id: PlayerId): Promise<void> {
    let p = this.meshed.get(id)
    if (!p) this.meshed.set(id, p = (async () => {
      const worker = this.free.pop() ?? await new Promise<Worker>(ok => this.waiting.push(ok)), of = shapeOf(OUTFITS[id], PLAYERS[id].hand === "left")
      try {
        if (this.dead.has(worker)) throw new Error("no mesher")
        stock(of, await new Promise<Made>((ok, no) => { worker.onmessage = e => ok(e.data as Made); worker.onerror = e => { e.preventDefault(); this.dead.add(worker); no(e) }; worker.postMessage(of) }))
      } catch { /* the page meshes this body itself when it is needed */ }
      const next = this.waiting.shift()
      if (next) next(worker); else this.free.push(worker)
    })())
    return p
  }
  // Resolves when the player can appear without a stutter.
  ready(id: PlayerId): Promise<void> {
    let p = this.done.get(id)
    if (!p) this.done.set(id, p = this.mesh(id).then(async () => {
      const a = this.get(id, 1, PLAYERS[id].racket), shown = a.root.visible
      a.root.visible = true
      const done = this.stage.renderer.compileAsync(a.root, this.stage.camera, this.stage.scene)
      a.root.visible = shown
      await done
      this.painted(a)
    }))
    return p
  }
  /** Prepares everyone, `first` before the others, and calls `came` after each. */
  async warm(first: PlayerId[], came: () => void) {
    const all = [...new Set([...first, ...PLAYER_IDS])]
    for (const id of all) void this.mesh(id)
    for (const id of all) { await this.ready(id).catch(() => { /* built when they are chosen */ }); came(); await new Promise(ok => setTimeout(ok)) }
  }

  // `facing` 0 is the near side of the court, 1 the far side.
  get(id: PlayerId, facing: 0 | 1, racket: RacketId): Athlete {
    const key = id + facing + racket
    let a = this.made.get(key)
    if (!a) { this.made.set(key, a = new Athlete(clone(this.model), id, facing, racket)); a.root.visible = false; this.stage.scene.add(a.root) }
    return a
  }
  // Shows only the given players.
  show(...on: Athlete[]) { for (const a of this.made.values()) a.root.visible = on.includes(a) }
}
