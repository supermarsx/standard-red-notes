/** @jest-environment jsdom */

/** Mount the real workspace with the tab strip configured to stay visible. */

import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act, createElement, createRef, ReactElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { WebApplication } from '@/Application/WebApplication'
import { AppPaneId } from '../Panes/AppPaneMetadata'

const noop = () => undefined

// The tab bar is the subject, so it stays real. Everything NoteGroupView renders
// *below* the bar is content we don't assert on and each drags a large dependency
// tree, so stub those.
const stub = (testId: string) => ({
  __esModule: true,
  default: () => createElement('div', { 'data-testid': testId }),
})
jest.mock('../MultipleSelectedNotes/MultipleSelectedNotes', () => stub('multiple-selected-notes'))
jest.mock('../MultipleSelectedFiles/MultipleSelectedFiles', () => stub('multiple-selected-files'))
jest.mock('../NoteView/NoteView', () => stub('note-view'))
jest.mock('../FileView/FileView', () => stub('file-view'))
jest.mock('../NoteView/NoteConflictResolutionModal/NoteConflictResolutionView', () => stub('conflict-view'))
jest.mock('./TilesToolbar', () => stub('tiles-toolbar'))
jest.mock('./EmptyTabView', () => stub('empty-tab-view'))
jest.mock('./PaneViewTabRoutes', () => ({
  __esModule: true,
  PANE_VIEW_TAB_ROUTES: { [AppPaneId.NotesExplorer]: stub('notes-explorer').default },
}))
jest.mock('@/Hooks/useLifecycleAnimation', () => {
  const setElement = () => undefined
  return { useLifecycleAnimation: ({ open }: { open: boolean }) => [open, setElement] }
})

import NoteGroupView from './NoteGroupView'
import ApplicationProvider from '../ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type FakeController = { runtimeId: string; item?: { uuid: string; title: string } }

const makeApplication = (controllers: FakeController[], isInMobileView = false) => {
  const application = {
    isStarted: () => false,
    isLaunched: () => false,
    getPreference: () => false,
    addEventObserver: () => noop,
    itemControllerGroup: {
      isRetainedForCollaboration: jest.fn().mockReturnValue(false),
      itemControllers: controllers,
      addOpeningChangeObserver: (callback: (opening: boolean) => void) => {
        callback(false)
        return noop
      },
      activeItemViewController: controllers[0],
      // The real group notifies on registration-relevant changes; fire once
      // immediately so the view picks up `itemControllers` the way it does in app.
      addActiveControllerChangeObserver: (callback: () => void) => {
        callback()
        return noop
      },
      setActiveItemController: noop,
      closeItemController: noop,
    },
    notesController: { selectedNotesCount: controllers.length ? 1 : 0 },
    itemListController: {
      selectedFilesCount: 0,
      selectedFiles: [],
      firstSelectedItem: undefined,
      openNoteInNewTile: async () => undefined,
      openNewNoteInNewTile: async () => undefined,
    },
    paneController: {
      currentPane: 'editor',
      isInMobileView,
      viewTabs: [],
      activeViewTabId: undefined,
      setActiveViewTab: noop,
      closeViewTab: noop,
    },
    // Consumed by the (closed) context-menu Popover inside the tab bar.
    addAndroidBackHandlerEventListener: () => noop,
    setAndroidBackHandlerFallbackListener: noop,
    addNativeMobileEventListener: () => noop,
  } as unknown as WebApplication

  return { application }
}

let container: HTMLDivElement
let root: Root

const mount = (element: ReactElement, application: WebApplication) => {
  act(() => {
    root.render(
      createElement(ApplicationProvider, {
        application,
        children: createElement(AndroidBackHandlerProvider, { application, children: element }),
      }),
    )
  })
}

beforeAll(() => {
  initializeI18n()
})

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: () => false,
    }),
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const addButton = () => container.querySelector('button[aria-label="New note tab"]') as HTMLButtonElement | null
const splitButton = () =>
  container.querySelector('button[aria-label="Split: show notes side by side"]') as HTMLButtonElement | null

