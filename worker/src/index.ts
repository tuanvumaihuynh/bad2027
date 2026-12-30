import type { Env } from "./env.ts"
import { CODE } from "./lobby.ts"
import page from "../probe/index.html"
import script from "../dist/probe.txt"

export { Lobby } from "./lobby.ts"
export { Room } from "./room.ts"

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cache-Control": "no-cache",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
}
const file = (body: string, type: string) => new Response(body, { headers: { ...HEADERS, "Content-Type": `${type}; charset=utf-8` } })
const no = (status: number, why: string) => Response.json({ why }, { status, headers: HEADERS })

export default {
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url)
    if (req.method === "GET" && pathname === "/probe") return file(page, "text/html")
    if (req.method === "GET" && pathname === "/probe.js") return file(script, "text/javascript")

    const [, api, code, ...rest] = pathname.split("/")
    if (api !== "rooms" || rest.length) return no(404, "Nothing here")
    if (req.headers.get("Origin") !== origin) return no(403, "Open the page itself")
    const ip = req.headers.get("CF-Connecting-IP") ?? ""

    if (req.method === "POST" && !code) {
      if (!(await env.CREATE_LIMIT.limit({ key: ip })).success) return no(429, "Too many rooms from here. Wait a minute.")
      const room = await env.LOBBY.getByName("lobby", { locationHint: "apac-se" }).book()
      if ("why" in room) return no(503, room.why)
      await env.ROOMS.getByName(room.code, { locationHint: "apac-se" }).open(room.ends)
      return Response.json(room, { headers: HEADERS })
    }
    if (req.method === "GET" && CODE.test(code ?? "") && req.headers.get("Upgrade") === "websocket") {
      if (!(await env.JOIN_LIMIT.limit({ key: ip })).success) return no(429, "Too many tries from here. Wait a minute.")
      return env.ROOMS.getByName(code, { locationHint: "apac-se" }).fetch(req)
    }
    return no(404, "Nothing here")
  },
} satisfies ExportedHandler<Env>
