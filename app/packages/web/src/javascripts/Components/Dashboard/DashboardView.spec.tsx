/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { CalendarEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import DashboardView from './DashboardView'

const mockPresentPane = jest.fn()

jest.mock('../Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: mockPresentPane }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

it('updates dashboard numbers, dates and accessible labels live without changing user data or actions', async () => {
  await changeLanguage('en-US')
  const editedAt = new Date('2026-03-19T13:45:00Z')
  const loginAt = new Date('2026-03-20T14:00:00Z')
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-04-04T00:00:00Z'))
  const titled = {
    uuid: 'shown-note',
    // A user title matching the old fallback must remain a user title.
    title: 'Untitled',
    text: Array.from({ length: 1_234 }, () => 'water').join(' '),
    preview_plain: 'User-written preview',
    created_at: new Date('2025-01-03T00:00:00Z'),
    userModifiedDate: editedAt,
  }
  const blank = {
    ...titled,
    uuid: 'blank-note',
    title: '',
    editorIdentifier: CalendarEditorIdentifier,
    preview_plain: 'Calendar: 2 events',
    text: '',
    userModifiedDate: new Date('2026-03-18T13:45:00Z'),
  }
  const getSessions = jest.fn(async () => ({ data: [{ created_at: loginAt.toISOString(), current: true }] }))
  const selectItemUsingInstance = jest.fn(async () => undefined)
  const keepActiveItemOpenForSystemView = jest.fn()
  const closeViewTab = jest.fn()
  const application = {
    sessions: { getUser: () => ({}) },
    getSessions,
    addEventObserver: () => () => undefined,
    items: {
      getItems: (kind: string) => (kind === ContentType.TYPES.Note ? [titled, blank] : []),
      findItem: (uuid: string) => [titled, blank].find((item) => item.uuid === uuid),
      streamItems: () => () => undefined,
    },
    itemListController: { selectItemUsingInstance, keepActiveItemOpenForSystemView },
    paneController: { closeViewTab },
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('main'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<DashboardView application={application} id="dashboard" />))
    expect(container.textContent).toContain('Total words')
    expect(container.textContent).toContain('1,234')
    expect(container.textContent).toContain('1 year and 3 months')
    expect(container.textContent).toContain('Untitled note')
    expect(container.textContent).toContain('Calendar events: 2')
    const [library] = Array.from(container.querySelectorAll('section'))
    const firstCard = library.querySelector('.shadow-sm')
    const noteButton = container.querySelector<HTMLButtonElement>('li button')!
    const close = container.querySelector<HTMLButtonElement>('button[aria-label="Close dashboard"]')!

    await act(async () => changeLanguage('ar'))

    const locale = 'ar'
    const formatUnit = (count: number, unit: 'year' | 'month') =>
      new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(count)
    const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' })
    expect(container.textContent).toContain('إجمالي الكلمات')
    expect(container.textContent).toContain(new Intl.NumberFormat(locale).format(1_234))
    expect(container.textContent).toContain(
      new Intl.ListFormat(locale).format([formatUnit(1, 'year'), formatUnit(3, 'month')]),
    )
    expect(container.textContent).toContain(dateFormat.format(editedAt))
    expect(container.textContent).toContain(dateFormat.format(loginAt))
    expect(container.textContent).toContain('ملاحظة بلا عنوان')
    expect(container.textContent).toContain(`أحداث التقويم: ${new Intl.NumberFormat(locale).format(2)}`)
    expect(document.getElementById(library.getAttribute('aria-labelledby')!)?.textContent).toBe('المكتبة')
    expect(library.querySelector('.shadow-sm')).toBe(firstCard)
    expect(container.querySelector('li button')).toBe(noteButton)
    expect(noteButton.querySelector('bdi')?.textContent).toBe('Untitled')
    expect(noteButton.textContent).toContain('User-written preview')
    expect(close.getAttribute('aria-label')).toBe('إغلاق لوحة التحكم')
    expect(close.title).toBe('إغلاق')
    expect(getSessions).toHaveBeenCalledTimes(1)

    await act(async () => noteButton.click())
    expect(keepActiveItemOpenForSystemView).toHaveBeenCalledWith(titled.uuid)
    expect(selectItemUsingInstance).toHaveBeenCalledWith(titled, true)
    expect(mockPresentPane).toHaveBeenCalledWith(AppPaneId.Editor)
    await act(async () => close.click())
    expect(closeViewTab).toHaveBeenCalledWith(AppPaneId.Dashboard)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
