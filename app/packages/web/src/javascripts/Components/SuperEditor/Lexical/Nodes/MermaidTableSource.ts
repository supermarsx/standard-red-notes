import type { DataTableData } from './DataTableNode'
import { detectColumnType, numericValue } from './DataTableCellTypes'
import { buildSankey } from './DataTableSankey'

export type MermaidTableLink = {
  id: string
  label: number
  value: number
  extra?: number
  startRow?: number
  endRow?: number
}

export function validTableLink(link?: MermaidTableLink): MermaidTableLink | undefined {
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0
  if (
    !link ||
    typeof link.id !== 'string' ||
    !link.id ||
    link.id.length > 256 ||
    !valid(link.label) ||
    !valid((link.startRow ?? 1) - 1) ||
    !valid((link.endRow ?? 1) - 1) ||
    (link.endRow !== undefined && link.endRow < (link.startRow ?? 1)) ||
    !valid(link.value) ||
    (link.extra !== undefined && !valid(link.extra))
  )
    return
  return {
    id: link.id,
    label: link.label,
    value: link.value,
    extra: link.extra,
    startRow: link.startRow,
    endRow: link.endRow,
  }
}

export function numericDiagram(source: string) {
  const first = source
    .replace(/^\s*---[\s\S]*?\n---\s*/, '')
    .split('\n')
    .map((s) => s.trim())
    .find((s) => s && !s.startsWith('%%'))
  return first?.match(/^(pie|xychart|sankey|treemap|radar|quadrantChart|venn|journey)(?:-beta)?(?:\s|$)/)?.[1]
}

// Reject syntax-bearing characters instead of turning cells into directives or statements.
const safeLabel = (s: string) => s.length <= 100 && /^[\p{L}\p{M}\p{N} ._()%'’+\-/]+$/u.test(s)
export function linkedMermaidSource(source: string, table: DataTableData, link: MermaidTableLink): string | undefined {
  const kind = numericDiagram(source)
  const { label, value, extra } = link
  const indices = extra === undefined ? [label, value] : [label, value, extra]
  if (!kind || indices.some((i) => i >= table.columns.length) || new Set(indices).size !== indices.length) return
  if ((link.endRow ?? 0) > table.rows.length) return
  const rows = table.rows
    .slice((link.startRow ?? 1) - 1, link.endRow)
    .filter((row) => indices.some((i) => row[i]?.trim()))
  if (!rows.length || rows.length > 500) return
  const types = table.columns.map((_, i) => {
    const setting = table.columnTypes?.[i]
    return !setting || setting === 'auto' ? detectColumnType(rows.map((row) => row[i] ?? '')) : setting
  })
  const number = (s: string, i: number) => numericValue(s, types[i] === 'currency' ? 'currency' : 'number')
  const labels = rows.map((row) => row[label]?.trim() ?? '')
  const values = rows.map((row) => number(row[value] ?? '', value))
  if (values.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e12)) return
  if (kind === 'venn') {
    const sets = new Map<string, string>()
    const lines = ['venn-beta']
    for (const [i, name] of labels.entries()) {
      if (name.includes('&')) continue
      if (!safeLabel(name) || sets.has(name) || values[i] <= 0) return
      const id = 's' + i
      sets.set(name, id)
      lines.push('  set ' + id + '["' + name + '"]: ' + values[i])
    }
    if (sets.size < 2 || sets.size > 6) return
    for (const [i, name] of labels.entries()) {
      if (!name.includes('&')) continue
      const ids = name.split('&').map((n) => sets.get(n.trim()))
      if (ids.includes(undefined) || new Set(ids).size !== ids.length || values[i] < 0) return
      lines.push('  union ' + ids.join(', ') + ': ' + values[i])
    }
    return lines.join('\n')
  }
  if (!labels.every(safeLabel)) return
  if (kind === 'sankey') {
    if (extra === undefined || !rows.every((row) => safeLabel(row[extra]?.trim() ?? ''))) return
    const graph = buildSankey(rows, types, { type: 'sankey', xColumn: label, targetColumn: extra, yColumns: [value] })
    if (typeof graph === 'string') return
    return ['sankey-beta', ...graph.links.map((l) => [l.source, l.target, l.value].join(','))].join('\n')
  }
  if (new Set(labels).size !== labels.length) return
  const items = labels.map((name, i) => '"' + name + '": ' + values[i])
  switch (kind) {
    case 'pie':
    case 'treemap':
      if (values.some((v) => v < 0) || !values.some((v) => v > 0)) return
      return [
        kind === 'pie' ? 'pie showData' : 'treemap-beta\n  "Total"',
        ...items.map((s) => (kind === 'pie' ? '  ' : '    ') + s),
      ].join('\n')
    case 'journey':
      if (!values.every((v) => Number.isInteger(v) && v >= 1 && v <= 5)) return
      return [
        'journey',
        '  section Steps',
        ...labels.map((name, i) => '    ' + name + ': ' + values[i] + ': User'),
      ].join('\n')
    case 'radar':
      if (labels.length < 3 || values.some((v) => v < 0)) return
      return (
        'radar-beta\n  axis ' +
        labels.map((s, i) => 'a' + i + '["' + s + '"]').join(', ') +
        '\n  curve c0["' +
        (safeLabel(table.columns[value]) ? table.columns[value] : 'Total') +
        '"]{' +
        values.join(', ') +
        '}'
      )
    case 'quadrantChart': {
      if (extra === undefined) return
      const ys = rows.map((row) => number(row[extra] ?? '', extra))
      if (![...ys, ...values].every((v) => v >= 0 && v <= 1)) return
      return ['quadrantChart', ...labels.map((s, i) => '  "' + s + '": [' + values[i] + ', ' + ys[i] + ']')].join('\n')
    }
    case 'xychart': {
      const primary = /^\s*line\s*\[/m.test(source) && !/^\s*bar\s*\[/m.test(source) ? 'line' : 'bar'
      const lines = [
        'xychart-beta',
        '  x-axis [' + labels.map((s) => '"' + s + '"').join(', ') + ']',
        '  ' + primary + ' [' + values.join(', ') + ']',
      ]
      if (extra !== undefined) {
        const second = rows.map((row) => number(row[extra] ?? '', extra))
        if (!second.every(Number.isFinite)) return
        lines.push('  line [' + second.join(', ') + ']')
      }
      return lines.join('\n')
    }
  }
}
