import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const script = readFileSync(new URL('./workbook-images.js', import.meta.url), 'utf8')

function openSpreadsheet(text) {
  const saves = []
  const timers = new Map()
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
    kendo: {
      ui: {
        Spreadsheet: { fn: { fromJSON: spreadsheet.fromJSON, _workbookChange() {} } },
      },
      spreadsheet: { Workbook: { fn: {} } },
    },
    addEventListener() {},
  }
  runInNewContext(script, {
    window,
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
    getWorkbook: () => workbook,
    addImage: (id, url) => {
      spreadsheet._workbook._images[id] = { url }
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
