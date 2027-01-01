import { CODE } from "../../web/src/net/protocol.ts"
import type { Env } from "./env.ts"

export { Lobby } from "./lobby.ts"
export { Room } from "./room.ts"

/** Whether a page may use this. A * in the list stands for part of a host name, as in previews. */
function welcome(origin: string, list: string) {
  return list.split(",").some(o => new RegExp(`^${o.trim().split("*").map(s => s.replace(/[.\\?+^$()[\]{}|]/g, "\\$&")).join("[a-z0-9-]+")}$`).test(origin))
}

export default {
  async fetch(req, env) {
    const [, api, code, ...rest] = new URL(req.url).pathname.split("/"), origin = req.headers.get("Origin") ?? ""
    const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Cache-Control": "no-store" }
    const no = (status: number, why: string) => Response.json({ why }, { status, headers })
    if (api !== "rooms" && api !== "matches" || rest.length) return new Response("Nothing here", { status: 404 })
    if (!welcome(origin, env.ORIGINS)) return new Response("Not from this page", { status: 403 })
    const ip = req.headers.get("CF-Connecting-IP") ?? "", lobby = env.LOBBY.getByName("lobby", { locationHint: "apac-se" })

    if (api === "matches") {
      const played = req.method === "POST" // one more, or only the total
      if (code || !played && req.method !== "GET") return no(404, "Nothing here")
      // Each kind has its own allowance, so opening the page often costs nobody a match.
      if (!(await env.MATCH_LIMIT.limit({ key: `${req.method} ${ip}` })).success) return no(429, "Too many requests. Wait a minute.")
      return Response.json({ matches: await lobby.matches(played) }, { headers })
    }
    if (req.method === "POST" && !code) {
      if (!(await env.CREATE_LIMIT.limit({ key: ip })).success) return no(429, "You have made many rooms. Wait a minute.")
      const room = await lobby.book()
      if ("why" in room) return no(503, room.why)
      await env.ROOMS.getByName(room.code, { locationHint: "apac-se" }).open(room.code, room.ends)
      return Response.json({ code: room.code }, { headers })
    }
    if (req.method === "GET" && CODE.test(code ?? "") && req.headers.get("Upgrade") === "websocket") {
      if (!(await env.JOIN_LIMIT.limit({ key: ip })).success) return no(429, "Too many tries. Wait a minute.")
      return env.ROOMS.getByName(code, { locationHint: "apac-se" }).fetch(req)
    }
    return no(404, "Nothing here")
  },
} satisfies ExportedHandler<Env>
