// Runs jobs of a check on threads of their own. A check file calls `pool` with its jobs; on a thread the same
// file finds its job with `jobOf` and answers with `done`. Checks import each other, so a job names its file.
import { availableParallelism } from "node:os"
import { parentPort, Worker, workerData } from "node:worker_threads"
export const jobOf = file => workerData?.file === file ? workerData.job : null
export const done = result => parentPort.postMessage(result)
export async function pool(file, jobs, size = Math.max(1, Math.min(6, availableParallelism() - 3))) {
  const results = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++
      results[i] = await new Promise((ok, no) => new Worker(new URL(file), { workerData: { file, job: jobs[i] }, argv: process.argv.slice(2) }).on("message", ok).on("error", no))
    }
  }))
  return results
}
/** Adds up results with the same shape: numbers are summed, lists joined. */
export const total = all => all.reduce((a, b) => { for (const k in b) a[k] = typeof b[k] === "number" ? (a[k] || 0) + b[k] : Array.isArray(b[k]) ? [...(a[k] || []), ...b[k]] : total([a[k] || {}, b[k]]); return a }, {})
/** The `i`th of `parts` shares of `n` matches: how many, and from which. */
export const part = (n, parts, i) => { const from = Math.floor(i*n/parts); return { from, n: Math.floor((i + 1)*n/parts) - from } }