describe('editor tab bar with no tabs open', () => {
  it('keeps the explorer available when multiple rows are selected', () => {
    const { application } = makeApplication([])
    const view = createRef<NoteGroupView>()
    mount(createElement(NoteGroupView, { application, ref: view }), application)
    const id = AppPaneId.NotesExplorer
    act(() =>
      view.current!.setState({
        viewTabs: [{ id, paneId: id, kind: 'pane', title: 'Notes', icon: 'notes' }],
        activeViewTabId: id,
        showMultipleSelectedNotes: true,
      }),
    )
    expect(container.querySelector('[data-testid="notes-explorer"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="multiple-selected-notes"]')).toBeNull()
  })

  it('retains the exact hidden editor node while opening a successor, without turning retention into a split view', () => {
    const first = { runtimeId: 'first', item: { uuid: 'first-note', title: 'First' } }
    const second = { runtimeId: 'second', item: { uuid: 'second-note', title: 'Second' } }
    const { application } = makeApplication([first])
    const view = createRef<NoteGroupView>()
    mount(createElement(NoteGroupView, { application, ref: view }), application)
    const oldEditor = container.querySelector('[data-testid="file-view"]')!
    jest
      .mocked(application.itemControllerGroup.isRetainedForCollaboration)
      .mockImplementation((controller) => controller.runtimeId === 'first')
    act(() => view.current!.setState({ controllers: [first, second] as never, activeControllerRuntimeId: 'second' }))
    expect(container.querySelectorAll('[data-testid="file-view"]')).toHaveLength(2)
    expect(container.querySelector('[data-testid="file-view"]')).toBe(oldEditor)
    expect(oldEditor.parentElement?.parentElement?.hidden).toBe(true)
    expect(container.textContent).toContain('Pending sync')
    expect(container.querySelector('[data-testid="tiles-toolbar"]')).toBeNull()
  })
  it('still renders the tab bar', () => {
    const { application } = makeApplication([])
    mount(createElement(NoteGroupView, { application }), application)

    const tablist = container.querySelector('[role="tablist"]')
    expect(tablist).not.toBeNull()
    // Nothing to show as a tab, but the bar and its controls are there.
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0)
  })

  it('omits the duplicate new-note action', () => {
    const { application } = makeApplication([])
    mount(createElement(NoteGroupView, { application }), application)
    expect(addButton()).toBeNull()
  })

  it('keeps the split toggle disabled and translates its reason without remounting', async () => {
    const { application } = makeApplication([])
    mount(createElement(NoteGroupView, { application }), application)

    const split = splitButton()
    // Present, not hidden: the user asked for unavailable rather than absent.
    expect(split).not.toBeNull()
    expect((split as HTMLButtonElement).disabled).toBe(true)
    expect((split as HTMLButtonElement).getAttribute('title')).toBe('Open a tab to split')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(split?.getAttribute('title')).toBe('Abra um separador para dividir a vista')
      expect(split?.disabled).toBe(true)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})

describe('editor tab bar with a tab open', () => {
  const controllers: FakeController[] = [{ runtimeId: 'a', item: { uuid: 'uuid-a', title: 'Alpha' } }]

  it('renders the tab and enables the split toggle', () => {
    const { application } = makeApplication(controllers)
    mount(createElement(NoteGroupView, { application }), application)

    const tabs = container.querySelectorAll('[role="tab"]')
    expect(tabs).toHaveLength(1)
    expect(tabs[0].textContent).toContain('Alpha')

    const split = splitButton()
    expect(split).not.toBeNull()
    expect((split as HTMLButtonElement).disabled).toBe(false)
    expect((split as HTMLButtonElement).getAttribute('title')).toBe('Split: show notes side by side')
  })

  it('keeps the split toggle disabled on mobile, with a mobile-specific reason', () => {
    const { application } = makeApplication(controllers, true)
    mount(createElement(NoteGroupView, { application }), application)

    const split = splitButton()
    expect((split as HTMLButtonElement).disabled).toBe(true)
    expect((split as HTMLButtonElement).getAttribute('title')).toBe('Splitting is unavailable on small screens')
  })

  it('localizes close actions for tiles and named tabs without changing the note title', async () => {
    const { application } = makeApplication([
      ...controllers,
      { runtimeId: 'b', item: { uuid: 'uuid-b', title: 'Beta' } },
    ])
    const view = createRef<NoteGroupView>()
    mount(createElement(NoteGroupView, { application, ref: view }), application)
    act(() => {
      view.current!.setState({
        viewTabs: [
          { id: 'comparison', kind: 'conflict', noteUuid: 'uuid-a', title: 'Imported comparison', icon: 'merge' },
        ],
      })
    })
    const closeTile = container.querySelector('button[aria-label="Close tile"]')
    // A conflict tab is titled after its note; with no item manager, the stored title.
    const closeTab = container.querySelector('button[aria-label="Close Conflicts: Imported comparison"]')
    const closeNote = container.querySelector('button[aria-label="Close note"]')
    expect(closeTile).not.toBeNull()
    expect(closeTab).not.toBeNull()
    expect(closeNote).not.toBeNull()
    try {
      await act(() => changeLanguage('ru'))
      expect(closeTile?.getAttribute('aria-label')).toBe('Закрыть панель')
      expect(closeTab?.getAttribute('aria-label')).toBe('Закрыть Конфликты: Imported comparison')
      expect(closeNote?.getAttribute('aria-label')).toBe('Закрыть заметку')
      expect(container.textContent).toContain('Alpha')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})

describe('compact workspace controls', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  })
  afterEach(() => jest.useRealTimers())
  it('compacts during body focus and input, and expands when the tab strip receives focus', () => {
    const { application } = makeApplication([{ runtimeId: 'a', item: { uuid: 'a', title: 'Alpha' } }])
    mount(createElement(NoteGroupView, { application }), application)
    const body = document.createElement('div')
    body.setAttribute('data-note-editor-body', '')
    const input = document.createElement('textarea')
    body.append(input)
    container.querySelector('.grid')!.append(body)
    act(() => input.focus())
    expect(container.querySelector('.note-tab-bar')?.hasAttribute('data-compact')).toBe(false)
    act(() => jest.advanceTimersByTime(5000))
    expect(container.querySelector('.note-tab-bar')?.getAttribute('data-compact')).toBe('true')
    expect(container.querySelector('.note-tab-bar')?.getAttribute('data-density')).toBe('compact')
    act(() => jest.advanceTimersByTime(5000))
    expect(container.querySelector('.note-tab-bar')?.getAttribute('data-density')).toBe('minimal')
    const bar = container.querySelector('.note-tab-bar')!
    act(() => bar.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
    act(() => jest.advanceTimersByTime(1999))
    expect(bar.getAttribute('data-density')).toBe('minimal')
    act(() => jest.advanceTimersByTime(1))
    expect(bar.getAttribute('data-density')).toBe('full')
    act(() => bar.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: input })))
    act(() => jest.advanceTimersByTime(2000))
    expect(bar.getAttribute('data-density')).toBe('minimal')
    act(() => splitButton()?.focus())
    expect(container.querySelector('.note-tab-bar')?.hasAttribute('data-compact')).toBe(false)
    act(() => input.dispatchEvent(new Event('input', { bubbles: true })))
    act(() => jest.advanceTimersByTime(5000))
    expect(container.querySelector('.note-tab-bar')?.getAttribute('data-compact')).toBe('true')
  })

  it('offers all layouts next to Split without a second toolbar row and preserves mounted note views', () => {
    const { application } = makeApplication([
      { runtimeId: 'a', item: { uuid: 'a', title: 'Alpha' } },
      { runtimeId: 'b', item: { uuid: 'b', title: 'Beta' } },
    ])
    mount(createElement(NoteGroupView, { application }), application)
    const split = splitButton()!
    const menu = container.querySelector<HTMLButtonElement>('[aria-label="Tab and tile layouts"]')!
    expect(split.nextElementSibling).toBe(menu)
    expect(container.querySelector('[data-testid="tiles-toolbar"]')).toBeNull()
    act(() => menu.click())
    const rows = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find((button) =>
      button.textContent?.startsWith('Rows'),
    )!
    expect(rows).toBeDefined()
    act(() => rows.click())
    expect(localStorage.getItem('srn_editor_tile_layout')).toBe('rows')
    expect(container.querySelectorAll('[data-testid="file-view"]')).toHaveLength(2)
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2)
  })
})

