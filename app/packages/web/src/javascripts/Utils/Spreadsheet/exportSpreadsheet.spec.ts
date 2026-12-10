import * as XLSX from 'xlsx'
import { installExportTestEnv } from '@/Components/SuperEditor/Lexical/Utils/DocExport/testEnvPolyfill'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { buildSpreadsheetXlsx, exportSpreadsheetNoteToDOCX, exportSpreadsheetNoteToXLSX } from './exportSpreadsheet'

installExportTestEnv()

const spreadsheetNote = (sheets: unknown): string => JSON.stringify({ sheets })

describe('buildSpreadsheetXlsx', () => {
  it('opens an Arabic workbook right-to-left and preserves the original cell addresses and types', async () => {
    const note = spreadsheetNote([
      { name: 'مبيعات', rows: [{ cells: [{ value: 'السعر 42' }, { value: 42 }, { value: 'Item A' }] }] },
    ])
    const book = XLSX.read(await buildSpreadsheetXlsx(note, true), { type: 'array' })
    expect(book.Workbook?.Views?.[0]?.RTL).toBe(true)
    const sheet = book.Sheets['مبيعات']
    expect([sheet.A1.v, sheet.B1.v, sheet.C1.v]).toEqual(['السعر 42', 42, 'Item A'])
  })

  it('round-trips multiple sheets and preserves scalar cell types', async () => {
    const output = await buildSpreadsheetXlsx(
      spreadsheetNote([
        {
          name: 'Budget',
          rows: [
            {
              cells: [{ value: 'Item' }, { value: 'Cost' }, { value: 'Paid' }],
            },
            {
              cells: [{ value: 'Rent' }, { value: 1200 }, { value: true }],
            },
          ],
        },
        {
          name: 'budget',
          rows: [{ cells: [{ value: 'duplicate name' }] }],
        },
      ]),
    )

    const workbook = XLSX.read(output, { type: 'array' })
    expect(workbook.SheetNames).toEqual(['Budget', 'budget_1'])
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Budget, { header: 1, raw: true })).toEqual([
      ['Item', 'Cost', 'Paid'],
      ['Rent', 1200, true],
    ])
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.budget_1, { header: 1, raw: true })).toEqual([['duplicate name']])
  })

  it('produces a valid empty workbook for malformed note data', async () => {
    const output = await buildSpreadsheetXlsx('not json')
    const workbook = XLSX.read(output, { type: 'array' })

    expect(workbook.SheetNames).toEqual(['Sheet1'])
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Sheet1, { header: 1, raw: true })).toEqual([])
  })

  it('localizes missing worksheet names and preserves saved names that collide with fallbacks', async () => {
    initializeI18n()
    await changeLanguage('fr')
    try {
      const note = spreadsheetNote([{}, { name: 'Feuille1' }, { name: '  ' }, { name: 'Sheet1' }])
      const workbook = XLSX.read(await buildSpreadsheetXlsx(note), { type: 'array' })
      expect(workbook.SheetNames).toEqual(['Feuille1_1', 'Feuille1', 'Feuille3', 'Sheet1'])
    } finally {
      await changeLanguage('en-US')
    }
  })
})

it('uses the captured export locale for filenames, Excel sheet names, and generated Word text', async () => {
  initializeI18n()
  await changeLanguage('fr')
  const createObjectURL = jest.fn<string, [Blob]>(() => 'blob:spreadsheet-export')
  const revokeObjectURL = jest.fn()
  const downloads: string[] = []
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download)
  })
  const originalURL = window.URL
  window.URL = Object.assign(class extends originalURL {}, { createObjectURL, revokeObjectURL })
  try {
    const locale = i18n.resolvedLanguage ?? i18n.language
    await changeLanguage('ar')
    const note = spreadsheetNote([{}, { name: 'Sheet1' }])
    await exportSpreadsheetNoteToXLSX(note, '', false, locale)
    await exportSpreadsheetNoteToDOCX(note, '', false, locale)
    expect(downloads).toEqual(['Feuille de calcul.xlsx', 'Feuille de calcul.docx'])

    const workbookBytes = new Uint8Array(await createObjectURL.mock.calls[0][0].arrayBuffer())
    const workbook = XLSX.read(workbookBytes, { type: 'array' })
    expect(workbook.SheetNames).toEqual(['Feuille1', 'Sheet1'])

    const { BlobReader, TextWriter, ZipReader } = await import('@zip.js/zip.js')
    const zip = new ZipReader(new BlobReader(createObjectURL.mock.calls[1][0]))
    try {
      const entry = (await zip.getEntries()).find(({ filename }) => filename === 'word/document.xml')
      if (!entry || entry.directory) {
        throw new Error('Expected word/document.xml in the exported document')
      }
      const xml = await entry.getData(new TextWriter())
      expect(xml).toContain('Feuille1')
      expect(xml).toContain('Sheet1')
      expect(xml).toContain('(feuille vide)')
    } finally {
      await zip.close()
    }
  } finally {
    window.URL = originalURL
    click.mockRestore()
    await changeLanguage('en-US')
  }
})
