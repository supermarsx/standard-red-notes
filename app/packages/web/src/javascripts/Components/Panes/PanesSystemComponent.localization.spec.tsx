/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { AppPaneId } from './AppPaneMetadata'
import PanesSystemComponent from './PanesSystemComponent'

const mockApplication = {
  getPreference: (_key: PrefKey, fallback: unknown) => fallback,
  addEventObserver: () => () => undefined,
  setPreference: jest.fn(),
}
const mockPanes = { panes: [AppPaneId.Assistant] }
const mockDesktop = { isTabletOrMobile: false, isTablet: false, isMobile: false }

jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('./ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => mockPanes }))
jest.mock('@/Hooks/useIsTabletOrMobileScreen', () => ({ __esModule: true, default: () => mockDesktop }))
jest.mock('@/Hooks/usePreference', () => ({
  __esModule: true,
  default: () => undefined,
  useLocalPreference: () => [undefined],
}))
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))
jest.mock('@/Utils/ErrorBoundary', () => ({ ErrorBoundary: ({ children }: { children: React.ReactNode }) => children }))
jest.mock('../ContentListView/ContentListView', () => () => null)
jest.mock('../Tags/Navigation', () => () => null)
jest.mock('../NoteGroupView/EditorPane', () => () => null)
jest.mock('../Constellation/ConstellationView', () => () => null)
jest.mock('../Dashboard/DashboardView', () => () => null)
jest.mock('../Home/HomeView', () => () => null)
jest.mock('../RemindersAggregate/RemindersView', () => () => null)
jest.mock('../CalendarAggregate/CalendarAggregateView', () => () => null)
jest.mock('../TodoAggregate/TodoView', () => () => null)
jest.mock('../TodoAggregate/TodoChecklistEditorOwner', () => ({ TodoChecklistEditorOwnerHost: () => null }))
jest.mock('../Research/ResearchView', () => () => null)
jest.mock('../Bookmarks/BookmarksView', () => () => null)
jest.mock('./PersistentAssistantPane', () => ({
  __esModule: true,
  default: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the focused assistant resizer and its pending failure without writing the width again', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  let rejectSave!: (error: Error) => void
  mockApplication.setPreference.mockImplementationOnce(() => new Promise<void>((_, reject) => (rejectSave = reject)))
  const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<PanesSystemComponent />))
    const handle = container.querySelector<HTMLElement>('[role=separator]')!
    expect(handle.getAttribute('aria-label')).toBe('Resize assistant panel')
    expect(handle.title).toBe('Resize assistant panel')
    expect(handle.getAttribute('aria-valuenow')).toBe('400')
    handle.focus()
    act(() => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    expect(handle.getAttribute('aria-valuenow')).toBe('424')
    expect(mockApplication.setPreference).toHaveBeenCalledWith(PrefKey.AssistantPanelWidth, 424)

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[role=separator]')).toBe(handle)
    expect(document.activeElement).toBe(handle)
    expect(handle.getAttribute('aria-label')).toBe('Redimensionar o painel do assistente')
    expect(handle.title).toBe('Redimensionar o painel do assistente')
    expect(handle.getAttribute('aria-valuenow')).toBe('424')
    expect(mockApplication.setPreference).toHaveBeenCalledTimes(1)

    const failure = new Error('test-only pending save failure')
    await act(async () => rejectSave(failure))
    expect(logged).toHaveBeenCalledWith(failure)
    expect(jest.mocked(addLocalizedToast).mock.lastCall?.[1]().message).toBe(
      'Não foi possível guardar o tamanho do painel do assistente.',
    )
  } finally {
    await act(async () => root.unmount())
    container.remove()
    logged.mockRestore()
    await changeLanguage('en-US')
  }
})
