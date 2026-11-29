import { readdir, readFile, stat, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// Deploy builds start with a clean dist. Only compress the top-level webpack
// bundles. index.html is rewritten at startup to match the instance's settings.
const directory = process.argv[2] ?? fileURLToPath(new URL('../dist/', import.meta.url))
const entries = await readdir(directory, { withFileTypes: true })
let count = 0
let originalBytes = 0
let compressedBytes = 0
for (const entry of entries) {
  if (!entry.isFile() || !/\.(?:js|css|wasm)$/.test(entry.name)) continue
  const filename = path.join(directory, entry.name)
  const { mtime, size } = await stat(filename)
  if (size < 1024) continue
  const compressed = gzipSync(await readFile(filename), { level: 6 })
  if (compressed.length >= size) continue
  await writeFile(filename + '.gz', compressed)
  await utimes(filename + '.gz', mtime, mtime)
  originalBytes += size
  compressedBytes += compressed.length
  count++
}
console.log(`Precompressed ${count} web bundles from ${originalBytes} to ${compressedBytes} bytes.`)
