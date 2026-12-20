import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { localizeVendorMessages } from './localizeVendorMessages.mjs'
import { readSheetCultures } from './readSheetCultures.mjs'

const script = readFileSync(new URL('./workbook-images.js', import.meta.url), 'utf8')
const localeScript = readFileSync(new URL('./locale-snippet.html', import.meta.url), 'utf8').match(
  /<script>([\s\S]*?)<\/script>/,
)[1]

function openWorkbook(t) {
  const require = createRequire(import.meta.url)
  const { JSDOM, VirtualConsole } = createRequire(require.resolve('jest-environment-jsdom/package.json'))('jsdom')
  const vendor = path.join(path.dirname(require.resolve('@standardnotes/spreadsheets/package.json')), 'dist/vendor/js')
  const dom = new JSDOM('<div id="spreadsheet"></div>', {
    runScripts: 'outside-only',
    url: 'http://localhost/sheets/#srn-sheets-locale=fr',
    virtualConsole: new VirtualConsole(),
  })
  const { window } = dom
  Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
    get() {
      return this.textContent
    },
    set(value) {
      this.textContent = value
    },
  })

  t.after(() => window.close())
  for (const name of ['jquery.min.js', 'jszip.min.js']) {
    window.eval(readFileSync(path.join(vendor, name), 'utf8'))
  }
  window.eval(localizeVendorMessages(readFileSync(path.join(vendor, 'kendo.spreadsheet.min.js'), 'utf8')))
  window.eval(readSheetCultures())
  window.eval(readFileSync(new URL('./interface-language.js', import.meta.url), 'utf8'))
  const widget = window.$('#spreadsheet').kendoSpreadsheet({ rows: 5, columns: 5 }).getKendoSpreadsheet()
  const sheet = widget.activeSheet()
  return { window, widget, sheet }
}

