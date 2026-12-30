import { CHANNEL, DELIVERY, type ToPlayer, type ToRoom } from "../src/protocol.ts"

export type Way = "sfu" | "ws"

/** A browser's side of a room: the WebSocket to it, and the data channel it sets up through the SFU. */
export class Link {
  private ws: WebSocket
  private pc?: RTCPeerConnection
  private channel?: RTCDataChannel

  constructor(code: string, private on: { message(m: ToPlayer): void; packet(way: Way, data: ArrayBuffer): void; close(): void }) {
    this.ws = new WebSocket(`${location.origin.replace("http", "ws")}/rooms/${code}`)
    this.ws.binaryType = "arraybuffer"
    this.ws.onmessage = ev => {
      if (typeof ev.data !== "string") return on.packet("ws", ev.data)
      const msg = JSON.parse(ev.data) as ToPlayer
      if (msg.t === "offer") this.answer(msg.e, msg.sdp).catch(err => this.say({ t: "fail", e: msg.e, why: String(err) }))
      else if (msg.t === "channel") this.join(msg.e, msg.id)
      on.message(msg)
    }
    this.ws.onclose = () => { this.hangUp(); on.close() }
  }

  say(msg: ToRoom) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg)) }

  send(way: Way, data: ArrayBuffer) {
    if (way === "ws") { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(data) }
    else if (this.channel?.readyState === "open") this.channel.send(data)
  }

  hangUp() {
    this.pc?.close()
    this.pc = this.channel = undefined
  }

  /** How the browser reaches the SFU, such as "udp, srflx". Never includes an address. */
  async route() {
    const stats = [...(await this.pc?.getStats().catch(() => undefined) ?? new Map()).values()]
    const pair = stats.find(s => s.type === "candidate-pair" && s.nominated && s.state === "succeeded")
    const local = stats.find(s => s.id === pair?.localCandidateId)
    return local ? `${local.protocol}, ${local.candidateType}` : "unknown"
  }

  private async answer(e: number, sdp: string) {
    this.hangUp()
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] })
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") this.say({ t: "up", e })
      if (pc.connectionState === "failed") this.say({ t: "fail", e, why: "No UDP route to Cloudflare. A firewall may block it." })
    }
    await pc.setRemoteDescription({ type: "offer", sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    // The SFU takes the answer once, so wait for the addresses, but not for a dead STUN server.
    if (pc.iceGatheringState !== "complete") await new Promise<void>(done => {
      setTimeout(done, 2000)
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") done() }
    })
    if (pc === this.pc) this.say({ t: "answer", e, sdp: pc.localDescription!.sdp })
  }

  private join(e: number, id: number) {
    const channel = this.channel = this.pc?.createDataChannel(CHANNEL, { negotiated: true, id, ...DELIVERY })
    if (!channel) return
    channel.binaryType = "arraybuffer"
    channel.onmessage = ev => this.on.packet("sfu", ev.data)
    channel.onopen = () => this.say({ t: "open", e })
  }
}
