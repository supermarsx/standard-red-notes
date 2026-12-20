/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { SystemViewId } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('@/Components/Icon/Icon', () => ({
  __esModule: true,
  default: () => null,
}))

const mockApplication = {
  items: {
    streamItems: jest.fn(() => () => undefined),
    numberOfNotesWithConflicts: jest.fn(() => 0),
  },
}

jest.mock('../ApplicationProvider', () => ({
  useApplication: () => mockApplication,
}))

import SmartViewsList from './SmartViewsList'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

type TestView = { uuid: string; title: string; iconString: string }

const view = (uuid: string, title: string): TestView => ({ uuid, title, iconString: 'notes' })

const ALL_NOTES = view(SystemViewId.AllNotes, 'All notes')
const FILES = view(SystemViewId.Files, 'Files')
const ARCHIVED = view(SystemViewId.ArchivedNotes, 'Archived')
const USER_VIEW = view('user-smart-view', 'My work')

describe('SmartViewsList — the Files system view is not a sidebar entry', () => {
  let container: HTMLDivElement
  let root: Root

  const renderList = async (views: TestView[], isSearching = false) => {
    const navigationController = {
      smartViews: views,
      isSearching,
      selected: undefined,
      editingTag: undefined,
      allNotesCount: 12,
      setSelectedTag: jest.fn(async () => undefined),
      save: jest.fn(async () => undefined),
      remove: jest.fn(async () => undefined),
    }

    await act(async () => {
      root.render(
        createElement(SmartViewsList, {
          navigationController: navigationController as never,
          featuresController: {} as never,
          setEditingSmartView: jest.fn(),
        }),
      )
    })
  }

  /** The real rendered row titles, read out of the DOM the component actually produced. */
  const renderedRows = () =>
    Array.from(container.querySelectorAll('[id^="react-tag-"]')).map((element) => ({
      id: element.id,
      title: element.textContent,
    }))

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('omits the Files row while still rendering every other view', async () => {
    await renderList([ALL_NOTES, FILES, ARCHIVED, USER_VIEW])

    const rows = renderedRows()

    expect(rows.map((row) => row.id)).toEqual([
      `react-tag-${SystemViewId.AllNotes}`,
      `react-tag-${SystemViewId.ArchivedNotes}`,
      'react-tag-user-smart-view',
    ])
    expect(rows.map((row) => row.title)).toEqual(['Notes', 'Archived', 'My work'])
  })

  it('renders no row whose title is Files, so the sidebar has a single Files affordance', async () => {
    await renderList([ALL_NOTES, FILES, ARCHIVED])

    expect(renderedRows().some((row) => row.title === 'Files')).toBe(false)
    expect(container.querySelector(`#react-tag-${SystemViewId.Files}`)).toBeNull()
  })

  it('still renders the All notes count beside the surviving rows', async () => {
    await renderList([ALL_NOTES, FILES])

    expect(container.textContent).toContain('12')
  })

  it('treats a Files-only list as empty while searching rather than rendering a blank section', async () => {
    await renderList([FILES], true)

    expect(renderedRows()).toHaveLength(0)
    expect(container.textContent).toContain('No smart views found. Try a different search.')
  })
})
