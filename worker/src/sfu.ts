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

  private fetch(method: "POST" | "PUT", path: string, body?: unknown) {
    return fetch(`${API}/${this.env.SFU_APP_ID}/sessions/${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.env.SFU_APP_SECRET}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
  }

  private async call(method: "POST" | "PUT", path: string, body?: unknown): Promise<Reply> {
    const res = await this.fetch(method, path, body)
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

  /** One channel carries both ways: whoever publishes it, the other subscribes and may reply. */
  publish(session: string) { return this.add(session, { location: "local" }) }
  subscribe(session: string, to: string) { return this.add(session, { location: "remote", sessionId: to, canReply: true }) }

  /** Browsers could keep talking after their room is gone, and that traffic is ours to pay for.
   *  False means try again. A refusal means the channel or its session is already gone. */
  async close(session: string, id: number) {
    try {
      const { status } = await this.fetch("PUT", `${session}/datachannels/close`, { dataChannels: [{ id }] })
      return status < 500 && status !== 429
    } catch { return false }
  }

  private async add(session: string, channel: object) {
    const { dataChannels } = await this.call("POST", `${session}/datachannels/new`, {
      dataChannels: [{ dataChannelName: CHANNEL, ...DELIVERY, ...channel }],
    })
    const id = dataChannels?.[0]?.id
    if (id === undefined) throw new Error("SFU channel: no id")
    return id
  }
}
