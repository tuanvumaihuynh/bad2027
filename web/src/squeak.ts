// The squeak of a gum sole on a court mat. Rubber that slides does not glide: it sticks and lets go a few
// thousand times a second, as evenly as its grooves allow. So this is a train of sharp pulses with a pitch and
// all its overtones, never quite regular, which is what tells it from a whistle or a bird.
const TEETH = [1, 0.6, 0.42, 0.26, 0.15, 0.08]   // overtones of one pulse, the pitch itself first

/** Samples between -1 and 1. `turn` is how far the pitch slides on the way, as a share of `hz`. */
export function squeak(rate: number, hz: number, len: number, turn: number, dice = Math.random): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(rate * len)), teeth = TEETH.filter((_, k) => hz * 1.35 * (k + 1) < rate * 0.45)
  let at = 0, chatter = 0, off = 1, force = 1, hiss = 0, top = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, k = t / len
    // It catches a little low, is on pitch within some milliseconds, and leans up or down as the foot turns.
    at += hz * (1 - 0.16 * Math.exp(-t / 0.005) + turn * k) * off / rate
    chatter += (110 + 70 * k) * off / rate
    if (at >= 1) { at -= 1; off = 1 + (dice() - 0.5) * 0.07; force = 0.65 + 0.35 * dice() }   // no two slips alike
    let v = 0
    for (let n = 0; n < teeth.length; n++) v += teeth[n] * Math.sin(2 * Math.PI * (n + 1) * at)
    const white = dice() * 2 - 1, grain = 0.72 + 0.28 * Math.sin(2 * Math.PI * chatter)
    hiss += (white - hiss) * 0.35
    // In within 4 ms, and gone at once when the sole grips.
    const swell = Math.min(1, t / 0.004) * Math.min(1, (len - t) / 0.012) * (1 - 0.35 * k)
    out[i] = (v * force * grain + (white - hiss) * 0.22) * swell
    top = Math.max(top, Math.abs(out[i]))
  }
  return out.map(v => v / top)
}
