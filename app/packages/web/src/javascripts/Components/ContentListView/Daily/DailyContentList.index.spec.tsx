/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import type { ListableContentItem } from '../Types/ListableContentItem'
import DailyContentList from './DailyContentList'
import { createItemsByDateMapping, templateEntryForDate } from './CreateDailySections'

jest.mock('@/Utils', () => ({ isMobileScreen: () => false }))
jest.mock('../../Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => ({ toggleAppPane: jest.fn() }) }))
jest.mock('../../Panes/AppPaneMetadata', () => ({ AppPaneId: { Editor: 'editor' } }))
jest.mock('../InfiniteScroller/InfiniteScroller', () => ({
  InfinteScroller: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('./DailyItemCell', () => ({ DailyItemCell: () => null }))

const note = (uuid: string, created_at: Date) => ({ uuid, created_at }) as ListableContentItem

it('groups by local day at midnight, preserving input order and leap days', () => {
  const first = note('late', new Date(2024, 1, 29, 23, 59, 59))
  const second = note('early', new Date(2024, 1, 29, 0, 0))
  const next = note('next', new Date(2024, 2, 1, 0, 0))
  const mapping = createItemsByDateMapping([first, next, second])
  expect(mapping[templateEntryForDate(new Date(2024, 1, 29, 12)).id]).toEqual([first, second])
  expect(mapping[templateEntryForDate(new Date(2024, 2, 1, 12)).id]).toEqual([next])
})

it('indexes offscreen notes once across months and refreshes the calendar and selection together', async () => {
  const today = new Date(2026, 1, 16, 12)
  jest.useFakeTimers().setSystemTime(today)
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const onSelect = jest.fn().mockResolvedValue(undefined)
  const createNewNote = jest.fn()
  const controller = { webDisplayOptions: {}, createNewNote }
  const date = new Date(2026, 0, 6, 23, 59)
  const dayReads = jest.spyOn(date, 'getFullYear')
  const format = jest.spyOn(date, 'toLocaleDateString')
  const items = [note('today', today), ...Array.from({ length: 5000 }, (_, i) => note('past-' + i, date))]
  const render = async (list: ListableContentItem[]) =>
    act(async () =>
      root.render(
        <DailyContentList
          items={list}
          itemListController={controller as never}
          onSelect={onSelect}
          selectedTag={{ uuid: 'daily' } as never}
          selectedUuids={new Set()}
        />,
      ),
    )
  const januarySixth = () =>
    Array.from(container.querySelectorAll<HTMLElement>('#month-2026-0 .cursor-pointer')).find(
      (day) => day.textContent === '6',
    )!
  try {
    initializeI18n()
    await changeLanguage('en-US')
    await render(items)
    expect(container.querySelectorAll('[id^="month-"]')).toHaveLength(5)
    expect(januarySixth().classList.contains('bg-danger-light')).toBe(true)
    await render(items)
    expect(dayReads).toHaveBeenCalledTimes(5000)
    expect(format).not.toHaveBeenCalled()
    await act(async () => januarySixth().click())
    expect(onSelect).toHaveBeenLastCalledWith(items[1], false)
    expect(dayReads).toHaveBeenCalledTimes(5000)
    await render([items[0]])
    expect(januarySixth().classList.contains('bg-danger-light')).toBe(false)
    await act(async () => januarySixth().click())
    expect(createNewNote).toHaveBeenCalledWith(undefined, new Date(2026, 0, 6), 'editor')
  } finally {
    act(() => root.unmount())
    container.remove()
    jest.restoreAllMocks()
    environment.IS_REACT_ACT_ENVIRONMENT = previous
    jest.useRealTimers()
  }
})
