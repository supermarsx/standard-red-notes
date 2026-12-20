/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DataTableChart from './DataTableChart'

const mockChart = { setOption: jest.fn(), dispose: jest.fn(), resize: jest.fn() }
const mockInit = jest.fn()
jest.mock('echarts', () => ({ init: () => mockInit() }))

it('relabels unnamed series in the same live chart and preserves authored series names', async () => {
  mockInit.mockReturnValue(mockChart)
  initializeI18n()
  await changeLanguage('en-US')
  class Observer {
    observe() {}
    disconnect() {}
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: Observer })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(
        <DataTableChart
          columns={['Month', 'Sales Δ', '']}
          rows={[['June', '8', '2']]}
          types={['text', 'number', 'number']}
          config={{ type: 'bar', xColumn: 0, yColumns: [1, 2] }}
        />,
      ),
    )
    expect(mockChart.setOption.mock.lastCall?.[0].series).toMatchObject([
      { name: 'Sales Δ', data: [8] },
      { name: 'Series 3', data: [2] },
    ])
    await act(() => changeLanguage('pt-PT'))
    expect(mockChart.setOption.mock.lastCall?.[0].series).toMatchObject([
      { name: 'Sales Δ', data: [8] },
      { name: 'Série 3', data: [2] },
    ])
    await act(() => changeLanguage('ar'))
    const option = mockChart.setOption.mock.lastCall?.[0]
    const numbers = new Intl.NumberFormat('ar')
    expect(option.series).toMatchObject([
      { name: 'Sales Δ', data: [8] },
      { name: `سلسلة ${numbers.format(3)}`, data: [2] },
    ])
    expect(option.yAxis.axisLabel.formatter(1234.5)).toBe(numbers.format(1234.5))
    expect(option.tooltip.valueFormatter(1234.5)).toBe(numbers.format(1234.5))
    expect(mockInit).toHaveBeenCalledTimes(1)
    expect(mockChart.dispose).not.toHaveBeenCalled()
    for (const type of ['pie', 'bar', 'line'] as const) {
      await act(async () =>
        root.render(
          <DataTableChart
            columns={['Month', 'Sales']}
            rows={[
              ['June', '-0'],
              ['July', '4'],
            ]}
            types={['text', 'number']}
            config={{ type, xColumn: 0, yColumns: [1] }}
          />,
        ),
      )
      const filtered = mockChart.setOption.mock.lastCall?.[0]
      expect(filtered.series[0].data).toMatchObject([{ rowIndex: 1, value: 4 }])
      if (type !== 'pie') {
        expect(filtered.xAxis.data).toEqual(['July'])
      }
    }
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})