describe('editor first render before mount subscriptions', () => {
  const initialMarkup = (application: WebApplication) =>
    renderToStaticMarkup(
      createElement(ApplicationProvider, {
        application,
        children: createElement(AndroidBackHandlerProvider, {
          application,
          children: createElement(NoteGroupView, { application }),
        }),
      }),
    )
  const gridClass = (markup: string) => markup.match(/class="([^"]*\bgrid\b[^"]*)"/)?.[1] ?? ''
  it('shows the loading skeleton only during a real pending controller open and clears it on completion', () => {
    const { application } = makeApplication([])
    let notify!: (opening: boolean) => void
    const remove = jest.fn()
    Object.assign(application.itemControllerGroup, {
      isOpeningItemController: true,
      addOpeningChangeObserver: (callback: (opening: boolean) => void) => {
        notify = callback
        callback(true)
        return remove
      },
    })
    expect(initialMarkup(application)).toContain('aria-busy="true"')
    mount(createElement(NoteGroupView, { application }), application)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    act(() => notify(false))
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    act(() => root.render(null))
    expect(remove).toHaveBeenCalledTimes(1)
  })
  it('does not cover an intentional active empty tab with pending-open loading', () => {
    const { application } = makeApplication([])
    Object.assign(application.itemControllerGroup, { isOpeningItemController: true })
    Object.assign(application.paneController, {
      viewTabs: [{ id: 'empty', kind: 'empty', title: 'Empty tab', icon: 'add' }],
      activeViewTabId: 'empty',
    })
    expect(initialMarkup(application)).not.toContain('aria-busy="true"')
  })
  it('renders existing controller content and active tab in the first paint', () => {
    const { application } = makeApplication([{ runtimeId: 'ready', item: { uuid: 'ready-note', title: 'Ready note' } }])
    const observe = jest.spyOn(application.itemControllerGroup, 'addActiveControllerChangeObserver')
    const markup = initialMarkup(application)
    expect(observe).not.toHaveBeenCalled()
    expect(markup).toContain('data-testid="file-view"')
    expect(markup).toContain('Ready note')
    expect(markup).toContain('aria-selected="true"')
    expect(gridClass(markup)).toContain('bg-default')
  })
  it('renders an existing active view tab immediately rather than an empty editor grid', () => {
    const { application } = makeApplication([])
    Object.assign(application.paneController, {
      viewTabs: [{ id: 'empty', kind: 'empty', title: 'Empty tab', icon: 'add' }],
      activeViewTabId: 'empty',
    })
    expect(initialMarkup(application)).toContain('data-testid="empty-tab-view"')
  })
  it('uses separators only for a real split and keeps intentional zero tabs neutral', () => {
    const { application } = makeApplication([])
    const markup = initialMarkup(application)
    expect(gridClass(markup)).toContain('bg-default')
    expect(markup).not.toContain('aria-busy="true"')
    const split = makeApplication([{ runtimeId: 'first' }, { runtimeId: 'second' }]).application
    localStorage.setItem('srn_editor_tile_layout', 'columns')
    expect(gridClass(initialMarkup(split))).toContain('bg-border')
    Object.assign(split.paneController, { isInMobileView: true })
    expect(gridClass(initialMarkup(split))).not.toContain('bg-border')
  })
})
