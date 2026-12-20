/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NativeFeatureIdentifier, NoteType, type SNNote } from '@standardrednotes/snjs'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import { HeadlessSuperConverter } from './Tools/HeadlessSuperConverter'
import { SuperNoteMarkdownPreview } from './SuperNoteMarkdownPreview'
import SuperNoteConverter from './SuperNoteConverter'
import type { MarkdownPreviewResult } from './Plugins/MarkdownPreviewPlugin/MarkdownPreviewPlugin'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => ({}) }))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))
jest.mock('@/Hooks/useSafeAreaPadding', () => ({ useAvailableSafeAreaPadding: () => ({}) }))
jest.mock('../Modal/ModalAndroidBackHandler', () => ({ __esModule: true, default: () => null }))
jest.mock('../Popover/Popover', () => ({ __esModule: true, default: () => null }))
jest.mock('../ComponentView/IframeFeatureView', () => ({ __esModule: true, default: () => null }))
jest.mock('./BlocksEditorComposer', () => ({
  BlocksEditorComposer: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
jest.mock('./BlocksEditor', () => ({
  BlocksEditor: ({ children }: { children: ReactNode }) => <div data-preview-editor>{children}</div>,
}))
jest.mock('./Plugins/MarkdownPreviewPlugin/MarkdownPreviewPlugin', () => ({
  __esModule: true,
  default: function DeferredPreview({ onResult }: { onResult: (result: MarkdownPreviewResult) => void }) {
    mockPreviewResult = onResult
    return null
  },
}))
jest.mock('./Tools/HeadlessSuperConverter', () => ({ HeadlessSuperConverter: jest.fn() }))
jest.mock('../NoteView/Controller/NoteViewController', () => ({ NoteViewController: jest.fn() }))
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const note = { uuid: 'my-note', title: 'Author title', text: 'Original rich document' } as SNNote
const markdown = '# Author title\n\nOriginal text'
const convertTo = {
  uiFeature: {
    featureIdentifier: NativeFeatureIdentifier.TYPES.DeprecatedMarkdownBasicEditor,
    featureDescription: { note_type: NoteType.Markdown },
    displayName: 'Basic Markdown',
    noteType: NoteType.Markdown,
  },
} as never
let mockPreviewResult: (result: MarkdownPreviewResult) => void
let root: Root
let container: HTMLDivElement
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  toastStore.set([])
  await changeLanguage('en-US')
})

it('preserves the open Markdown preview and updates clipboard feedback in the language selected while copying', async () => {
  const write = deferred<void>()
  const writeText = jest.fn(() => write.promise)
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  try {
    await act(async () => root.render(<SuperNoteMarkdownPreview note={note} closeDialog={jest.fn()} />))
    expect(container.textContent).toContain('Markdown preview')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Preparing Markdown…')
    const copy = container.querySelector<HTMLButtonElement>('[data-type="primary"]')!
    const editor = container.querySelector('[data-preview-editor]')
    expect(copy.disabled).toBe(true)

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[data-preview-editor]')).toBe(editor)
    expect(copy.textContent).toBe('Copiar')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('A preparar o Markdown…')

    await act(async () => mockPreviewResult({ status: 'ready', markdown }))
    expect(copy.disabled).toBe(false)
    expect(container.querySelector('[role="status"]')).toBeNull()
    await act(async () => copy.click())
    expect(writeText).toHaveBeenCalledWith(markdown)
    expect(copy.disabled).toBe(true)

    await act(() => changeLanguage('en-US'))
    expect(copy.textContent).toBe('Copy')
    expect(copy.disabled).toBe(true)
    await act(async () => write.resolve())
    expect(copy.textContent).toBe('Copied')
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ type: ToastType.Success, message: 'Copied to clipboard' }),
    ])
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-preview-editor]')).toBe(editor)
  } finally {
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  }
})

it('keeps preview generation and saving in flight across language changes', async () => {
  const exportResult = deferred<string>()
  const saveResult = deferred<void>()
  const convert = jest.fn(() => exportResult.promise)
  const save = jest.fn(() => saveResult.promise)
  jest
    .mocked(HeadlessSuperConverter)
    .mockImplementation(() => ({ convertSuperStringToOtherFormat: convert }) as unknown as HeadlessSuperConverter)
  jest
    .mocked(NoteViewController)
    .mockImplementation(
      () => ({ initialize: jest.fn().mockResolvedValue(undefined), saveAndAwaitLocalPropagation: save }) as never,
    )
  const closeDialog = jest.fn()
  const onComplete = jest.fn()
  await act(async () =>
    root.render(
      <SuperNoteConverter note={note} convertTo={convertTo} closeDialog={closeDialog} onComplete={onComplete} />,
    ),
  )
  const textarea = container.querySelector('textarea')!
  const confirm = container.querySelector<HTMLButtonElement>('[data-type="primary"]')!
  expect(confirm.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Preparing conversion preview…')

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('textarea')).toBe(textarea)
  expect(confirm.textContent).toBe('Converter')
  expect(confirm.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('A preparar a pré-visualização da conversão…')
  expect(convert).toHaveBeenCalledTimes(1)
  expect(convert).toHaveBeenCalledWith(note.text, 'md')

  await act(async () => exportResult.resolve(markdown))
  expect(textarea.value).toBe(markdown)
  expect(confirm.disabled).toBe(false)
  await act(async () => confirm.click())
  expect(confirm.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('A guardar a nota convertida…')

  await act(() => changeLanguage('en-US'))
  expect(container.querySelector('textarea')).toBe(textarea)
  expect(textarea.value).toBe(markdown)
  expect(confirm.disabled).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Saving the converted note…')
  expect(convert).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith({ text: markdown, isUserModified: true, bypassDebouncer: true })

  await act(async () => saveResult.resolve())
  expect(closeDialog).toHaveBeenCalledTimes(1)
  expect(onComplete).toHaveBeenCalledTimes(1)
})

it('starts the automatic conversion of an empty note only once when localized actions are recreated', async () => {
  const emptyNote = { ...note, text: '' } as SNNote
  const saveResult = deferred<void>()
  const save = jest.fn(() => saveResult.promise)
  jest
    .mocked(NoteViewController)
    .mockImplementation(
      () => ({ initialize: jest.fn().mockResolvedValue(undefined), saveAndAwaitLocalPropagation: save }) as never,
    )

  const onComplete = jest.fn()
  const closeDialog = jest.fn()
  const render = () =>
    root.render(
      <SuperNoteConverter
        note={emptyNote}
        convertTo={convertTo}
        closeDialog={() => closeDialog()}
        onComplete={() => onComplete()}
      />,
    )
  await act(async () => render())
  expect(save).toHaveBeenCalledTimes(1)
  await act(async () => {
    await changeLanguage('pt-PT')
    render()
  })
  expect(container.querySelector('[role="status"]')?.textContent).toBe('A guardar a nota convertida…')
  expect(save).toHaveBeenCalledTimes(1)
  await act(async () => saveResult.resolve())
  expect(closeDialog).toHaveBeenCalledTimes(1)
  expect(onComplete).toHaveBeenCalledTimes(1)
})
