import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { ClipPayload, RuntimeMessage, RuntimeMessageTypes } from '@/Clipper/message'
import { FeatureStatus, type SNNote } from '@standardnotes/snjs'
import { toastStore } from '@standardnotes/toast'
import ClipperView from './ClipperView'
import ClippedNoteView from './ClippedNoteView'
import { getSuperJSONFromClipPayload } from './getSuperJSONFromClipHTML'

const mockSend = jest.fn(async (_message: RuntimeMessage): Promise<ClipPayload | undefined> => undefined)
const mockActiveTabs = jest.fn(async () => [{ id: 0 }])
const mockApplication = {
  sessions: {
    getUser: () => ({ email: 'reader@example.test' }),
    refreshSessionIfExpiringSoon: async () => undefined,
  },
  features: { getFeatureStatus: () => FeatureStatus.Entitled },
  filesController: { uploadNewFile: jest.fn() },
  addEventObserver: () => () => undefined,
  user: { signOut: jest.fn().mockResolvedValue(undefined) },
  items: {
    createTemplateItem: jest.fn(),
  },
  mutator: {
    deleteItem: jest.fn().mockResolvedValue(undefined),
    insertItem: jest.fn(),
  },
  sync: {
    sync: jest.fn().mockResolvedValue(undefined),
    getRawSyncRequestForExternalUse: jest.fn(),
  },
}

jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
// Jest maps both package entry points to identity-obj-proxy.
jest.mock('@standardnotes/toast', () => ({
  ...jest.requireActual('@standardnotes/toast/src/index'),
  ...jest.requireActual('@standardnotes/styles/src/Alert/Alert'),
}))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => undefined }))
jest.mock('webextension-polyfill', () => ({
  tabs: { query: () => mockActiveTabs(), sendMessage: (_id: number, message: RuntimeMessage) => mockSend(message) },
  windows: { getCurrent: async () => ({ type: 'normal', incognito: false }) },
  storage: { local: { get: async () => ({}) } },
}))
jest.mock('../AccountMenu/MenuPaneSelector', () => ({ __esModule: true, default: () => null }))
jest.mock('./getSuperJSONFromClipHTML', () => ({ getSuperJSONFromClipPayload: jest.fn() }))
jest.mock('@/Controllers/NoteSyncController', () => ({
  NoteSyncController: class {
    async saveAndAwaitLocalPropagation() {}

    deinit() {}
  },
}))
jest.mock('../SuperEditor/BlocksEditorComposer', () => ({
  BlocksEditorComposer: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('../SuperEditor/BlocksEditor', () => ({ BlocksEditor: () => null }))
jest.mock('../LinkedItems/LinkedItemBubblesContainer', () => ({ __esModule: true, default: () => null }))
jest.mock('../ItemSelectionDropdown/ItemSelectionDropdown', () => ({
  __esModule: true,
  default: ({ placeholder }: { placeholder: string }) => <input placeholder={placeholder} />,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  mockActiveTabs.mockResolvedValue([{ id: 0 }])
  mockApplication.filesController.uploadNewFile.mockResolvedValue(undefined)
  mockApplication.items.createTemplateItem.mockImplementation(
    (_type: string, values: { title: string; text: string }) => ({ ...values, uuid: 'clipped-note' }),
  )
  mockApplication.mutator.insertItem.mockImplementation(async (note: unknown) => note)
  mockApplication.sync.getRawSyncRequestForExternalUse.mockResolvedValue(undefined)
  jest.mocked(getSuperJSONFromClipPayload).mockResolvedValue('{}')
})

it('retains the active screenshot mode and sends no clip commands when switching languages', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const screenshot = container.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!
    expect(screenshot.textContent).toContain('Clip as screenshot')
    await act(async () => screenshot.click())
    expect(container.textContent).toContain('Capture visible area')
    expect(mockSend).toHaveBeenLastCalledWith({ type: RuntimeMessageTypes.ToggleScreenshotMode, enabled: true })
    const commandCount = mockSend.mock.calls.length

    await act(async () => changeLanguage('ar'))
    expect(container.querySelector('[role="menuitemcheckbox"]')).toBe(screenshot)
    expect(screenshot.getAttribute('aria-checked')).toBe('true')
    expect(screenshot.textContent).toContain('حفظ كلقطة شاشة')
    expect(container.textContent).toContain('التقاط المنطقة الظاهرة')
    expect(container.querySelector('bdi')?.textContent).toBe('reader@example.test')
    expect(mockSend).toHaveBeenCalledTimes(commandCount)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('names an untitled screenshot in the selected language and retains a supplied title', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const screenshot = { url: 'https://example.test', content: 'data:image/png;base64,QQ==', isScreenshot: true }
  const titles = ['  ', 'Source title']
  mockSend.mockImplementation(async (message) => {
    return message.type === RuntimeMessageTypes.GetFullPage ? { ...screenshot, title: titles.shift()! } : undefined
  })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    await act(async () => container.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!.click())
    await act(() => changeLanguage('pt-PT'))
    const capture = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Capturar a área visível',
    )!
    await act(async () => capture.click())
    expect(mockApplication.filesController.uploadNewFile).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Captura de ecrã - https://example.test.png', type: 'image/png' }),
    )
    await act(async () => capture.click())
    expect(mockApplication.filesController.uploadNewFile).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Source title - https://example.test.png', type: 'image/png' }),
    )
  } finally {
    await act(async () => root.unmount())
    mockSend.mockReset()
    mockApplication.filesController.uploadNewFile.mockClear()
    container.remove()
    await changeLanguage('en-US')
  }
})

