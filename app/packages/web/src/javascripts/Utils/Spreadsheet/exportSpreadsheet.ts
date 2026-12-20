import { sanitizeFileName } from '@standardrednotes/utils'
import { getTextDirection } from 'lexical'
import i18n from '@/Internationalization/i18n'
import { gridToAOA, gridToStringRows, parseSpreadsheetGrids, SpreadsheetGrid } from './spreadsheetGrid'

/**
 * Export a Spreadsheet note (`NoteType.Spreadsheet`) to `.xlsx` (Excel) and
 * `.docx` (Word). The pure data-shaping lives in `spreadsheetGrid.ts`; this
 * module lazy-loads the heavy `xlsx` / `docx` libraries (so they are
 * code-split) and triggers the browser download.
 */

/** Trigger a browser download of a Blob via a temporary anchor. */
const downloadBlob = (blob: Blob, filename: string): void => {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
}

const spreadsheetExportCopy = (locale = i18n.resolvedLanguage ?? i18n.language ?? 'en-US') => {
  const t = i18n.getFixedT(locale, 'notes')
  return {
    untitled: t('noteTypePickerSpreadsheet', { defaultValue: 'Spreadsheet' }),
    emptySheet: t('spreadsheetEmptySheet', { defaultValue: '(empty sheet)' }),
    sheetName: (number: number) => t('spreadsheetSheetName', { number, defaultValue: `Sheet${number}` }),
  }
}

const filenameFromTitle = (title: string, extension: string, fallback: string): string => {
  return `${sanitizeFileName(title).trim() || sanitizeFileName(fallback)}.${extension}`
}

/** Ensure we always have at least one (possibly empty) grid to export. */
const gridsOrEmpty = (noteText: string): SpreadsheetGrid[] => {
  const grids = parseSpreadsheetGrids(noteText, undefined, () => '')
  return grids.length > 0 ? grids : [{ name: '', rows: [] }]
}

/**
 * Build and download an `.xlsx` workbook from a spreadsheet note's text. Each
 * sheet becomes a worksheet; numeric/boolean cell values keep their type.
 * Empty sheets export as a valid workbook with empty worksheets.
 */
export const buildSpreadsheetXlsx = async (noteText: string, rtl = false, locale?: string): Promise<ArrayBuffer> => {
  const { sheetName } = spreadsheetExportCopy(locale)
  const XLSX = await import('xlsx')
  const grids = gridsOrEmpty(noteText)

  const workbook = XLSX.utils.book_new()
  if (rtl) {
    workbook.Workbook = { Views: [{ RTL: true }] }
  }
  const usedNames = new Set<string>()
  const sheetNames = grids.map(({ name }) => name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
  const reservedNames = new Set(sheetNames.filter((name) => name.trim()).map((name) => name.toLowerCase()))

  grids.forEach((grid, index) => {
    const aoa = gridToAOA(grid)
    const worksheet = XLSX.utils.aoa_to_sheet(aoa.length > 0 ? aoa : [[]])

    // Worksheet names are limited to 31 chars and must be unique within a book.
    const existing = sheetNames[index].trim()
    const baseName = existing ? sheetNames[index] : sheetName(index + 1)
    let name = baseName
    let suffix = 1
    let mayUseReservedName = Boolean(existing)
    while (usedNames.has(name.toLowerCase()) || (!mayUseReservedName && reservedNames.has(name.toLowerCase()))) {
      const base = baseName.slice(0, 31 - String(suffix).length - 1)
      name = `${base}_${suffix}`
      mayUseReservedName = false
      suffix++
    }
    usedNames.add(name.toLowerCase())

    XLSX.utils.book_append_sheet(workbook, worksheet, name)
  })

  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

export const exportSpreadsheetNoteToXLSX = async (
  noteText: string,
  noteTitle: string,
  rtl = false,
  locale = i18n.resolvedLanguage ?? i18n.language ?? 'en-US',
): Promise<void> => {
  const filename = filenameFromTitle(noteTitle, 'xlsx', spreadsheetExportCopy(locale).untitled)
  const arrayBuffer = await buildSpreadsheetXlsx(noteText, rtl, locale)
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  downloadBlob(blob, filename)
}

/**
 * Build and download a `.docx` document from a spreadsheet note's text. Each
 * sheet is rendered as a bordered Word table. Empty sheets export a document
 * with a "(empty sheet)" note so the file is always valid.
 */
export const exportSpreadsheetNoteToDOCX = async (
  noteText: string,
  noteTitle: string,
  rtl = false,
  locale?: string,
): Promise<void> => {
  const copy = spreadsheetExportCopy(locale)
  const docx = await import('docx')
  const { Document, Packer, Table, TableRow, TableCell, Paragraph, TextRun, HeadingLevel, WidthType, BorderStyle } =
    docx

  const grids = gridsOrEmpty(noteText)

  const singleBorder = { style: BorderStyle.SINGLE, size: 1, color: '999999' }
  const tableBorders = {
    top: singleBorder,
    bottom: singleBorder,
    left: singleBorder,
    right: singleBorder,
    insideHorizontal: singleBorder,
    insideVertical: singleBorder,
  }

  const docChildren: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = []

  grids.forEach((grid, index) => {
    const name = grid.name || copy.sheetName(index + 1)
    if (grids.length > 1) {
      docChildren.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          bidirectional: getTextDirection(name) === 'rtl' || undefined,
          children: [new TextRun({ text: name })],
        }),
      )
    }

    const stringRows = gridToStringRows(grid)

    if (stringRows.length === 0) {
      docChildren.push(
        new Paragraph({
          bidirectional: getTextDirection(copy.emptySheet) === 'rtl' || undefined,
          children: [new TextRun({ text: copy.emptySheet, italics: true })],
        }),
      )
      return
    }

    const width = stringRows.reduce((max, row) => Math.max(max, row.length), 0)

    const tableRows = stringRows.map(
      (row) =>
        new TableRow({
          children: Array.from({ length: width }, (_unused, colIndex) => {
            const text = row[colIndex] ?? ''
            return new TableCell({
              children: [
                new Paragraph({
                  bidirectional: getTextDirection(text) === 'rtl' || undefined,
                  children: [new TextRun({ text })],
                }),
              ],
            })
          }),
        }),
    )

    docChildren.push(
      new Table({
        visuallyRightToLeft: rtl || undefined,
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: tableBorders,
        rows: tableRows,
      }),
    )
  })

  const doc = new Document({
    sections: [{ children: docChildren }],
  })

  const blob = await Packer.toBlob(doc)
  downloadBlob(blob, filenameFromTitle(noteTitle, 'docx', copy.untitled))
}
