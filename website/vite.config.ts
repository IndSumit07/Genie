import { defineConfig, type Plugin } from 'vite'
import manifest from './src/release-info.json'
import react from '@vitejs/plugin-react'
import { createReadStream, existsSync, statSync } from 'node:fs'
import path from 'node:path'
// Local preview serves the existing release files without copying 369 MB into the website.
function localDownloads(): Plugin {
  return { name: 'local-genie-downloads', configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const files = [...manifest.artifacts.map(item => item.file), 'SHA256SUMS.txt']
      const name = (req.url || '').split('?')[0].replace(/^\/downloads\//, '')
      if (!req.url?.startsWith('/downloads/') || !files.includes(name)) return next()
      const file = path.resolve(import.meta.dirname, '../release', name)
      if (!existsSync(file)) { res.statusCode = 404; return res.end('Release not available locally.') }
      res.setHeader('Content-Type', name.endsWith('.exe') ? 'application/octet-stream' : 'text/plain')
      res.setHeader('Content-Length', statSync(file).size)
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`)
      if (req.method === 'HEAD') return res.end()
      const stream = createReadStream(file); stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res)
    })
  } }
}
export default defineConfig({ plugins: [react(), localDownloads()], server: { strictPort: true }, build: { sourcemap: false } })
