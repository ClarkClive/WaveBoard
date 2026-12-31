// WaveBoard Studio portable launcher. Uses Node built-ins only.
import { createServer } from 'node:http'
import { readFileSync, realpathSync, statSync, createReadStream } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const host = '127.0.0.1'
const port = Number(process.argv[2] ?? '4178')
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Usage: node start.mjs [port]')
const folder = fileURLToPath(new URL('.', import.meta.url))
const root = realpathSync(join(folder, 'app'))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const assets = new Map()
// Only the files in the distribution manifest are served. Never join a
// request path to the filesystem, list directories or follow symlinks.
for (const name of JSON.parse(readFileSync(join(folder, 'files.json'), 'utf8'))) {
  if (
    typeof name !== 'string' ||
    !name.split('/').every((part) => /^[a-z0-9_][a-z0-9_.-]*$/i.test(part))
  )
    throw Error('Invalid file list. Please extract a fresh copy.')
  const path = join(root, name)
  if (realpathSync(path) !== path || !statSync(path).isFile())
    throw Error('Invalid static asset: ' + name)
  assets.set('/' + name, { path, type: types[extname(name)] ?? 'text/plain; charset=utf-8' })
}
assets.set('/', assets.get('/index.html'))
assets.set('/third-party/', assets.get('/third-party/index.html'))

const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Cache-Control', 'no-store')
  if (req.headers.host !== host + ':' + server.address().port) return res.writeHead(403).end()
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
  const asset = assets.get(req.url.split('?', 1)[0])
  if (!asset) return res.writeHead(404).end()
  res.setHeader('Content-Type', asset.type)
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(asset.path)
  stream.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(500).end()))
  res.on('close', () => stream.destroy())
  stream.pipe(res)
})
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? 'Port in use. Try node start.mjs 4180' : err.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log('WaveBoard Studio  http://' + host + ':' + server.address().port + '/')
  console.log('Press Ctrl+C to stop.')
})
