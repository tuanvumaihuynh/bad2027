import type { Env } from "./env.ts"
import { CHANNEL, DELIVERY } from "./protocol.ts"

const API = "https://rtc.live.cloudflare.com/v1/apps"

interface Reply {
  errorCode?: string
  sessionId?: string
  sessionDescription?: { type: string; sdp: string }
  dataChannels?: { id?: number; errorCode?: string }[]
}

/** The few Realtime SFU calls a room needs. Its secret never leaves the Worker. */
export class Sfu {
  constructor(private env: Env) {}

  private async call(method: "POST" | "PUT", path: string, body?: unknown): Promise<Reply> {
    const res = await fetch(`${API}/${this.env.SFU_APP_ID}/sessions/${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.env.SFU_APP_SECRET}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    const reply = await res.json<Reply>().catch((): Reply => ({}))
    const code = reply.errorCode ?? reply.dataChannels?.find(c => c.errorCode)?.errorCode
    if (!res.ok || code) throw new Error(`SFU ${path.split("/").slice(1).join("/") || path}: ${code ?? res.status}`)
    return reply
  }

  /** Opens a session and asks for data transport. The browser must answer the offer. */
  async dial() {
    const { sessionId } = await this.call("POST", "new")
    if (!sessionId) throw new Error("SFU new: no session")
    const { sessionDescription } = await this.call("POST", `${sessionId}/datachannels/establish`, {
      dataChannel: { location: "remote", dataChannelName: "server-events" },
    })
    if (sessionDescription?.type !== "offer") throw new Error("SFU establish: no offer")
    return { session: sessionId, sdp: sessionDescription.sdp }
  }

  answer(session: string, sdp: string) {
    return this.call("PUT", `${session}/renegotiate`, { sessionDescription: { type: "answer", sdp } })
  }

  /** One channel carries both ways: `from` publishes it and `to` may reply on it. */
  async join(from: string, to: string): Promise<[number, number]> {
    const add = async (session: string, channel: object) => {
      const { dataChannels } = await this.call("POST", `${session}/datachannels/new`, {
        dataChannels: [{ dataChannelName: CHANNEL, ...DELIVERY, ...channel }],
      })
      const id = dataChannels?.[0]?.id
      if (id === undefined) throw new Error("SFU channel: no id")
      return id
    }
    const mine = await add(from, { location: "local" })
    return [mine, await add(to, { location: "remote", sessionId: from, canReply: true })]
  }
}
