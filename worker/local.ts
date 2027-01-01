import { convertV4MiniflareOptions, type V4MiniflareOptions } from "miniflare"

/** The Worker as infra/cloudflare/main.tf sets it up, for a run on this machine. */
export const options = (vars: Record<string, string> = {}, more: Partial<V4MiniflareOptions> = {}) => convertV4MiniflareOptions({
  scriptPath: `${import.meta.dirname}/dist/index.js`,
  modules: true,
  compatibilityDate: "2026-12-01",
  durableObjects: {
    LOBBY: { className: "Lobby", useSQLite: true },
    ROOMS: { className: "Room", useSQLite: true },
  },
  ratelimits: {
    CREATE_LIMIT: { namespace_id: "1", simple: { limit: 5, period: 60 } },
    JOIN_LIMIT: { namespace_id: "2", simple: { limit: 30, period: 60 } },
    MATCH_LIMIT: { namespace_id: "3", simple: { limit: 6, period: 60 } },
  },
  bindings: { ROOMS_OPEN: "30", ROOMS_PER_DAY: "150", ROOM_MINUTES: "90", MATCHES_BASE: "0", ORIGINS: "https://game.test,https://game-*.test,http://127.0.0.1:5199,http://localhost:5199", SFU_APP_ID: "app", SFU_APP_SECRET: "secret", ...vars },
  ...more,
} as V4MiniflareOptions)