it('uses a localized title when the clipped page does not supply one', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockSend.mockImplementation(async (message) => {
    return message.type === RuntimeMessageTypes.GetFullPage
      ? { title: ' ', url: 'https://example.test', content: '<p>Article body</p>' }
      : undefined
  })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const clip = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Clip full page',
    )!
    await act(() => changeLanguage('pt-PT'))
    await act(async () => clip.click())
    expect(container.querySelector<HTMLInputElement>('[aria-label="Título da nota"]')?.value).toBe('Nota sem título')
  } finally {
    await act(async () => root.unmount())
    mockSend.mockReset()
    toastStore.set([])
    container.remove()
    await changeLanguage('en-US')
  }
})

it('updates an active clipping notification when the language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockSend.mockImplementation(async (message) => {
    return message.type === RuntimeMessageTypes.GetFullPage
      ? { title: 'Source page', url: 'https://example.test', content: '' }
      : undefined
  })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const clip = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Clip full page',
    )!
    await act(async () => clip.click())
    const [toast] = toastStore.get()
    expect(toast.message).toBe('There’s no content to clip.')
    await act(() => changeLanguage('pt-PT'))
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ id: toast.id, message: 'Não há conteúdo para recortar.' }),
    ])
  } finally {
    await act(async () => root.unmount())
    mockSend.mockReset()
    toastStore.set([])
    container.remove()
    await changeLanguage('en-US')
  }
})

it('explains inaccessible pages and empty articles, and closes the popup only after element selection starts', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockSend.mockResolvedValue(undefined)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const close = jest.spyOn(window, 'close').mockImplementation(() => undefined)
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const selectElements = button('Select elements to clip')
    mockActiveTabs.mockResolvedValueOnce([])
    await act(async () => selectElements.click())
    const [captureError] = toastStore.get()
    expect(captureError.message).toBe('Couldn’t clip this page. Try again, or switch to another web page.')
    expect(close).not.toHaveBeenCalled()

    await act(() => changeLanguage('pt-PT'))
    expect(toastStore.get()).toEqual([
      expect.objectContaining({
        id: captureError.id,
        message: 'Não foi possível recortar esta página. Tente novamente ou mude para outra página web.',
      }),
    ])
    await act(async () => selectElements.click())
    expect(mockSend).toHaveBeenLastCalledWith({ type: RuntimeMessageTypes.StartNodeSelection })
    expect(close).toHaveBeenCalledTimes(1)

    await act(() => changeLanguage('en-US'))
    toastStore.set([])
    await act(async () => button('Clip article').click())
    expect(toastStore.get()[0].message).toBe('No readable article was found on this page. Try clipping the full page.')

    toastStore.set([])
    mockSend.mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'))
    await act(async () => button('Clip full page').click())
    expect(toastStore.get()[0].message).toBe('Couldn’t clip this page. Try again, or switch to another web page.')
  } finally {
    await act(async () => root.unmount())
    close.mockRestore()
    mockSend.mockReset()
    toastStore.set([])
    container.remove()
    await changeLanguage('en-US')
  }
})

it('updates the open sign-out confirmation and signs out only after approval', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const signOut = container.querySelector<HTMLButtonElement>('[aria-label="Sign out"]')!
    await act(() => signOut.click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain('Sign out of your account?')

    await act(() => changeLanguage('pt-PT'))
    // The menu's deferred autofocus may fire while the prompt is open.
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Terminar sessão na sua conta?')
    expect(confirm.textContent?.trim()).toBe('Terminar sessão')
    expect(cancel.textContent?.trim()).toBe('Cancelar')
    expect(document.activeElement).toBe(cancel)
    expect(mockApplication.user.signOut).not.toHaveBeenCalled()

    await act(async () => confirm.click())
    expect(mockApplication.user.signOut).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('updates the discard confirmation without changing the note title or discarding on cancel', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const note = { uuid: 'clip-note', title: 'Source title', text: 'Original article' } as SNNote
  const clearClip = jest.fn()
  mockApplication.mutator.deleteItem.mockResolvedValue(undefined)

  try {
    await act(async () =>
      root.render(
        <ClippedNoteView note={note} clearClip={clearClip} linkingController={{} as never} isFirefoxPopup={false} />,
      ),
    )
    const title = container.querySelector<HTMLInputElement>('input')!
    const draft = 'Edited clip title · 文'
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(title, draft)
      title.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const discard = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Discard',
    )!
    await act(() => discard.click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain('Discard this clip?')

    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Descartar este recorte?')
    expect(confirm.textContent?.trim()).toBe('Descartar')
    expect(document.activeElement).toBe(cancel)
    expect(container.querySelector('[aria-label="Título da nota"]')).toBe(title)
    expect(title.value).toBe(draft)
    await act(async () => cancel.click())
    expect(clearClip).not.toHaveBeenCalled()
    expect(mockApplication.mutator.deleteItem).not.toHaveBeenCalled()

    await act(() => discard.click())
    await act(async () => document.querySelector<HTMLButtonElement>('.sk-modal #button-1')!.click())
    expect(mockApplication.mutator.deleteItem).toHaveBeenCalledTimes(1)
    expect(mockApplication.mutator.deleteItem).toHaveBeenCalledWith(note)
    expect(clearClip).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
