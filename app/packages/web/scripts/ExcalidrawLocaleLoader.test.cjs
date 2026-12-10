const { readdirSync, readFileSync } = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { runInNewContext } = require('node:vm')
const assert = require('node:assert/strict')
const test = require('node:test')
const load = require('./ExcalidrawLocaleLoader.cjs')
const toolbarCopy = require('./excalidrawToolbarLocales.json')
const canvasCopy = require('./excalidrawCanvasLocales.json')

const dist = path.resolve(path.dirname(require.resolve('@excalidraw/excalidraw')), '..')

for (const mode of ['dev', 'prod']) {
  test(`keeps the web document and the latest drawing locale in charge in ${mode}`, async () => {
    const source = readFileSync(path.join(dist, mode, 'index.js'), 'utf8')
    const transformed = load(source)
    assert.doesNotMatch(transformed, /document\.documentElement\.(dir|lang)\s*=/)
    assert.match(transformed, /code === "nl-NL" \|\| [a-z]+\.code === "pt-PT"/)

    const isDev = mode === 'dev'
    const setter = isDev ? /var setLanguage = (.*?);\nvar getLanguage/s : /,\$s=(.*?),qo=\(\)=>bi/s
    const declaration = transformed.match(setter)?.[1]
    assert.ok(declaration, 'could not find the patched language setter')

    const jobs = new Map()
    const loadCopy = (request) => new Promise((resolve) => jobs.set(request, resolve))
    const updates = []
    const store = { set: (_key, value) => updates.push(value) }
    const context = isDev
      ? {
          currentLang: null,
          currentLangData: null,
          TEST_LANG_CODE: '__test__',
          en_default: {},
          globImport_locales_json: loadCopy,
          editorJotaiStore: store,
          editorLangCodeAtom: Symbol(),
        }
      : { bi: null, Ks: null, Xs: '__test__', Hd: {}, YT: loadCopy, st: store, KE: Symbol() }
    const setLanguage = runInNewContext(declaration, context)

    const earlier = setLanguage({ code: 'fr-FR' })
    const latest = setLanguage({ code: 'ar-SA', rtl: true })
    const arabic = {
      shape: 'شكل',
      toolBar: { magicframe: 'شيفرة', mermaidToExcalidraw: '' },
      buttons: { close: 'إغلاق' },
      commandPalette: { shortcuts: { close: 'أغلق' }, search: {} },
    }
    jobs.get('./locales/ar-SA.json')(arabic)
    await latest
    jobs.get('./locales/fr-FR.json')({ shape: 'Forme' })
    await earlier

    assert.deepEqual(updates, ['ar-SA'])
    assert.equal((isDev ? context.currentLang : context.bi).code, 'ar-SA')
    const messages = isDev ? context.currentLangData : context.Ks
    assert.equal(messages.shape, 'شكل')
    assert.equal(messages.toolBar.magicframe, 'شيفرة')
    assert.equal(messages.toolBar.mermaidToExcalidraw, 'تحويل Mermaid إلى Excalidraw')
    assert.equal(messages.buttons.close, 'إغلاق')
    assert.equal(messages.buttons.copyLink, 'نسخ الرابط')
    assert.match(messages.hints.arrowTool, /\{\{arrowShortcut\}\}/)
    assert.equal(arabic.buttons.copyLink, undefined)
    assert.equal(messages.commandPalette.shortcuts.close, 'أغلق')
    assert.equal(messages.commandPalette.search.placeholder, 'ابحث في القوائم والأوامر')
    assert.equal(arabic.commandPalette.search.placeholder, undefined)
  })
}

for (const mode of ['dev', 'prod']) {
  test(`fills every gap in the supported drawing catalogs in ${mode}`, async () => {
    const locales = [
      'ar-SA',
      'de-DE',
      'es-ES',
      'fr-FR',
      'it-IT',
      'ja-JP',
      'ko-KR',
      'nl-NL',
      'pl-PL',
      'pt-BR',
      'pt-PT',
      'ru-RU',
      'tr-TR',
      'uk-UA',
      'zh-CN',
    ]
    const folder = path.join(dist, mode, 'locales')
    const files = readdirSync(folder)
    const readLocale = async (code) => {
      const filename = files.find((file) => file.startsWith(`${code}-`) && file.endsWith('.js'))
      assert.ok(filename, `missing bundled locale ${code}`)
      return (await import(pathToFileURL(path.join(folder, filename)))).default
    }
    const english = await readLocale('en')
    const textEntries = (copy, prefix = '') =>
      Object.entries(copy).flatMap(([key, value]) => {
        const path = prefix ? `${prefix}.${key}` : key
        return typeof value === 'string' ? [[path, value]] : textEntries(value, path)
      })
    const textFor = (copy, path) => path.split('.').reduce((value, key) => value?.[key], copy)
    const keys = textEntries(english)
      .filter(([, label]) => label.trim())
      .map(([path]) => path)
    const placeholders = (label) =>
      (
        label.match(
          /\{\{[^}]+\}\}|CtrlOrCmd|dom\.events\.asyncClipboard\.clipboardItem|about:config|<\/?[a-zA-Z]+>/g,
        ) ?? []
      ).sort()
    for (const locale of locales) {
      const copy = await readLocale(locale)
      const supplement = { ...canvasCopy[locale], toolBar: toolbarCopy[locale] ?? {} }
      const expected = keys.filter((path) => !textFor(copy, path)?.trim())
      const actual = textEntries(supplement).map(([path]) => path)
      assert.deepEqual(actual.sort(), expected.sort(), locale)
      for (const path of expected) {
        const label = textFor(supplement, path)
        assert.ok(label.trim(), `${locale}/${path}`)
        assert.deepEqual(placeholders(label), placeholders(textFor(english, path)), `${locale}/${path}`)
      }
    }
  })
}