test('changing the sheet language relabels mounted controls without editing the workbook', (t) => {
  const { window, widget, sheet } = openWorkbook(t)
  assert.equal(window.kendo.culture().name, 'fr-FR')
  assert.equal(sheet.name(), 'Feuille1')
  sheet.range('A1').value('Header')
  sheet.range('A2').value('All')
  sheet.range('C2').value(46022).format('m/d/yyyy')
  sheet.range('A1:B3').filter(true)
  sheet.range('A2').select()
  const selected = sheet.selection()._ref.toString()
  const format = window.$('.k-spreadsheet-toolbar [data-tool="format"]').first().data('format').dropDownList
  const filter = widget._view.createFilterMenu(0).element[0]
  const operator = window.$(filter).find('.k-spreadsheet-condition-filter select').data('kendoDropDownList')
  const firstFormat = () => format.ul[0].querySelector('[role="option"]').textContent
  const choices = () =>
    format.dataSource
      .data()
      .toJSON()
      .filter(({ preset }) => !['date', 'time', 'dateTime'].includes(preset))
      .map(({ preset, format, popup }) => ({ preset, format, popup }))
  const optionFor = (preset) => format.dataSource.data().find((item) => item.preset === preset)
  const originalChoices = choices()
  assert.equal(firstFormat(), 'Automatique')
  assert.equal(optionFor('date').format, 'dd/mm/yyyy')
  assert.equal(optionFor('date').sample, '21/04/2012')

  const border = window.document.querySelector('[data-border-type="allBorders"]')
  const colourButton = window.document.querySelector('.k-custom-color')
  const picker = window.document.querySelector('.k-flatcolorpicker')
  const colourWindow = window.$(picker.closest('.k-window-content')).data('kendoWindow')
  const colourPicker = window.$(picker).data('kendoFlatColorPicker')
  const hue = picker.querySelector('.k-hue-slider [role="slider"]')
  const hex = picker.querySelector('input.k-color-value')
  assert.equal(border.getAttribute('aria-label'), 'Toutes les bordures')
  assert.equal(hue.getAttribute('aria-label'), 'Teinte')
  assert.equal(hex.getAttribute('aria-label'), 'Code hexadécimal de la couleur')
  colourButton.click()
  assert.equal(colourWindow.title(), 'Couleur personnalisée…')
  colourPicker.value('#123456')
  const chosenColour = colourPicker.value()

  // The pinned widget used the rendered English text to find the toolbar.
  // Exercise both the F10 path and the forward Tab from the translated Redo.
  for (const [target, keyCode] of [
    [widget.element[0], 121],
    [widget.element[0].querySelector('[data-action="redo"]'), 9],
  ]) {
    target.setAttribute('tabindex', '0')
    target.focus()
    const event = new window.KeyboardEvent('keydown', { keyCode, bubbles: true, cancelable: true })
    assert.equal(target.dispatchEvent(event), false)
  }

  window.document.querySelector('button[title="Exporter…"]').click()
  const exportDialog = widget._view._dialogs.at(-1)
  const settings = exportDialog.viewModel
  settings.set('name', 'My report')
  settings.set('extension', '.pdf')
  settings.set('pdf.area', 'selection')
  const exportWindow = exportDialog.dialog()
  const exportPanel = exportWindow.element[0]
  const firstExportLabel = () => exportPanel.querySelector('.k-edit-label label').textContent
  const fileFormat = window.$(exportPanel).find('select.k-file-format').first().data('kendoDropDownList')
  assert.equal(firstExportLabel(), 'Nom du fichier:')
  const validationDialog = widget._view.openDialog('validation')
  const rule = validationDialog.viewModel
  rule.set('criterion', 'number')
  rule.set('comparer', 'between')
  rule.set('from', 10)
  rule.set('to', 20)
  rule.set('type', 'warning')
  assert.match(rule.hintMessage, /Nombre.*entre 10 et 20/)

  const locales = Object.keys(
    JSON.parse(
      readFileSync(
        new URL('../../src/javascripts/Internationalization/Resources/browserMetadata.json', import.meta.url),
      ),
    ),
  )
  for (const locale of locales) {
    window.srnSheetsLanguage.apply(locale)
    const { toolbar, filterMenu, dialogs, view, borderPalette, colorPicker } = window.kendo.spreadsheet.messages
    assert.equal(firstFormat(), toolbar.formatTypes.automatic, locale)
    assert.equal(leadingFilterLabel(), filterMenu.filterByValue, locale)
    assert.ok(
      operator.dataSource.data().some((row) => row.text === filterMenu.operators.string.contains),
      locale,
    )
    assert.equal(firstExportLabel(), `${dialogs.exportAsDialog.labels.fileName}:`, locale)
    assert.equal(exportWindow.title(), dialogs.exportAsDialog.title, locale)
    assert.equal(fileFormat.dataSource.data()[0].description, dialogs.exportAsDialog.xlsx.description, locale)
    assert.equal(settings.name, 'My report', locale)
    assert.equal(settings.extension, '.pdf', locale)
    assert.equal(settings.pdf.area, 'selection', locale)
    const validation = dialogs.validationDialog
    const template = window.kendo.format(
      validation.hintMessage,
      validation.criteria.number,
      validation.comparerMessages.between,
    )
    assert.equal(rule.hintMessage, window.kendo.format(template, 10, 20), locale)
    assert.equal(rule.hintTitle, window.kendo.format(validation.hintTitle, validation.hintSeverity.warning), locale)
    assert.equal(rule.comparer, 'between', locale)
    assert.equal(rule.from, 10, locale)
    assert.equal(rule.to, 20, locale)
    assert.equal(border.getAttribute('aria-label'), borderPalette.allBorders, locale)
    assert.equal(border.title, borderPalette.allBorders, locale)
    assert.equal(colourButton.textContent.trim(), colorPicker.customColor, locale)
    assert.equal(hue.getAttribute('aria-label'), colorPicker.hue, locale)
    assert.equal(hex.getAttribute('aria-label'), colorPicker.previewInput, locale)
    assert.equal(colourWindow.title(), colorPicker.customColor, locale)
    assert.equal(colourPicker.value(), chosenColour, locale)
    assert.equal(widget._view.options.messages.errors.openUnsupported, view.errors.openUnsupported, locale)
    assert.equal(sheet.range('A2').value(), 'All', locale)
    assert.equal(sheet.selection()._ref.toString(), selected, locale)
    assert.equal(sheet.name(), 'Feuille1', locale)
    assert.equal(sheet.range('C2').format(), 'm/d/yyyy', locale)
    assert.equal(sheet.range('C2').value(), 46022, locale)
    assert.equal(window.kendo.culture().name.split('-')[0], locale.split('-')[0], locale)
  }
  assert.deepEqual(choices(), originalChoices)
  window.srnSheetsLanguage.apply('ko')
  assert.match(optionFor('time').sample, /^오후 5:49:00$/)
  window.srnSheetsLanguage.apply('en-GB')
  assert.equal(optionFor('dateTime').sample, '21/04/2012 17:49')
  rule.set('hintTitle', 'Personal heading')
  rule.set('hintMessage', 'Keep this exact message')
  window.srnSheetsLanguage.apply('de')
  assert.equal(optionFor('date').sample, '21.04.2012')
  assert.equal(
    [...format.ul[0].querySelectorAll('[role="option"]')][
      format.dataSource.data().indexOf(optionFor('date'))
    ].querySelector('.k-spreadsheet-sample').textContent,
    '21.04.2012',
  )
  assert.equal(rule.hintTitle, 'Personal heading')
  assert.equal(rule.hintMessage, 'Keep this exact message')
  assert.equal(window.kendo.culture().name, 'de-DE')
  sheet.range('C3').input('31.12.2025')
  assert.equal(
    sheet.range('C3').value(),
    window.kendo.spreadsheet.calc.runtime.dateToSerial(new window.Date(2025, 11, 31)),
  )
  assert.equal(sheet.range('C3').format(), 'dd.mm.yyyy')
  sheet.range('C4').value(46022).select()
  format.open()
  const dateOption = [...format.ul[0].querySelectorAll('[role="option"]')][
    format.dataSource.data().indexOf(optionFor('date'))
  ]
  dateOption.click()
  assert.equal(sheet.range('C4').format(), 'dd.mm.yyyy')
  assert.equal(widget.insertSheet().name(), 'Tabelle1')
  widget._view.showError({ type: 'openUnsupported' })
  const notice = widget._view._dialogs.at(-1).dialog()
  assert.equal(notice.title(), 'Fehler')
  assert.match(notice.element[0].textContent, /Nicht unterstütztes Format/)
  const report = widget._view
    .openDialog('importError', {
      errors: [{ context: 'A1', error: 'Original diagnostic' }],
    })
    .dialog()
  assert.equal(report.title(), 'Importfehler')
  assert.match(report.element[0].textContent, /Fehler beim Lesen der Datei: 1/)
  assert.match(report.element[0].textContent, /Original diagnostic/)

  function leadingFilterLabel() {
    return filter.querySelector('.k-spreadsheet-value-filter .k-details-summary').textContent.trim()
  }
})

