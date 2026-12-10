/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import InfiniteCalendar from './InfiniteCalendar'

jest.mock('@/Utils', () => ({ isMobileScreen: () => false }))
jest.mock('../InfiniteScroller/InfiniteScroller', () => ({
  InfinteScroller: ({ children }: { children: React.ReactNode }) => children,
}))

it('localises the Daily Notes calendar in place and preserves its date selection', async () => {
  const date = new Date(2026, 1, 16, 12)
  jest.useFakeTimers().setSystemTime(date)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const select = jest.fn()
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  try {
    initializeI18n()
    await changeLanguage('en-US')
    act(() => root.render(<InfiniteCalendar activityType="created" activities={[]} onDateSelect={select} />))
    const february = container.querySelector('#month-2026-1')!
    expect(container.textContent).toContain('February 2026')
    expect(february.querySelector('[title]')?.textContent).toBe('Sun')
    expect(february.querySelector('.cursor-pointer')?.textContent).toBe('1')
    const selectedCell = [...february.querySelectorAll('.cursor-pointer')].find((cell) => cell.textContent === '16')

    await act(() => changeLanguage('ar'))
    const month = new Intl.DateTimeFormat('ar', { calendar: 'gregory', month: 'long', year: 'numeric' }).format(date)
    const saturday = new Intl.DateTimeFormat('ar', { weekday: 'long' }).format(new Date(2026, 0, 31))
    expect(container.textContent).toContain(month)
    expect(container.querySelector('#month-2026-1')).toBe(february)
    expect(february.querySelector('[title]')?.getAttribute('title')).toBe(saturday)
    expect(february.querySelector('.cursor-pointer')?.textContent).toBe(new Intl.NumberFormat('ar').format(31))
    const cell = Array.from(february.querySelectorAll<HTMLDivElement>('.cursor-pointer')).find(
      (element) => element.textContent === new Intl.NumberFormat('ar').format(16),
    )
    expect(cell).toBe(selectedCell)
    act(() => cell?.click())
    expect(select).toHaveBeenCalledWith(new Date(2026, 1, 16))
  } finally {
    act(() => root.unmount())
    container.remove()
    environment.IS_REACT_ACT_ENVIRONMENT = previous
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
