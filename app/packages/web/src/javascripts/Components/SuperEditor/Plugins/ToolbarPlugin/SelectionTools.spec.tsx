/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { toastStore } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { createRoot, Root } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { useResponsiveAppPane } from '@/Components/Panes/ResponsivePaneProvider'
import SelectionTools from './SelectionTools'
import { captureSelectionSnapshot } from './SelectionReplacement'
import { publishAssistantDirective } from '@/Assistant/assistantDirectives'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
jest.mock('./SelectionReplacement', () => ({ captureSelectionSnapshot: jest.fn(() => ({ text: 'exact selection' })) }))
jest.mock('@/Assistant/assistantDirectives', () => ({
  publishAssistantDirective: jest.fn(() => ({ id: 'published' })),
}))
jest.mock('lexical', () => ({
  ...jest.requireActual('lexical'),
  $getRoot: () => ({ getTextContent: () => 'whole note text' }),
}))

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: jest.fn() }))
jest.mock('@/Components/Icon/Icon', () => ({
  __esModule: true,
  default: ({ type }: { type: string }) => <span data-icon={type} />,
  isIconEmoji: () => false,
}))
jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const application = {
  addEventObserver: jest.fn(() => () => undefined),
  getPreference: jest.fn((key: PrefKey, fallback: unknown) => {
    return key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback
  }),
  hasAccount: jest.fn(() => true),
  identifier: 'app',
  sessions: { getUser: () => ({ uuid: 'account' }) },
  items: { findItem: () => ({ uuid: 'note-1' }) },
  isAuthorizedToRenderItem: jest.fn(() => true),
}

