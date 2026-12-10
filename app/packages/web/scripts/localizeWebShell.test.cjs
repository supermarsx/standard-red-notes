const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const metadata = require('../src/javascripts/Internationalization/Resources/browserMetadata.json')
const { entryFile, localizeWebShell, manifestFile } = require('./localizeWebShell.cjs')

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