function openSpreadsheet(text) {
  const saves = []
  const alerts = []
  const timers = new Map()
  const listeners = new Map()
  let nextTimer = 0
  let workbook
  const spreadsheet = {
    fromJSON(json) {
      workbook = structuredClone(json)
      workbook.activeSheet ??= 'Sheet1'
      workbook.sheets[0].name ??= 'Sheet1'
      this._workbook = {
        _imgID: 0,
        _images: Object.fromEntries(Object.entries(json.images ?? {}).map(([id, url]) => [id, { url }])),
        sheets: () => workbook.sheets.map((sheet) => ({ _drawings: sheet.drawings ?? [] })),
      }
    },
  }
  const window = {
    parent: {},
    srnSheetsLanguage: { initial: 'en-US', apply() {} },
    kendo: {
      ui: {
        Spreadsheet: { fn: { fromJSON: spreadsheet.fromJSON, _workbookChange() {} } },
      },
      spreadsheet: { Workbook: { fn: {} } },
    },
    addEventListener: (type, listener) => listeners.set(type, listener),
    alert: (message) => alerts.push(message),
  }
  runInNewContext(localeScript, {
    window,
    document: { documentElement: { classList: { toggle() {} } }, addEventListener() {} },
  })
  runInNewContext(script, {
    window,
    FileReader: class {
      readAsDataURL() {
        this.error = new Error('Image read failed')
        this.onerror()
      }
    },
    setTimeout(callback) {
      const id = ++nextTimer
      timers.set(id, callback)
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
  })
  spreadsheet.fromJSON = window.kendo.ui.Spreadsheet.fn.fromJSON
  const editor = {
    note: { uuid: 'sheet', content: { text } },
    getSpreadsheet: () => spreadsheet,
    getJSON: () => structuredClone(workbook),
    reloadSpreadsheetContent() {
      spreadsheet.fromJSON(JSON.parse(this.note.content.text))
    },
    componentRelay: { saveItem: (note) => saves.push(JSON.parse(note.content.text)) },
  }
  window.srnSpreadsheetImages.install(editor)
  editor.reloadSpreadsheetContent()
  return {
    saves,
    alerts,
    getWorkbook: () => workbook,
    addImage: (id, url) => {
      spreadsheet._workbook._images[id] = { url }
    },
    addUnreadableImage: (id) => {
      spreadsheet._workbook._images[id] = { blob: {} }
    },
    sendLanguage(language, imageSaveError) {
      listeners.get('message')({
        source: window.parent,
        data: { type: 'sn-sheets-direction', language, direction: 'ltr', imageSaveError },
      })
    },
    flushChanges() {
      editor.saveSpreadsheet()
      for (const [id, callback] of timers) {
        timers.delete(id)
        callback()
      }
    },
  }
}

test('a failed image read uses the latest interface language without saving the workbook', async () => {
  const sheet = openSpreadsheet('{"sheets":[{}]}')
  sheet.getWorkbook().sheets[0].drawings = [{ image: '1' }]
  sheet.addUnreadableImage('1')
  sheet.sendLanguage('pt-PT', 'Não foi possível guardar a imagem da folha de cálculo. Tente inseri-la novamente.')
  sheet.flushChanges()
  const french = 'Impossible d’enregistrer l’image dans la feuille de calcul. Réessayez de l’insérer.'
  sheet.sendLanguage('fr', french)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(sheet.alerts, [french])
  assert.deepEqual(sheet.saves, [])
})

test('opening a blank or legacy workbook and changing its selection never writes the note', () => {
  for (const stored of ['', '{"sheets":[{}, {"name":"Sheet2"}]}']) {
    const sheet = openSpreadsheet(stored)
    sheet.flushChanges()
    const workbook = sheet.getWorkbook()
    workbook.activeSheet = 'Sheet2'
    workbook.sheets[0].activeCell = 'C4'
    workbook.sheets[0].selection = 'C4:D5'
    sheet.flushChanges()
    assert.deepEqual(sheet.saves, [])
  }
})

test('cell edits, formatting, images and clearing cells still save once per change', () => {
  const sheet = openSpreadsheet('{"sheets":[{}]}')
  const firstSheet = sheet.getWorkbook().sheets[0]
  const cell = { value: 'edited' }
  firstSheet.rows = [{ cells: [cell] }]
  sheet.flushChanges()
  cell.bold = true
  sheet.flushChanges()
  const image = 'data:image/png;base64,cGl4ZWw='
  firstSheet.drawings = [{ image: '1', topLeftCell: 'B2' }]
  sheet.addImage('1', image)
  sheet.flushChanges()
  sheet.flushChanges()
  assert.equal(sheet.saves.length, 3)
  assert.deepEqual(sheet.saves[0].sheets[0].rows[0].cells[0], { value: 'edited' })
  assert.equal(sheet.saves[1].sheets[0].rows[0].cells[0].bold, true)
  assert.equal(sheet.saves[2].images['1'], image)

  firstSheet.rows = []
  sheet.flushChanges()
  assert.equal(sheet.saves.length, 4)
  assert.deepEqual(sheet.saves[3].sheets[0].rows, [])
  assert.equal(sheet.saves[3].images['1'], image)
})

test('standalone multi-row paste saves once, supports undo and keeps the editor and locked cells intact', async (t) => {
  const { window, widget, sheet } = openWorkbook(t)
  const snippet = readFileSync(new URL('./paste-snippet.html', import.meta.url), 'utf8')
  window.eval(snippet.match(/<script>([\s\S]*?)<\/script>/)[1])
  await new Promise((resolve) => window.$(() => resolve()))
  const clipboard = window.document.querySelector('.k-spreadsheet-clipboard')
  function paste(text, html = '', target = clipboard) {
    const event = new window.Event('paste', { cancelable: true, bubbles: true })
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: (type) => (type === 'text/html' ? html : text) },
    })
    // Detect capture independently from Kendo's native bubble handler.
    target.addEventListener('paste', (e) => e.stopImmediatePropagation(), { capture: true, once: true })
    return !target.dispatchEvent(event)
  }
  sheet.range('B2').value('prior').select()
  let changes = 0
  widget.bind('change', () => changes++)
  assert.equal(paste('001\t2\r\n"line\n""two"""\t3\r\n'), true)
  const range = sheet.range('B2:C3')
  assert.equal(changes, 1)
  assert.equal(
    JSON.stringify(range.values()),
    JSON.stringify([
      ['001', 2],
      ['line\n"two"', 3],
    ]),
  )
  assert.equal(sheet.selection()._ref.toString(), 'B2:C3')
  const history = sheet._workbook.undoRedoStack
  history.undo()
  assert.equal(sheet.range('B2').value(), 'prior')
  history.redo()
  assert.equal(sheet.range('C3').value(), 3)
  assert.equal(paste('single'), false)
  assert.equal(paste('x\ny', '', window.document.querySelector('.k-spreadsheet-formula-input')), false)
  assert.equal(
    paste(
      'x\ny',
      '<table class="kendo-clipboard-' +
        sheet._workbook.clipboard()._uid +
        '"><tr><td>x</td></tr><tr><td>y</td></tr></table>',
    ),
    false,
  )
  assert.equal(paste('', '<table><tr><td>a<br>b</td></tr><tr><td>8</td></tr></table>'), true)
  assert.equal(sheet.range('B2').value(), 'a\nb')
  assert.equal(sheet.range('B3').value(), 8)
  sheet.range('B3').enable(false)
  assert.equal(paste('no\nwrite'), true)
  assert.equal(sheet.range('B2').value(), 'a\nb')
  sheet.range('E5').select()
  let alerts = 0
  window.alert = () => alerts++
  assert.equal(paste('overflow\nrow'), true)
  assert.equal(alerts, 1)
  assert.equal(sheet.range('E5').value(), null)
  sheet.range('D2:D3').select()
  const button = (preset) => window.document.querySelector('.k-spreadsheet-toolbar a[data-srn-format="' + preset + '"]')
  let formats = 0
  widget.bind('changeFormat', () => formats++)
  assert.equal(button('number').textContent, 'Nombre')
  window.srnSheetsLanguage.apply('en-US')
  for (const preset of ['number', 'percent', 'date', 'text']) {
    const option = window.srnSheetsLanguage.quickFormats().find((item) => item.preset === preset)
    assert.equal(button(preset).textContent, option.name)
    button(preset).click()
    assert.equal(sheet.range('D3').format(), option.format)
  }
  assert.equal(formats, 4)
})
