import type { DataTableChartConfig } from './DataTableChart'
import { ColumnType, numericValue } from './DataTableCellTypes'

export function sankeyConfig(types: ColumnType[], tableId?: string): DataTableChartConfig {
  const indices = types.map((_, i) => i)
  const value = indices.find((i) => types[i] === 'currency' || types[i] === 'number') ?? 2
  const [xColumn = 0, targetColumn = 1] = indices.filter((i) => i !== value)
  return { type: 'sankey', tableId, xColumn, targetColumn, yColumns: [value] }
}

export function buildSankey(rows: string[][], types: ColumnType[], config: DataTableChartConfig) {
  const {
    xColumn,
    targetColumn,
    yColumns: [weight],
  } = config
  if (
    targetColumn === undefined ||
    new Set([xColumn, targetColumn, weight]).size !== 3 ||
    !types[xColumn] ||
    !types[targetColumn] ||
    !types[weight]
  ) {
    return 'dataTableSankeyColumns' as const
  }
  const outgoing = new Map<string, Map<string, number>>()
  const incoming = new Map<string, number>()
  let total = 0
  for (const row of rows) {
    const source = row[xColumn]?.trim()
    const target = row[targetColumn]?.trim()
    const raw = row[weight]?.trim()
    if (!source && !target && !raw) {
      continue
    }
    const value = numericValue(raw ?? '', types[weight] === 'currency' ? 'currency' : 'number')
    if (value === 0) {
      continue
    }
    total += value
    if (!source || !target || !Number.isFinite(total) || value <= 0) {
      return 'dataTableSankeyRows' as const
    }
    const edges = outgoing.get(source) ?? new Map<string, number>()
    if (!incoming.has(source)) {
      incoming.set(source, 0)
    }
    if (!edges.has(target)) {
      incoming.set(target, (incoming.get(target) ?? 0) + 1)
    }
    edges.set(target, (edges.get(target) ?? 0) + value)
    outgoing.set(source, edges)
  }
  if (!total) {
    return 'dataTableNoRows' as const
  }

  // ECharts throws on cycles. Visit every node in topological order before rendering.
  const queue = [...incoming.keys()].filter((name) => !incoming.get(name))
  const links: { source: string; target: string; value: number }[] = []
  for (let i = 0; i < queue.length; i++) {
    const source = queue[i]
    outgoing.get(source)?.forEach((value, target) => {
      links.push({ source, target, value })
      const remaining = (incoming.get(target) ?? 0) - 1
      incoming.set(target, remaining)
      if (!remaining) {
        queue.push(target)
      }
    })
  }
  if (queue.length !== incoming.size) {
    return 'dataTableSankeyCycle' as const
  }
  return { data: queue.map((name) => ({ name })), links }
}
