import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { ReactElement, useEffect, useRef, useState } from 'react'
import type { EChartsOption, EChartsType } from 'echarts'
import { ColumnType, numericValue } from './DataTableCellTypes'

export type DataTableChartType = 'bar' | 'line' | 'pie'

export type DataTableChartConfig = {
  type: DataTableChartType
  xColumn: number
  yColumns: number[]
}

type Props = {
  columns: string[]
  rows: string[][]
  types: ColumnType[]
  config: DataTableChartConfig
}

const buildOption = (
  columns: string[],
  rows: string[][],
  types: ColumnType[],
  config: DataTableChartConfig,
  textColor: string,
  t: TFunction,
): EChartsOption => {
  const { type, xColumn, yColumns } = config
  const baseText = { color: textColor }

  if (type === 'pie') {
    const valueCol = yColumns[0] ?? xColumn
    const data = rows
      .map((row) => ({
        name: row[xColumn] ?? '',
        value: numericValue(row[valueCol] ?? '', types[valueCol] ?? 'number'),
      }))
      .filter((d) => Number.isFinite(d.value))
    return {
      textStyle: baseText,
      tooltip: { trigger: 'item' },
      legend: { type: 'scroll', textStyle: baseText },
      series: [{ type: 'pie', radius: '65%', data, label: { color: textColor } }],
    }
  }

  const categories = rows.map((row) => row[xColumn] ?? '')
  const series = yColumns.map((col) => ({
    name: columns[col] || t('dataTableSeriesNumber', { number: col + 1 }),
    type,
    data: rows.map((row) => {
      const value = numericValue(row[col] ?? '', types[col] ?? 'number')
      return Number.isFinite(value) ? value : null
    }),
  }))

  return {
    textStyle: baseText,
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll', textStyle: baseText },
    grid: { left: 56, right: 20, top: 32, bottom: 44 },
    xAxis: { type: 'category', data: categories, axisLabel: { color: textColor } },
    yAxis: { type: 'value', axisLabel: { color: textColor } },
    series,
  }
}

/**
 * Renders a bar/line/pie chart from the data table's columns using ECharts,
 * which is dynamically imported so it stays out of the main bundle (matching the
 * editor's other heavy visualization blocks).
 */
export default function DataTableChart({ columns, rows, types, config }: Props): ReactElement {
  const { t } = useTranslation('editor')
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
    chartRef.current.setOption(buildOption(columns, rows, types, config, color, t), { replaceMerge: ['series'] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, signature, t])

  if (failed) {
    return (
      <div className="text-passive-1 p-3 text-sm" data-srn-print-exclude="true">
        {t('dataTableChartFailed')}
      </div>
    )
  }

  return (
    <div className="relative w-full">
      {!lib && (
        <div data-srn-print-exclude="true">
          <SkeletonList count={3} className="p-3" rowClassName="h-9" label={t('dataTableChartLoading')} />
        </div>
      )}
      <div ref={containerRef} className="text-text h-80 w-full" />
    </div>
  )
}
