import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, PrefKey, type SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { DEFAULT_MAX_NOTES, requestCurrentNotePlan, requestOrganizePlan } from '@/Assistant/autoOrganize'
import { AssistantCompletionError, assistantProviderFailure } from '@/Assistant/AssistantCompletionError'
import { assistantHttpErrorDescription } from '@/Assistant/AssistantHttpError'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import type { ModalAction } from '../Modal/Modal'
import AutoOrganizeModal from './AutoOrganizeModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Keep the modal body and action bindings real while isolating the animated overlay.
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, actions, children }: { title: string; actions: ModalAction[]; children: ReactNode }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions.map((action) => (
        <button key={action.type} type="button" disabled={action.disabled} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
    </section>
  ),
}))
jest.mock('@/Assistant/autoOrganize', () => ({
  ...jest.requireActual('@/Assistant/autoOrganize'),
  requestCurrentNotePlan: jest.fn(),
  requestOrganizePlan: jest.fn(),
}))
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))

const activeNote = {
  uuid: 'first-note',
  title: 'Untouched author title',
  text: 'Untouched author body.',
  noteType: NoteType.Plain,
} as SNNote

const setup = (mode: 'current-note' | 'all-notes' = 'current-note', notes = [activeNote]) => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const existingFolder = { title: 'Folder from provider' }
  const existingTag = { title: 'Topic from provider' }
  const changeItem = jest.fn().mockResolvedValue(undefined)
  const addTagToItem = jest.fn().mockResolvedValue(undefined)
  const sync = jest.fn().mockResolvedValue(undefined)
  const close = jest.fn()
  const application = {
    getPreference: (key: PrefKey, fallback: unknown) => (key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback),
    hasAccount: () => true,
    items: { getDisplayableTags: () => [existingTag], getDisplayableNotes: () => notes },
    navigationController: { folders: [existingFolder] },
    mutator: { changeItem },
    linkingController: { addTagToItem },
    sync: { sync },
  } as unknown as WebApplication
  const mount = () =>
    act(async () =>
      root.render(<AutoOrganizeModal isOpen application={application} note={activeNote} mode={mode} close={close} />),
    )
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label)!
  const dispose = async () => {
    await act(async () => root.unmount())
    container.remove()
  }
  return {
    application,
    container,
    mount,
    button,
    dispose,
    addTagToItem,
    changeItem,
    sync,
    close,
    existingFolder,
    existingTag,
  }
}

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.clearAllMocks()
})

afterEach(async () => {
  await changeLanguage('en-US')
})

it('waits for consent, preserves an in-flight plan through language changes, and applies the same plan once', async () => {
  const mounted = setup()
  let settle!: (plan: { folder: string; tags: string[] }) => void
  jest.mocked(requestCurrentNotePlan).mockImplementationOnce(() => new Promise((resolve) => (settle = resolve)))
  try {
    await mounted.mount()
    expect(mounted.container.textContent).toContain('sends this note’s title and text')
    expect(mounted.button('Apply plan').disabled).toBe(true)
    await act(async () => changeLanguage('en-GB'))
    expect(mounted.container.querySelector('h1')?.textContent).toBe('Auto-organise note')
    expect(mounted.container.textContent).toContain('the Bin')
    expect(requestCurrentNotePlan).not.toHaveBeenCalled()
    expect(requestOrganizePlan).not.toHaveBeenCalled()

    await act(async () => mounted.button('Generate plan').click())
    const planning = mounted.button('Planning…')
    expect(planning.disabled).toBe(true)
    expect(requestCurrentNotePlan).toHaveBeenCalledWith(
      mounted.application,
      {
        title: activeNote.title,
        plaintext: activeNote.text,
        existingFolders: [mounted.existingFolder.title],
        existingTags: [mounted.existingTag.title],
      },
      { signal: expect.any(AbortSignal) },
    )
    const signal = jest.mocked(requestCurrentNotePlan).mock.calls[0][2]?.signal
    await act(async () => changeLanguage('pt-PT'))
    expect(mounted.button('A planear…')).toBe(planning)
    expect(mounted.button('Aplicar plano').disabled).toBe(true)
    expect(signal?.aborted).toBe(false)
    expect(requestCurrentNotePlan).toHaveBeenCalledTimes(1)

    await act(async () => settle({ folder: mounted.existingFolder.title, tags: [mounted.existingTag.title] }))
    const noteTitle = [...mounted.container.querySelectorAll('bdi')].find(
      (node) => node.textContent === activeNote.title,
    )
    expect(noteTitle).toBeDefined()
    expect(mounted.container.textContent).toContain('Notas com atribuições: 1')
    expect(mounted.container.textContent).toContain(mounted.existingTag.title)
    expect(mounted.changeItem).not.toHaveBeenCalled()
    expect(mounted.addTagToItem).not.toHaveBeenCalled()
    expect(mounted.sync).not.toHaveBeenCalled()

    await act(async () => changeLanguage('en-US'))
    expect([...mounted.container.querySelectorAll('bdi')]).toContain(noteTitle)
    expect(mounted.container.textContent).toContain('Notes with assignments: 1')
    await act(async () => mounted.button('Apply plan').click())
    expect(mounted.changeItem).toHaveBeenCalledTimes(1)
    expect(mounted.addTagToItem).toHaveBeenCalledWith(mounted.existingTag, activeNote, false)
    expect(mounted.sync).toHaveBeenCalledTimes(1)
    expect(requestCurrentNotePlan).toHaveBeenCalledTimes(1)
    expect(mounted.close).toHaveBeenCalledTimes(1)
    const copy = jest.mocked(addLocalizedToast).mock.calls[0][1]
    expect(copy().message).toContain('Notes organized: 1.')
    await act(async () => changeLanguage('pt-PT'))
    expect(copy().message).toContain('Notas organizadas: 1.')
  } finally {
    await mounted.dispose()
  }
})

