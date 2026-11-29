import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { cleanThemeCss } from './standard-sheets-patch/cleanThemeCss.mjs'
import { doesDirExist, emptyExistingDir, ensureDirExists, copyFileOrDir } from '../../../scripts/ScriptUtils.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const components = {
  '@standardnotes/authenticator': 'org.standardnotes.token-vault',
  '@standardnotes/bold-editor': 'org.standardnotes.bold-editor',
  '@standardnotes/classic-code-editor': 'org.standardnotes.code-editor',
  '@standardnotes/markdown-basic': 'org.standardnotes.simple-markdown-editor',
  '@standardnotes/markdown-hybrid': 'org.standardnotes.advanced-markdown-editor',
  '@standardnotes/markdown-math': 'org.standardnotes.fancy-markdown-editor',
  '@standardnotes/markdown-minimal': 'org.standardnotes.minimal-markdown-editor',
  '@standardnotes/markdown-visual': 'org.standardnotes.markdown-visual-editor',
  '@standardnotes/rich-text': 'org.standardnotes.plus-editor',
  '@standardnotes/simple-task-editor': 'org.standardnotes.simple-task-editor',
  '@standardnotes/spreadsheets': 'org.standardnotes.standard-sheets',
}

const BasePath = path.join(__dirname, '../../../node_modules')

const FilesToCopy = ['index.html', 'dist', 'build', 'package.json']

const copyComponentAssets = async (srcComponentPath, destination, exludedFilesGlob) => {
  if (!doesDirExist(srcComponentPath)) {
    return false
  }

  emptyExistingDir(destination)
  ensureDirExists(destination)

  for (const file of FilesToCopy) {
    const srcFilePath = path.join(srcComponentPath, file)
    if (!fs.existsSync(srcFilePath)) {
      continue
    }

    const targetFilePath = path.join(destination, file)
    copyFileOrDir(srcFilePath, targetFilePath, exludedFilesGlob)
  }

  return true
}

for (const packageName of Object.keys(components)) {
  const identifier = components[packageName]
  const packagePath = `${BasePath}/${packageName}`

  const assetsPath = `src/components/assets/${identifier}`
  fs.mkdirSync(assetsPath, { recursive: true })

  await copyComponentAssets(packagePath, assetsPath, '**/package.json')
}

// Standard Red Notes: re-apply the region-aware date patch to the freshly-extracted
// standard-sheets (Kendo) spreadsheet. copyComponentAssets empties the dir on every build,
// so the locale snippet + Kendo culture files (kept tracked under scripts/standard-sheets-patch,
// which is never wiped) must be injected HERE, after extraction, to survive each build.
const patchStandardSheets = () => {
  const sheetsDist = 'src/components/assets/org.standardnotes.standard-sheets/dist'
  const indexPath = path.join(sheetsDist, 'index.html')
  const patchDir = path.join(__dirname, 'standard-sheets-patch')
  if (!fs.existsSync(indexPath) || !fs.existsSync(patchDir)) {
    return
  }

  for (const file of ['examples-offline.css', 'kendo.common-fiori.min.css', 'kendo.fiori.min.css']) {
    const stylesheet = path.join(sheetsDist, 'vendor/styles', file)
    fs.writeFileSync(stylesheet, cleanThemeCss(fs.readFileSync(stylesheet, 'utf8')))
  }

  let html = fs.readFileSync(indexPath, 'utf8')
  const bundlePath = path.join(sheetsDist, 'dist.js')
  let bundle = fs.readFileSync(bundlePath, 'utf8')
  if (!bundle.includes('srnSpreadsheetImages.install')) {
    // The upstream React class is private to its precompiled bundle. Keep the
    // integration anchors pinned to its two lifecycle calls on package upgrades.
    const mount = 't.connectToBridge(),t.numRows=75'
    const rebuild = 'e.getSpreadsheet().fromJSON(e.getJSON()),e.onChange()'
    if (!bundle.includes(mount) || !bundle.includes(rebuild)) {
      throw new Error('Spreadsheet component save/resize integration changed')
    }
    bundle = bundle.replace(mount, 'window.srnSpreadsheetImages.install(t),' + mount)
    fs.writeFileSync(bundlePath, bundle.replace(rebuild, 'window.srnSpreadsheetImages.resize(e)'))
  }
  const imageScript = '<script src="./workbook-images.js"></script>'
  if (!html.includes(imageScript)) {
    const marker = '<script type="text/javascript" src="dist.js"></script>'
    if (!html.includes(marker)) {
      throw new Error('Spreadsheet component entrypoint changed')
    }
    html = html.replace(marker, imageScript + '\n    ' + marker)
    fs.writeFileSync(indexPath, html)
  }
  fs.copyFileSync(path.join(patchDir, 'workbook-images.js'), path.join(sheetsDist, 'workbook-images.js'))
  if (!html.includes('__snSheetsCulture')) {
    const snippet = fs.readFileSync(path.join(patchDir, 'locale-snippet.html'), 'utf8')
    const marker = '<script src="./vendor/js/kendo.spreadsheet.min.js"></script>'
    if (html.includes(marker)) {
      html = html.replace(marker, `${marker}\n${snippet}`)
      fs.writeFileSync(indexPath, html)
    }
  }

  // Standard Red Notes: inject the external-clipboard paste fix (forum#3393).
  // Installs a capture-phase paste handler (added after the spreadsheet boots) that
  // writes Excel/Sheets/Gnumeric clipboard grids into the active sheet via the Kendo
  // API, auto-sizing the range from the active cell and bypassing Kendo's size check.
  if (!html.includes('onPasteCapture')) {
    const pasteSnippet = fs.readFileSync(path.join(patchDir, 'paste-snippet.html'), 'utf8')
    const distMarker = '<script type="text/javascript" src="dist.js"></script>'
    if (html.includes(distMarker)) {
      html = html.replace(distMarker, `${distMarker}\n${pasteSnippet}`)
      fs.writeFileSync(indexPath, html)
    }
  }

  const culturesSrc = path.join(patchDir, 'cultures')
  if (fs.existsSync(culturesSrc)) {
    const culturesDest = path.join(sheetsDist, 'vendor/js/cultures')
    ensureDirExists(culturesDest)
    for (const file of fs.readdirSync(culturesSrc)) {
      fs.copyFileSync(path.join(culturesSrc, file), path.join(culturesDest, file))
    }
  }
}

patchStandardSheets()
