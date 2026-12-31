// What a browser and its room say to each other as JSON over the WebSocket. Shared with worker/.
// Binary frames are packets of a match; without a data channel the room passes them on unread.
export interface Pick { player: string, racket: string, name?: string }

export const NAME = 16            // letters in a name
/** Makes a name fit to show: one line, with no control marks, invisible letters or stacks of accents. */
export function cleanName(from: unknown): string {
  if (typeof from !== "string") return ""
  const plain = from.slice(0, 200).normalize("NFC").replace(/\s+/g, " ").replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800]/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1")
  // Whole letters, so a cut never leaves half of one. Vietnamese letters are one each after NFC.
  return [...plain.trim()].slice(0, NAME).join("").trim()
}

export const WIRE = 2             // goes up when pages of before and after a change would misunderstand each other's packets
export const POINTS = [11, 21]
export const AWAY_MS = 10000      // how long someone who drops out of a match may take to come back
export const MAX_PACKET = 256
export const MAX_TEXT = 32768
// No retries and no ordering: the next packet repeats the keys of a lost one anyway.
// Cloudflare does not pass this on, so the API calls and both browsers must state the same.
export const DELIVERY = { ordered: false, maxRetransmits: 0 } as const
export const CHANNEL = "match"
export const CODE = /^[A-HJKMNP-Z2-9]{6}$/

/** `e` numbers the attempt to connect, so an answer to an older one is ignored. */
export type ToRoom =
  | { t: "pick", pick: Pick, points: number, ready: boolean }   // the points of seat 0 count
  | { t: "answer", e: number, sdp: string }
  | { t: "up", e: number }        // the peer connection is connected
  | { t: "open", e: number }      // the data channel is open
  | { t: "fail", e: number }      // no way through; the match goes over the WebSocket
  | { t: "done" }                 // the match is over, back to the room

export interface Peer { pick: Pick | null, ready: boolean, here: boolean }
export type ToPlayer =
  | { t: "hello", seat: number, key: string, playing: boolean }
  | { t: "peer", peer: Peer | null, points: number }
  | { t: "offer", e: number, sdp: string }
  | { t: "channel", e: number, id: number }
  | { t: "start", round: number, seed: number, points: number, picks: [Pick, Pick] }
  | { t: "stop" }                 // the other one ended the match or did not come back
  | { t: "over", why: string }    // the room is closed to you
