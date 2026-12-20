/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { observable, runInAction } from 'mobx'
import { ApplicationEvent, ApplicationStage, PreferencesService } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ApplicationProvider from '../ApplicationProvider'
import TagsSection from './TagsSection'

jest.mock('@/View/editorBehavior', () => ({ useEditorBehavior: () => ({ useSkeletonLoaders: false }) }))
jest.mock('./BulkOrganizeModal', () => () => null)
jest.mock('./TagsList', () => ({ __esModule: true, default: ({ type }: { type: string }) => <div data-list={type} /> }))
jest.mock('../KeyboardServiceProvider', () => ({
  useKeyboardService: () => ({ keyboardShortcutForCommand: () => undefined }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('restores independent sections with the workspace preference service and temporarily reveals search and creation', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const saved = new Map<string, string>()
  const workspace = async (id: string) => {
    const observers = { addObserver: () => () => {}, addEventObserver: () => () => {} }
    const preferences = new PreferencesService(
      {} as never,
      observers as never,
      {} as never,
      observers as never,
      {
        getValue: (key: string) => JSON.parse(saved.get(id + key) ?? '{}'),
        setValue: (key: string, value: unknown) => saved.set(id + key, JSON.stringify(value)),
      } as never,
      { publish: jest.fn(), addEventHandler: jest.fn() } as never,
    )
    await preferences.handleEvent({
      type: ApplicationEvent.ApplicationStageChanged,
      payload: { stage: ApplicationStage.StorageDecrypted_09 },
    })
    const navigationController = observable({
      visibleStarredTags: [],
      isSearching: false,
      hiddenFoldersCount: 0,
      hiddenTagsCount: 0,
      showHiddenNavigationItems: false,
      setShowHiddenNavigationItems(show: boolean) {
        this.showHiddenNavigationItems = show
      },
      editingFolder: undefined as object | undefined,
      editingTag: undefined as object | undefined,
      selectedLocation: 'all',
      createNewTemplate() {
        this.editingTag = {}
      },
      createNewFolderTemplate() {
        this.editingFolder = {}
      },
    })
    return {
      identifier: id,
      preferences,
      navigationController,
      addEventObserver: (fn: () => Promise<void>) => preferences.addEventObserver(fn),
    }
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let application = await workspace('first')
  const render = () =>
    act(async () =>
      root.render(
        <ApplicationProvider application={application as unknown as WebApplication}>
          <TagsSection />
        </ApplicationProvider>,
      ),
    )
  const disclosure = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  const rows = (type: string) => container.querySelector(`[data-list="${type}"]`)
  try {
    await render()
    await act(async () => disclosure('Collapse Folders').click())
    expect(rows('folders')).toBeNull()
    expect(rows('tags')).not.toBeNull()
    expect(disclosure('Expand Folders').getAttribute('aria-expanded')).toBe('false')
    await act(async () => disclosure('Collapse Topics').click())
    await act(() =>
      runInAction(() => {
        application.navigationController.isSearching = true
      }),
    )
    expect(rows('folders')).not.toBeNull()
    expect(rows('tags')).not.toBeNull()
    await act(async () => disclosure('Collapse Topics').click())
    await act(() =>
      runInAction(() => {
        application.navigationController.isSearching = false
      }),
    )
    expect(rows('folders')).toBeNull()
    expect(rows('tags')).toBeNull()
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label^="Create a new topic"]')!.click(),
    )
    expect(rows('tags')).not.toBeNull()
    expect(rows('folders')).toBeNull()
    await act(() =>
      runInAction(() => {
        application.navigationController.editingTag = undefined
      }),
    )
    await act(async () => disclosure('Expand Topics').click())
    application = await workspace('second')
    await render()
    expect(rows('folders')).not.toBeNull()
    expect(rows('tags')).not.toBeNull()
    application = await workspace('first')
    await render()
    expect(rows('folders')).toBeNull()
    expect(rows('tags')).not.toBeNull()
    await act(() => changeLanguage('pt-PT'))
    expect(disclosure('Expandir Pastas').getAttribute('aria-expanded')).toBe('false')

    await act(() => {
      runInAction(() => {
        application.navigationController.hiddenFoldersCount = 1
        application.navigationController.hiddenTagsCount = 1233
      })
    })
    const reveal = disclosure(`Mostrar pastas e tópicos ocultos (${new Intl.NumberFormat('pt-PT').format(1234)})`)
    expect(reveal).not.toBeNull()
    await act(() => changeLanguage('ar'))
    expect(disclosure(`إظهار المجلدات والمواضيع المخفية (${new Intl.NumberFormat('ar').format(1234)})`)).toBe(reveal)
    act(() => reveal.click())
    expect(application.navigationController.showHiddenNavigationItems).toBe(true)
    expect(disclosure('إيقاف إظهار المجلدات والمواضيع المخفية')).toBe(reveal)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
