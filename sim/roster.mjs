import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { play, pct, m } from "./match.mjs"
import { PLAYER_IDS as ids, PLAYERS } from "../web/src/roster.ts"
// Everyone plays everyone; three threads share the games.
const count = Number(process.argv[2] || 18), THREADS = 3
const wins = ids.map(()=>0), points = ids.map(()=>0), total = ids.map(()=>0)
let female = 0, games = 0
if (!isMainThread) for (let i=0; i<ids.length; i++) for (let j=i+1; j<ids.length; j++) for (let k=workerData; k<count; k+=THREADS) {
  const [a,b] = k%2 ? [j,i] : [i,j]
  const w = play(191 + 137*i + 701*j + 3953*k, .5, null, [ids[a], ids[b]]) ? a : b
  wins[w]++
  points[a]+=m.score0
  points[b]+=m.score1
  total[a]+=m.score0+m.score1
  total[b]+=m.score0+m.score1
  if (PLAYERS[ids[i]].sex !== PLAYERS[ids[j]].sex) { games++; if (PLAYERS[ids[w]].sex === "w") female++ }
}
if (!isMainThread) parentPort.postMessage({ wins, points, total, female, games })
else {
  const parts = await Promise.all(Array.from({ length: THREADS }, (_, n) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: n, argv: process.argv.slice(2) }).on("message", ok).on("error", no))))
  for (const p of parts) { ids.forEach((_, i) => { wins[i] += p.wins[i]; points[i] += p.points[i]; total[i] += p.total[i] }); female += p.female; games += p.games }
  ids.forEach((id,i)=>console.log(id, pct(wins[i],count*(ids.length-1)), "points", pct(points[i],total[i])))
  console.log("women vs men",female,games,pct(female,games))
}
