const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { runInNewContext } = require('node:vm')
const metadata = require('../src/javascripts/Internationalization/Resources/browserMetadata.json')
const offlineCopy = require('../src/javascripts/Internationalization/Resources/sandboxOffline.json')
const { entryFile, localizeServiceWorker, localizeWebShell, manifestFile } = require('./localizeWebShell.cjs')

const source = (demo) =>
  readFileSync(path.join(__dirname, demo ? '../src/static-demo/index.html' : '../src/index.html'), 'utf8')
const scripts = (html) =>
  Array.from(html.replace(/<!--[^]*?-->/g, '').matchAll(/<script\b[^>]*>[^]*?<\/script>/g), (match) => match[0])

for (const demo of [false, true]) {
  test(`emits crawlable ${demo ? 'demo' : 'app'} previews in each supported language with identical scripts`, () => {
    const template = source(demo)
    for (const [locale, copy] of Object.entries(metadata)) {
      const shell = localizeWebShell(template, locale, demo)
      const filename = entryFile(locale)
      assert.ok(shell.includes(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`), locale)
      assert.equal(shell.includes(`data-entry-locale="${locale}"`), locale !== 'en-US', locale)
      assert.ok(shell.includes(`rel="canonical" href="${locale === 'en-US' ? './' : filename}"`), locale)
      const linkedLocales = [...shell.matchAll(/hreflang="([^"]+)"/g)].map(([, code]) => code)
      assert.deepEqual(linkedLocales, ['x-default', ...Object.keys(metadata)], locale)
      const manifest = shell.match(/<link\b[^>]*data-localized-manifest[^>]*>/)?.[0]
      assert.ok(manifest?.includes(`href="${manifestFile(locale)}"`), locale)
      const tags = [...shell.matchAll(/<meta\b[^>]*property="og:(title|description)"[^>]*>/g)]
      const description = demo ? copy.demoDescription.replace('{{appName}}', 'Standard Red Notes') : copy.description
      const socialTitle = (demo ? copy.demoName : copy.socialTitle).replace('{{appName}}', 'Standard Red Notes')
      assert.ok(tags.find(([, key]) => key === 'description')?.[0].includes(description), locale)
      assert.ok(tags.find(([, key]) => key === 'title')?.[0].includes(socialTitle), locale)
      assert.deepEqual(scripts(shell), scripts(template), locale)
    }
  })
}

test('the offline demo runner shares one cached document across supported languages', async () => {
  assert.deepEqual(Object.keys(offlineCopy).sort(), Object.keys(metadata).sort())
  const scope = 'https://example.test/standard-red-notes/demo/'
  const listeners = new Map()
  const runnerUrl = scope + 'sandbox.html'
  let cached
  runInNewContext(
    localizeServiceWorker(readFileSync(path.join(__dirname, '../src/static-demo/service-worker.js'), 'utf8')),
    {
      URL,
      Response,
      self: {
        registration: { scope },
        addEventListener: (name, callback) => listeners.set(name, callback),
      },
      caches: {
        open: async () => ({
          match(key) {
            assert.equal(key, runnerUrl)
            return cached
          },
        }),
      },
      fetch: async () => {
        throw new Error('offline')
      },
    },
  )

  function navigate(url) {
    let response
    listeners.get('fetch')({
      request: { url, method: 'GET', headers: new Headers() },
      respondWith: (value) => {
        response = value
      },
    })
    return response
  }

  for (const [locale, message] of Object.entries(offlineCopy)) {
    const response = await navigate(`${runnerUrl}?lang=${locale}`)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Content-Language'), locale)
    assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'none'; sandbox")
    assert.equal(await response.text(), message)
  }

  assert.equal(navigate(runnerUrl + '?lang=constructor'), undefined)
  assert.equal(navigate(scope + 'index.html?lang=fr'), undefined)
  cached = new Response('cached runner')
  assert.equal(await navigate(runnerUrl + '?lang=ar'), cached)
})
