import assert from 'node:assert/strict'
import { access, readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import webShell from './localizeWebShell.cjs'

const directory = fileURLToPath(new URL('../dist-demo/', import.meta.url))
const base = '/standard-red-notes/demo/'
const site = new URL(base, 'https://supermarsx.github.io')

async function checkAsset(reference, relativeTo = site) {
  if (reference.startsWith('data:') || reference.startsWith('#')) return
  const url = new URL(reference, relativeTo)
  assert.equal(url.origin, site.origin, `External demo resource: ${reference}`)
  assert.ok(url.pathname.startsWith(base), `Resource escapes the demo directory: ${reference}`)
  const file = decodeURIComponent(url.pathname.slice(base.length)) || 'index.html'
  await access(path.join(directory, file))
}

const html = await readFile(path.join(directory, 'index.html'), 'utf8')
assert.ok(html.includes(`<base href="${base}"`))
assert.ok(html.includes("connect-src 'self' blob:;"))
assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'The demo shell uses only external, bundled scripts')
for (const [, reference] of html.matchAll(/(?:src|href)="([^"]+)"/g)) await checkAsset(reference)

const files = await readdir(directory)
assert.ok(
  files.some((file) => /\.sharedworker\.js$/.test(file)),
  'Missing shared sync worker',
)
assert.ok(
  files.some((file) => /\.worker\.js$/.test(file)),
  'Missing encryption/utility workers',
)
assert.ok(
  files.some((file) => /\.wasm$/.test(file)),
  'Missing libsodium WASM',
)
for (const file of files.filter((file) => file === 'app.css' || file.endsWith('.app.css'))) {
  const css = await readFile(path.join(directory, file), 'utf8')
  for (const [, reference] of css.matchAll(/url\(\s*["']?([^"'()\s]+)["']?\s*\)/g)) {
    await checkAsset(reference, new URL(file, site))
  }
}
const browserMetadata = JSON.parse(
  await readFile(
    new URL('../src/javascripts/Internationalization/Resources/browserMetadata.json', import.meta.url),
    'utf8',
  ),
)
for (const [locale, copy] of Object.entries(browserMetadata)) {
  const entry = webShell.entryFile(locale)
  const file = webShell.manifestFile(locale)
  const localizedHtml = await readFile(path.join(directory, entry), 'utf8')
  assert.ok(localizedHtml.includes(`<html lang="${locale}"`), entry)
  assert.ok(localizedHtml.includes(`rel="manifest" href="${file}"`), entry)
  const manifest = JSON.parse(await readFile(path.join(directory, file), 'utf8'))
  assert.equal(manifest.id, base)
  assert.equal(manifest.scope, base)
  assert.equal(manifest.start_url, base)
  assert.equal(manifest.lang, locale)
  assert.equal(manifest.dir, locale === 'ar' ? 'rtl' : 'ltr')
  assert.equal(manifest.description, copy.demoDescription.replace('{{appName}}', 'Standard Red Notes'))
  assert.equal(manifest.name, copy.demoName.replace('{{appName}}', 'Standard Red Notes'))
  for (const icon of manifest.icons) await checkAsset(icon.src)
}
for (const file of [
  'service-worker.js',
  'sandbox.html',
  'components/assets/org.standardnotes.standard-sheets/dist/index.html',
]) {
  await checkAsset(file)
}
console.log('Verified the demo shell, manifest, bundled stylesheet assets, workers, WASM and Sheets at ' + base)
