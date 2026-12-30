// Link previews need a full address for their picture. Vercel gives the production domain.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "bad2027.vercel.app"

export default {
  plugins: [{ name: "host", transformIndexHtml: html => html.replaceAll("%HOST%", host) }],
}
