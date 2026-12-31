// Where the camera of a match stands: behind the near player, and further back while a shuttle is up that would leave the picture.
import * as THREE from "three"
import { PHASE, type Body, type MatchState, type PlayerState } from "./sim"

// Over this height at the net, and so much more for every metre nearer the camera, a shuttle draws the view back. At rest the
// picture ends about 0.9 m higher: the camera takes a moment to get going, so it has to start before it is needed.
const EDGE = 4.5, SLOPE = 0.26
// A metre over that edge counts GAIN steps, up to MOST. Each step moves the camera back and its aim up, in metres.
const GAIN = 1.2, MOST = 4, BACK = 1.5, UP = 0.6
const QUICK = 8                     // how fast it goes there, in radians a second, without a jerk or a swing
const DRAG = 9.81 / 6.8 ** 2, H = 1 / 60   // as in shuttle.blood; seconds in a step of the look ahead

/** Steps back that keep the rest of this flight in the picture. It asks only for the shuttle as it is now: a shot that
 * is corrected online or stopped by the net gives a new answer, and one that comes down gives less and less. */
export function room({ y, z, vx, vy, vz }: Body) {
  let over = 0
  for (let n = 0; n < 150; n++) {
    over = Math.max(over, y - EDGE - SLOPE * z)
    if (vy < 0 && y < 3) break
    const k = DRAG * Math.hypot(vx, vy, vz) * H
    y += vy * H; z += vz * H; vx -= k * vx; vy -= 9.81 * H + k * vy; vz -= k * vz
  }
  return Math.min(MOST, GAIN * over)
}

export class View {
  readonly eye = new THREE.Vector3()
  readonly at = new THREE.Vector3()
  private away = 0   // steps back
  private pace = 0

  /** `back` is the extra distance of a narrow window. After a `cut` it starts at rest. */
  aim(dt: number, m: MatchState, s: Body, me: PlayerState, back: number, cut: boolean) {
    if (cut) this.away = this.pace = 0
    const want = m.phase === PHASE.RALLY ? room(s) : 0
    this.pace += ((want - this.away) * QUICK - 2 * this.pace) * QUICK * dt; this.away += this.pace * dt
    this.eye.set(me.x * 0.15, 9.6, 15.3 + me.z * 0.1 + back + BACK * this.away)
    this.at.set(me.x * 0.12 + s.x * 0.03, UP * this.away, 0.5 + me.z * 0.12)
  }
}
