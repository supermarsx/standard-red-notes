import { coerceFormValue, formColumnName, type FormField } from './formField'
import type { PDFDataNode } from '../Lexical/Utils/PDFExport/PDFRendererCore'

export const MAX_FORM_BATCH_RECORDS = 100
export const FORM_BATCH_TABLE_LIMIT = { rows: 251, columns: 100, sheets: 20 }
export const MAX_FORM_BATCH_ARCHIVE_BYTES = 64_000_000

type Cell = string | number | boolean | null
export type FormBatchRecord = Map<string, Cell>

export function buildFormBatchRecords(rows: readonly (readonly Cell[])[]) {
  const [header, ...data] = rows
  if (!header?.length) {
    throw new Error('Empty header row')
  }
  const indexes = new Map<string, number>()
  for (const [index, cell] of header.entries()) {
    const name = formColumnName(String(cell ?? ''))
    if (!name) {
      continue
    }
    if (indexes.has(name)) {
      throw new Error('Duplicate column names')
    }
    indexes.set(name, index)
  }
  if (!indexes.size) {
    throw new Error('Empty header row')
  }

  const records = data
    .filter((row) => row.some((cell) => cell != null && String(cell).trim()))
    .map((row): FormBatchRecord => new Map([...indexes].map(([name, index]) => [name, row[index] ?? null])))
  if (!records.length || records.length > MAX_FORM_BATCH_RECORDS) {
    throw new Error('Invalid batch size')
  }
  return records
}

function fieldWithRecord(field: FormField, record: FormBatchRecord): FormField {
  const name = formColumnName(field.name)
  if (!record.has(name)) {
    return field
  }
  const raw = record.get(name)
  const value = coerceFormValue(field.kind, field.choices, raw)
  if (
    raw != null &&
    String(raw).trim() &&
    !value &&
    (field.kind === 'date' ||
      field.kind === 'number' ||
      field.kind === 'dropdown' ||
      (field.kind === 'checkbox' && !/^(false|no|0|off)$/iu.test(String(raw).trim())))
  ) {
    throw new Error(`Invalid value for ${field.name}`)
  }
  return value === field.value ? field : { ...field, value }
}

export function fillPdfFormFields(nodes: readonly PDFDataNode[], record: FormBatchRecord) {
  let matches = 0
  function fill(node: PDFDataNode): PDFDataNode {
    if (!node) {
      return node
    }
    if (node.type === 'FormField') {
      if (record.has(formColumnName(node.field.name))) {
        matches++
      }
      const field = fieldWithRecord(node.field, record)
      if (field.required && !field.value) {
        throw new Error(`Required field ${field.name} has no value`)
      }
      return field === node.field ? node : { ...node, field }
    }
    return Array.isArray(node.children) ? { ...node, children: node.children.map(fill) } : node
  }
  const filled = nodes.map(fill)
  if (!matches) {
    throw new Error('No matching fields')
  }
  return filled
}
