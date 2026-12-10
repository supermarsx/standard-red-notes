const { readFileSync } = require('node:fs')
const path = require('node:path')

const toolbarCatalog = path.join(__dirname, 'excalidrawToolbarLocales.json')
const canvasCatalog = path.join(__dirname, 'excalidrawCanvasLocales.json')

// Excalidraw 0.18.1 ships separate development and minified production entry points.
// Keep the app in charge of the document language, which also drives the native shells.
const layouts = [
  {
    filter: '    (lang) => percentages_default[lang.code] >= COMPLETION_THRESHOLD',
    locale: 'lang',
    start: 'var setLanguage = async (lang) => {',
    end: '};\nvar getLanguage = () => currentLang;',
    replacement: 'var setLanguage = ',
    names: [
      'currentLang',
      'currentLangData',
      'globImport_locales_json',
      'TEST_LANG_CODE',
      'en_default',
      'editorJotaiStore',
      'editorLangCodeAtom',
    ],
  },
  {
    filter: 'e=>th[e.code]>=VT',
    locale: 'e',
    start: '$s=async e=>{if(bi=e,document.documentElement.dir=',
    end: '},qo=()=>bi',
    replacement: '$s=',
    names: ['bi', 'Ks', 'YT', 'Xs', 'Hd', 'st', 'KE'],
  },
]

module.exports = function excalidrawLocaleLoader(source) {
  const layout = layouts.find(({ start }) => source.includes(start))
  const start = layout ? source.indexOf(layout.start) : -1
  const end = layout ? source.indexOf(layout.end, start) : -1
  const original = source.slice(start, end)

  if (
    !layout ||
    end < 0 ||
    !source.includes(layout.filter) ||
    !original.includes('document.documentElement.dir') ||
    !original.includes('document.documentElement.lang')
  ) {
    throw new Error('Unexpected Excalidraw language code. Review the editor locale integration before upgrading.')
  }

  const [language, messages, load, testCode, english, store, atom] = layout.names
  this?.addDependency?.(toolbarCatalog)
  this?.addDependency?.(canvasCatalog)
  const toolbarCopy = JSON.parse(readFileSync(toolbarCatalog, 'utf8'))
  const supplements = JSON.parse(readFileSync(canvasCatalog, 'utf8'))
  for (const [locale, toolBar] of Object.entries(toolbarCopy)) {
    supplements[locale] = { ...supplements[locale], toolBar }
  }
  const setLanguage = `(() => {
    let request = 0
    const supplements = ${JSON.stringify(supplements)}
    const fillMissingCopy = (copy, supplement) => {
      const merged = { ...copy }
      for (const [key, value] of Object.entries(supplement)) {
        if (typeof value === 'string') {
          if (typeof merged[key] !== 'string' || !merged[key].trim()) merged[key] = value
        } else {
          merged[key] = fillMissingCopy(merged[key], value)
        }
      }
      return merged
    }
    return async (locale) => {
      const currentRequest = ++request
      let copy = {}
      if (!locale.code.startsWith(${testCode})) {
        try {
          copy = await ${load}(\`./locales/\${locale.code}.json\`)
        } catch (error) {
          if (currentRequest !== request) return
          console.error(\`Failed to load language \${locale.code}:\`, error.message)
          copy = ${english}
        }
      }
      if (currentRequest !== request) return
      const supplement = supplements[locale.code]
      if (supplement) copy = fillMissingCopy(copy, supplement)
      ${language} = locale
      ${messages} = copy
      ${store}.set(${atom}, locale.code)
    }
  })()`

  const updated = source.slice(0, start) + layout.replacement + setLanguage + source.slice(end + 1)
  // Both regional catalogs are shipped but excluded by the vendor's completion threshold.
  return updated.replace(
    layout.filter,
    `${layout.filter} || ${layout.locale}.code === "nl-NL" || ${layout.locale}.code === "pt-PT"`,
  )
}
