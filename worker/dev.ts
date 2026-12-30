// Runs the Worker on this machine. Without SFU_APP_ID and SFU_APP_SECRET only the WebSocket path works.
import { Miniflare } from "miniflare"
import { options } from "./local.ts"
import "./build.ts"

const { SFU_APP_ID = "", SFU_APP_SECRET = "", PORT = "8791" } = process.env
const mf = new Miniflare(options({ SFU_APP_ID, SFU_APP_SECRET }, { host: "127.0.0.1", port: +PORT }))
console.log(`rooms on ${await mf.ready}`)
