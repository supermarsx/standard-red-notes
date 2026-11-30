import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const e2eDir = dirname(fileURLToPath(import.meta.url))
const site = resolve(e2eDir, '../app/packages/web/dist-demo')
const prefix = '/standard-red-notes/demo/'
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.mjs': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    if (!pathname.startsWith(prefix)) {
      response.writeHead(404).end()
      return
    }
    const resource = pathname.slice(prefix.length)
    const file = resolve(site, resource.endsWith('/') || !resource ? `${resource}index.html` : resource)
    const fromSite = relative(site, file)
    if (fromSite === '..' || fromSite.startsWith(`..${sep}`) || isAbsolute(fromSite)) {
      response.writeHead(404).end()
      return
    }
    const info = await stat(file)
    if (!info.isFile()) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
    })
    createReadStream(file).on('error', () => response.destroy()).pipe(response)
  } catch {
    response.writeHead(404).end()
  }
})

let url = process.env.SRN_DEMO_TEST_URL
if (!url) {
  await new Promise((accept, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', accept)
  })
  url = `http://127.0.0.1:${server.address().port}${prefix}`
}
try {
  const status = await new Promise((accept, reject) => {
    const child = spawn(
      process.execPath,
      ['node_modules/@playwright/test/cli.js', 'test', 'tests/pages-demo.spec.ts', '--project', 'chromium', '--workers=1'],
      { cwd: e2eDir, env: { ...process.env, SRN_DEMO_TEST_URL: url }, stdio: 'inherit' },
    )
    child.once('error', reject)
    child.once('close', (code) => accept(code ?? 1))
  })
  process.exitCode = status
} finally {
  if (server.listening) {
    server.close()
  }
}