describe('SelectionTools AI action subtabs', () => {
  let container: HTMLElement
  let root: Root

  beforeEach(async () => {
    initializeI18n()
    await changeLanguage('en-US')
    application.getPreference.mockImplementation((key: PrefKey, fallback: unknown) => {
      return key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback
    })
    application.hasAccount.mockReturnValue(true)
    application.isAuthorizedToRenderItem.mockReturnValue(true)
    jest.mocked(captureSelectionSnapshot).mockReturnValue({ text: 'exact selection' } as never)
    jest.mocked(publishAssistantDirective).mockReturnValue({ id: 'published' } as never)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    jest.mocked(useApplication).mockReturnValue(application as never)
    jest.mocked(useResponsiveAppPane).mockReturnValue({ presentPane: jest.fn() } as never)
    act(() => {
      // The only thing this spec's subject reads off the editor is `getRootElement`, used to
      // resolve the action popover's own `#super-editor`. Rendered outside any Super editor,
      // null is the honest answer and the popover falls back to `document.body`.
      root.render(<SelectionTools editor={{ getRootElement: () => null } as never} hasSelection noteUuid="note-1" />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    toastStore.set([])
    jest.clearAllMocks()
  })

  const actionLabels = () =>
    Array.from(container.querySelectorAll('[role="tabpanel"] button')).map((button) => button.textContent)

  const selectTab = (label: string) => {
    const tab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
      (candidate) => candidate.textContent === label,
    )
    expect(tab).toBeDefined()
    act(() => tab!.click())
  }

  it('renders icon-and-label subtabs with text review actions in the requested line order', () => {
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'))
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Text review', 'Transforms', 'Assistant', 'Checklist'])
    expect(tabs.map((tab) => tab.querySelector('[data-icon]')?.getAttribute('data-icon'))).toEqual([
      'pencil-filled',
      'arrows-sort-down',
      'assistant',
      'list-check',
    ])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(actionLabels()).toEqual(['Refine text', 'Expand text', 'Summarize with AI'])
  })

  it('switches to transforms and assistant directives without mixing groups', () => {
    selectTab('Transforms')
    expect(actionLabels()).toEqual(['Translate…', 'Organize'])

    selectTab('Assistant')
    expect(actionLabels()).toEqual(['Ask AI…', 'Explain with AI'])
  })
  it('routes replacement and checklist actions into chat without changing editor text', async () => {
    const refine = container.querySelector<HTMLButtonElement>('[aria-label="Refine text"]')!
    await act(async () => refine.click())
    expect(publishAssistantDirective).toHaveBeenCalledWith(
      expect.objectContaining({ noteUuid: 'note-1', selectedText: 'exact selection', contextKind: 'selection' }),
    )
    selectTab('Checklist')
    expect(actionLabels()).toEqual(['Organize checklist', 'Categorize items', 'Improve tasks', 'Split tasks'])
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Categorize items"]')!.click())
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({ instruction: expect.stringContaining('categories') }),
    )
  })

  it('relabels an open language picker and keeps the selected language and custom instructions canonical', async () => {
    application.getPreference.mockImplementation((key, fallback) => {
      if (key === PrefKey.AssistantSelectionActions) {
        return JSON.stringify({
          overrides: { translate: { prompt: 'MY TRANSLATION: {language}' } },
          custom: [{ id: 'custom:my-action', label: 'My own label', prompt: 'Keep my instruction.' }],
        })
      }
      return key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback
    })
    selectTab('Transforms')
    const button = (label: string) =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)!
    await act(async () => button('Translate…').click())
    const input = container.querySelector('input')!
    const typeLanguage = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await act(async () => typeLanguage('fr'))
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe('Transformações')
    expect(container.querySelector('input')).toBe(input)
    expect(input.value).toBe('fr')
    expect(input.placeholder).toBe('Introduza o idioma de destino ou escolha um da lista')
    const french = new Intl.DisplayNames('pt-PT', { type: 'language' }).of('fr')!
    await act(async () => button(french).click())
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instruction: expect.stringContaining('MY TRANSLATION: French'),
      }),
    )
    await act(async () => button('My own label').click())
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instruction: expect.stringContaining('Keep my instruction.'),
      }),
    )

    await act(async () => button('Traduzir…').click())
    const nextInput = container.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nextInput, 'Klingon')
      nextInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.textContent).toContain('Prima Enter para traduzir para «Klingon».')
    await act(async () => nextInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instruction: expect.stringContaining('MY TRANSLATION: Klingon'),
      }),
    )
  })

  it('reports publication and note-access failures in the active language', async () => {
    await act(() => changeLanguage('pt-PT'))
    const refine = container.querySelector<HTMLButtonElement>('[aria-label="Melhorar texto"]')!
    jest.mocked(publishAssistantDirective).mockReturnValueOnce(undefined as never)
    await act(async () => refine.click())
    const publicationToast = toastStore.get().at(-1)
    expect(publicationToast?.message).toBe('Não foi possível enviar o contexto da nota ao assistente.')
    application.isAuthorizedToRenderItem.mockReturnValueOnce(false)
    await act(async () => refine.click())
    const accessToast = toastStore.get().at(-1)
    expect(accessToast?.message).toBe('O assistente não tem acesso a esta nota.')
    await act(() => changeLanguage('en-US'))
    expect(toastStore.get().find((toast) => toast.id === publicationToast?.id)?.message).toBe(
      'The note context could not be sent to the Assistant.',
    )
    expect(toastStore.get().find((toast) => toast.id === accessToast?.id)?.message).toBe(
      'This note is not available to the Assistant.',
    )
  })

  it('uses this editor’s note when no text is selected, and rechecks read access before publishing', async () => {
    jest.mocked(captureSelectionSnapshot).mockReturnValueOnce(null)
    act(() =>
      root.render(
        <SelectionTools
          editor={{ getRootElement: () => null, getEditorState: () => ({ read: (fn: () => string) => fn() }) } as never}
          hasSelection={false}
          noteUuid="note-1"
        />,
      ),
    )
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Refine text"]')!.click())
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedText: 'whole note text', contextKind: 'note' }),
    )
    const count = jest.mocked(publishAssistantDirective).mock.calls.length
    application.isAuthorizedToRenderItem.mockReturnValueOnce(false)
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Refine text"]')!.click())
    expect(publishAssistantDirective).toHaveBeenCalledTimes(count)
  })
})
