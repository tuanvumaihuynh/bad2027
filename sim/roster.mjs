import { play, pct, m } from "./match.mjs"
import { done, jobOf, pool } from "./pool.mjs"
import { PLAYER_IDS as ids, PLAYERS } from "../web/src/roster.ts"
// Everyone plays everyone; the threads share the games.
const count = Number(process.argv[2] || 18), THREADS = 6, job = jobOf(import.meta.url)
const wins = ids.map(()=>0), points = ids.map(()=>0), total = ids.map(()=>0)
let female = 0, games = 0
if (job) for (let i=0; i<ids.length; i++) for (let j=i+1; j<ids.length; j++) for (let k=job-1; k<count; k+=THREADS) {
  const [a,b] = k%2 ? [j,i] : [i,j]
  const w = play(191 + 137*i + 701*j + 3953*k, 1, null, [ids[a], ids[b]]) ? a : b
  wins[w]++
  points[a]+=m.score0
  points[b]+=m.score1
  total[a]+=m.score0+m.score1
  total[b]+=m.score0+m.score1
  if (PLAYERS[ids[i]].sex !== PLAYERS[ids[j]].sex) { games++; if (PLAYERS[ids[w]].sex === "w") female++ }
}
if (job) done({ wins, points, total, female, games })
else {
  for (const p of await pool(import.meta.url, Array.from({ length: THREADS }, (_, n) => n + 1))) { ids.forEach((_, i) => { wins[i] += p.wins[i]; points[i] += p.points[i]; total[i] += p.total[i] }); female += p.female; games += p.games }
  ids.forEach((id,i)=>console.log(id, pct(wins[i],count*(ids.length-1)), "points", pct(points[i],total[i])))
  console.log("women vs men",female,games,pct(female,games))
}
