// Runs m3-scheme.mjs through Vite (the colour package needs bundler-style resolution).
import { createServer } from 'vite'
const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true }, ssr: { noExternal: ['@material/material-color-utilities'] } })
const mod = await server.ssrLoadModule('/scripts/m3-scheme.ts')
console.log(JSON.stringify({ ...mod.scheme, ...mod.tertiaryFromCyan }, null, 2))
await server.close()
