import { build } from "esbuild"

await build({
  entryPoints: [`${import.meta.dirname}/src/index.ts`], outfile: `${import.meta.dirname}/dist/index.js`,
  bundle: true, format: "esm", platform: "neutral", target: "es2024", external: ["cloudflare:*"],
})
