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
    categoryColumn,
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
  if (
    categoryColumn !== undefined &&
    (!Number.isInteger(categoryColumn) ||
      !types[categoryColumn] ||
      [xColumn, targetColumn, weight].includes(categoryColumn))
  ) {
    return 'dataTableSankeyCategoryColumn' as const
  }
  const outgoing = new Map<string, Map<string, number>>()
  const incoming = new Map<string, number>()
  // The renderers identify nodes by display name. Identical text in
  // separate columns (e.g. Housing -> Housing) must not create a self-loop.
  const layers = [new Map<string, string>(), new Map<string, string>(), new Map<string, string>()]
  const used = new Set<string>()
  function distinct(layer: number, label: string) {
    const known = layers[layer].get(label)
    if (known) return known
    let name = label
    let i = 2
    while (used.has(name)) {
      name = label + ' (' + i + ')'
      i += 1
    }
    used.add(name)
    layers[layer].set(label, name)
    return name
  }
  function connect(source: string, target: string, value: number) {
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
    if (categoryColumn === undefined) {
      connect(source, target, value)
      continue
    }
    const category = row[categoryColumn]?.trim()
    if (!category) {
      return 'dataTableSankeyCategoryMissing' as const
    }
    const from = distinct(0, source)
    const group = distinct(1, category)
    const to = distinct(2, target)
    connect(from, group, value)
    connect(group, to, value)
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
  // Keep the first category appearance in the source, independent of amounts.
  if (categoryColumn !== undefined) {
    return { data: layers.flatMap((layer) => Array.from(layer.values(), (name) => ({ name }))), links }
  }
  return { data: queue.map((name) => ({ name })), links }
}
