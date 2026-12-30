// Bundles the probe page's script first, then the Worker that serves it, into dist/index.js.
import { build } from "esbuild"

const root = import.meta.dirname
await build({
  entryPoints: [`${root}/probe/main.ts`], outfile: `${root}/dist/probe.txt`,
  bundle: true, minify: true, format: "iife", target: "es2023",
})
await build({
  entryPoints: [`${root}/src/index.ts`], outfile: `${root}/dist/index.js`,
  bundle: true, format: "esm", platform: "neutral", target: "es2024",
  external: ["cloudflare:*"], loader: { ".html": "text", ".txt": "text" },
})
