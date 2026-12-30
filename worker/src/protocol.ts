// What a browser and its room say to each other as JSON over the WebSocket.
// Binary frames are probe packets; the room passes them on without reading them.

export const RUN_MS = 15000 // how long one measurement sends
export const LEAD_MS = 500 // both sides listen this long before anyone sends
export const DRAIN_MS = 1500 // and this long after, for late packets
export const SEND_HZ = 60
export const RUNS = 3 // measurements per room
export const ROOM_MS = 15 * 60000
export const DIAL_MS = 20000 // give up on the SFU after this
export const MAX_PACKET = 256
export const MAX_TEXT = 32768

// No retries and no ordering: a late input is worthless because the next packet repeats it.
// Cloudflare does not pass this on, so the API calls and both browsers must state the same.
export const DELIVERY = { ordered: false, maxRetransmits: 0 } as const
export const CHANNEL = "input"

/** `e` numbers the attempt to connect, so an answer to an older one is ignored. */
export type ToRoom =
  | { t: "answer"; e: number; sdp: string }
  | { t: "up"; e: number } // the peer connection is connected
  | { t: "open"; e: number } // the data channel is open
  | { t: "fail"; e: number; why: string }
  | { t: "run" }
  | { t: "report"; n: number; data: unknown } // about run `n`, handed to the other player as it is

export type ToPlayer =
  | { t: "hello"; seat: number; colo: string; room: string; ends: number }
  | { t: "peer"; colo: string | null }
  | { t: "offer"; e: number; sdp: string }
  | { t: "channel"; e: number; id: number }
  | { t: "path"; sfu: boolean; why: string; left: number } // `left` runs remain
  | { t: "run"; n: number; left: number }
  | { t: "report"; n: number; data: unknown }
  | { t: "over"; why: string }
