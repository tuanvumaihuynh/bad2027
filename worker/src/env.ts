import type { Lobby } from "./lobby.ts"
import type { Room } from "./room.ts"

export interface Env {
  LOBBY: DurableObjectNamespace<Lobby>
  ROOMS: DurableObjectNamespace<Room>
  CREATE_LIMIT: RateLimit
  JOIN_LIMIT: RateLimit
  MATCH_LIMIT: RateLimit
  ROOMS_OPEN: string
  ROOMS_PER_DAY: string
  ROOM_MINUTES: string
  MATCHES_BASE: string // matches played before the server counted
  ORIGINS: string // pages that may use this, by commas; * stands for part of a host name
  SFU_APP_ID: string
  SFU_APP_SECRET: string
}
