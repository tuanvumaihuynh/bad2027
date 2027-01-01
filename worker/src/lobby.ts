import { DurableObject } from "cloudflare:workers"
import type { Env } from "./env.ts"

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789" // nothing that reads like another

export function newCode() {
  let code = ""
  while (code.length < 6) {
    const [n] = crypto.getRandomValues(new Uint8Array(1))
    if (n < 248) code += LETTERS[n % 31] // 248 = 8 * 31, so every letter is as likely
  }
  return code
}

interface Book { day: string; made: number; open: Record<string, number> }

/** The one object that counts: rooms, so strangers cannot use up the account's allowance, and matches played. */
export class Lobby extends DurableObject<Env> {
  book(): { code: string; ends: number } | { why: string } {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10) // allowances reset at 00:00 UTC
    const old = this.ctx.storage.kv.get<Book>("book")
    const open = Object.fromEntries(Object.entries(old?.open ?? {}).filter(([, ends]) => ends > now))
    const made = old?.day === day ? old.made : 0
    if (made >= +this.env.ROOMS_PER_DAY) return { why: "No rooms left today. They reset at 00:00 UTC." }
    if (Object.keys(open).length >= +this.env.ROOMS_OPEN) return { why: "All rooms are in use. Try again in a few minutes." }
    let code = newCode()
    while (open[code]) code = newCode()
    const ends = now + +this.env.ROOM_MINUTES * 60000
    open[code] = ends
    this.ctx.storage.kv.put("book", { day, made: made + 1, open } satisfies Book)
    return { code, ends }
  }

  /** A room that closes early makes place for another. */
  free(code: string) {
    const book = this.ctx.storage.kv.get<Book>("book")
    if (!book) return
    delete book.open[code]
    this.ctx.storage.kv.put("book", book)
  }

  /** How many matches have been played, with the one that is over now if `played`. Nothing else is kept of it. */
  matches(played: boolean) {
    const { kv } = this.ctx.storage, counted = (kv.get<number>("matches") ?? 0) + Number(played)
    if (played) kv.put("matches", counted)
    return +this.env.MATCHES_BASE + counted
  }
}
