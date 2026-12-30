import type { Lobby } from "./lobby.ts"
import type { Room } from "./room.ts"

export interface Env {
  LOBBY: DurableObjectNamespace<Lobby>
  ROOMS: DurableObjectNamespace<Room>
  CREATE_LIMIT: RateLimit
  JOIN_LIMIT: RateLimit
  ROOMS_OPEN: string
  ROOMS_PER_DAY: string
  ROOM_MINUTES: string
  SFU_APP_ID: string
  SFU_APP_SECRET: string
}