it('localizes a library consent limit and partial-coverage summary without sending a second digest', async () => {
  const notes = [
    activeNote,
    ...Array.from({ length: DEFAULT_MAX_NOTES }, (_, index) => ({ ...activeNote, uuid: String(index) }) as SNNote),
  ]
  const mounted = setup('all-notes', notes)
  jest.mocked(requestOrganizePlan).mockResolvedValueOnce({
    folders: [mounted.existingFolder.title],
    tags: [],
    assignments: [{ id: activeNote.uuid, folder: mounted.existingFolder.title, tags: [] }],
  })
  try {
    await mounted.mount()
    expect(mounted.container.textContent).toContain(`up to ${DEFAULT_MAX_NOTES} notes`)
    expect(requestOrganizePlan).not.toHaveBeenCalled()
    await act(async () => mounted.button('Generate plan').click())
    expect(mounted.container.textContent).toContain('Notes skipped: 1.')
    await act(async () => changeLanguage('pt-PT'))
    expect(mounted.container.querySelector('h1')?.textContent).toBe('Organizar todas as notas automaticamente')
    expect(mounted.container.textContent).toContain('Notas ignoradas: 1.')
    expect(jest.mocked(requestOrganizePlan).mock.calls[0][1].validIds).toHaveLength(DEFAULT_MAX_NOTES)
    expect(requestOrganizePlan).toHaveBeenCalledTimes(1)
    expect(requestCurrentNotePlan).not.toHaveBeenCalled()
  } finally {
    await mounted.dispose()
  }
})

it('translates first-party failure guidance while retaining the provider-provided detail', async () => {
  const mounted = setup()
  const describe = await assistantHttpErrorDescription(
    {
      status: 429,
      headers: { get: () => 'text/plain' },
      text: async () => 'upstream quota marker',
    } as unknown as Response,
    'direct',
  )
  jest
    .mocked(requestCurrentNotePlan)
    .mockRejectedValueOnce(new AssistantCompletionError(assistantProviderFailure(describe)))
  try {
    await mounted.mount()
    await act(async () => mounted.button('Generate plan').click())
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain('Could not generate a plan:')
    await act(async () => changeLanguage('pt-PT'))
    const message = mounted.container.querySelector('[role="alert"]')?.textContent
    expect(message).toContain('Não foi possível gerar um plano:')
    expect(message).toContain('HTTP 429')
    expect(message).toContain('Mensagem do fornecedor: upstream quota marker')
    expect(requestCurrentNotePlan).toHaveBeenCalledTimes(1)
  } finally {
    await mounted.dispose()
  }
})

it('translates unexpected planning errors and allows a retry', async () => {
  const mounted = setup()
  jest.mocked(requestCurrentNotePlan).mockRejectedValueOnce(new Error('Internal planner error'))
  try {
    await mounted.mount()
    await act(async () => mounted.button('Generate plan').click())
    const alert = mounted.container.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe('Could not generate a plan.')
    await act(() => changeLanguage('pt-PT'))
    expect(alert?.textContent).toBe('Não foi possível gerar um plano.')
    expect(mounted.button('Planear novamente').disabled).toBe(false)
  } finally {
    await mounted.dispose()
  }
})
