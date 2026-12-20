import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { ReactElement, useEffect, useRef, useState } from 'react'
import type { EChartsOption, EChartsType } from 'echarts'
import { seriesColors } from './SheetSelection'
import { buildSankey } from './DataTableSankey'
import { ColumnType, numericValue } from './DataTableCellTypes'

export type DataTableChartType = 'bar' | 'line' | 'pie' | 'sankey'

export type DataTableChartConfig = {
  type: DataTableChartType
  tableId?: string
  targetColumn?: number
  categoryColumn?: number
  xColumn: number
  yColumns: number[]
}

type Props = {
  columns: string[]
  rows: string[][]
  types: ColumnType[]
  config: DataTableChartConfig
  onPoint?: (index: number, series: number) => void
}

const buildOption = (
  columns: string[],
  rows: string[][],
  types: ColumnType[],
  config: DataTableChartConfig,
  textColor: string,
  t: TFunction,
  formatNumber: (value: number) => string,
): EChartsOption => {
  const { type, xColumn, yColumns } = config
  const baseText = { color: textColor }
  const valueFormatter = (value: unknown) => (typeof value === 'number' ? formatNumber(value) : '-')

  if (type === 'sankey') {
    const graph = buildSankey(rows, types, config)
    if (typeof graph === 'string') {
      return { title: { text: t(graph), left: 'center', top: 'middle', textStyle: { color: textColor, fontSize: 13 } } }
    }
    const sources = new Set(graph.links.map((link) => link.source))
    return {
      tooltip: { trigger: 'item', confine: true, valueFormatter },
      series: [
        {
          type: 'sankey',
          ...(config.categoryColumn !== undefined && { layoutIterations: 0 }),
          links: graph.links,
          data: graph.data.map((node) => {
            return sources.has(node.name) ? node : { ...node, label: { position: 'left' as const } }
          }),
          left: 8,
          right: 12,
          top: 16,
          bottom: 16,
          nodeWidth: 14,
          nodeGap: 12,
          label: { color: textColor, width: 110, overflow: 'truncate' },
          labelLayout: { hideOverlap: true },
          emphasis: { focus: 'adjacency' },
          lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.4 },
        },
      ],
    }
  }

  if (type === 'pie') {
    const valueCol = yColumns[0] ?? xColumn
    const data = rows
      .map((row, rowIndex) => ({
        rowIndex,
        name: row[xColumn] ?? '',
        value: numericValue(row[valueCol] ?? '', types[valueCol] ?? 'number'),
      }))
      .filter((d) => Number.isFinite(d.value) && d.value !== 0)
    return {
      textStyle: baseText,
      tooltip: { trigger: 'item', valueFormatter },
      legend: { type: 'scroll', textStyle: baseText },
      series: [{ type: 'pie', radius: '65%', data, label: { color: textColor } }],
    }
  }

  const visible = rows.flatMap((row, rowIndex) => {
    const values = yColumns.map((col) => {
      const value = numericValue(row[col] ?? '', types[col] ?? 'number')
      return Number.isFinite(value) && value !== 0 ? value : null
    })
    return values.some((value) => value !== null) ? [{ rowIndex, label: row[xColumn] ?? '', values }] : []
  })
  const categories = visible.map(({ label }) => label)
  const series = yColumns.map((col, i) => ({
    itemStyle: { color: seriesColors[(i + 1) % seriesColors.length] },
    name: columns[col] || t('dataTableSeriesNumber', { number: col + 1 }),
    type,
    data: visible.map(({ rowIndex, values }, index) => {
      const value = values[i]
      return value === null || index === rowIndex ? value : { value, rowIndex }
    }),
  }))

  return {
    textStyle: baseText,
    tooltip: { trigger: 'axis', valueFormatter },
    legend: { type: 'scroll', textStyle: baseText },
    grid: { left: 56, right: 20, top: 32, bottom: 44 },
    xAxis: { type: 'category', data: categories, axisLabel: { color: textColor } },
    yAxis: { type: 'value', axisLabel: { color: textColor, formatter: formatNumber } },
    series,
  }
}

/**
 * Renders a bar/line/pie chart from the data table's columns using ECharts,
 * which is dynamically imported so it stays out of the main bundle (matching the
 * editor's other heavy visualization blocks).
 */
export default function DataTableChart({ columns, rows, types, config, onPoint }: Props): ReactElement {
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<EChartsType | null>(null)
  const [lib, setLib] = useState<typeof import('echarts') | null>(null)
  const [failed, setFailed] = useState(false)

  // Only re-render the chart when the data/config actually changes (the parent
  // passes fresh array references every render).
  const signature = JSON.stringify({ columns, rows, types, config })

  useEffect(() => {
    let active = true
    import('echarts')
      .then((module) => {
        if (active) {
          setLib(module)
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true)
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!lib || !container) {
      return
    }
    const chart: EChartsType = lib.init(container, undefined, { renderer: 'svg' })
    chartRef.current = chart
    const resizeObserver = new ResizeObserver(() => chart.resize())
    resizeObserver.observe(container)
    return () => {
      resizeObserver.disconnect()
      chartRef.current = null
      chart.dispose()
    }
  }, [lib, config.type])

  useEffect(() => {
    if (!chartRef.current || !containerRef.current) {
      return
    }
    const color = getComputedStyle(containerRef.current).color || '#000'
    const formatNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format
    chartRef.current.setOption(buildOption(columns, rows, types, config, color, t, formatNumber), {
      notMerge: config.type === 'sankey',
      replaceMerge: ['series'],
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, signature, t, locale])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !onPoint || config.type === 'sankey') {
      return
    }
    const click = (event: import('echarts').ECElementEvent) => {
      if (event.componentType !== 'series') {
        return
      }
      onPoint((event.data as { rowIndex?: number })?.rowIndex ?? event.dataIndex, event.seriesIndex ?? 0)
    }
    chart.on('click', click)
    return () => {
      chart.off('click', click)
    }
  }, [lib, onPoint, config.type])

  if (failed) {
    return (
      <div className="text-passive-1 p-3 text-sm" data-srn-print-exclude="true">
        {t('dataTableChartFailed')}
      </div>
    )
  }

  return (
    <div className="relative h-full w-full">
      {!lib && (
        <div className="absolute inset-0" data-srn-print-exclude="true">
          <SkeletonList count={3} className="p-3" rowClassName="h-9" label={t('dataTableChartLoading')} />
        </div>
      )}
      <div ref={containerRef} className="text-text h-full w-full" />
    </div>
  )
}
