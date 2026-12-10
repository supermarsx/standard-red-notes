/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { templateEntryForDate } from './CreateDailySections'
import { DailyItemCell } from './DailyItemCell'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('reformats a visible Daily row without changing its identity or activity date', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const date = new Date(2026, 0, 2, 15, 4)
  const section = templateEntryForDate(date)
  const onClick = jest.fn()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<DailyItemCell section={section} onClick={onClick} />))
    const row = container.firstElementChild as HTMLElement
    expect(row.textContent).toContain('Friday')
    expect(row.textContent).toContain('Fri2')

    await act(() => changeLanguage('ar'))
    expect(container.firstElementChild).toBe(row)
    expect(row.id).toBe(section.id)
    expect(row.textContent).toContain(new Intl.DateTimeFormat('ar', { weekday: 'short' }).format(date))
    expect(row.textContent).toContain(new Intl.NumberFormat('ar').format(date.getDate()))
    await act(async () => row.click())
    expect(onClick).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
