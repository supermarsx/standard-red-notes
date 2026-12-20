/** @jest-environment jsdom */

import { createHeadlessEditor } from '@lexical/headless'
import { FileItem, SNNote } from '@standardrednotes/snjs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import FilePlugin, { OPEN_FILE_UPLOAD_MODAL_COMMAND } from './FilePlugin'
import { FileNode } from './Nodes/FileNode'

const mockApplication = { changeAndSaveItem: { execute: jest.fn() } }
const mockFilesController = { addEventObserver: jest.fn(() => jest.fn()), uploadNewFile: jest.fn() }
const mockLinkingController = { linkItems: jest.fn() }
const mockEditor = createHeadlessEditor({
  namespace: 'FileUploadLocalizationTest',
  nodes: [FileNode],
  onError: (error) => {
    throw error
  },
})

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('./Nodes/FileComponent', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Controllers/FilesControllerProvider', () => ({ useFilesController: () => mockFilesController }))
jest.mock('@/Controllers/LinkingControllerProvider', () => ({ useLinkingController: () => mockLinkingController }))
jest.mock('@/Controllers/FilesController', () => ({ FilesControllerEvent: {} }))
jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the open dialog without losing its selected file, focus, or pending upload', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const originalMatchMedia = window.matchMedia
  window.matchMedia = jest.fn().mockReturnValue({ matches: false })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let finishUpload!: (file: FileItem) => void
  mockFilesController.uploadNewFile.mockReturnValue(
    new Promise<FileItem>((resolve) => {
      finishUpload = resolve
    }),
  )
  const note = { uuid: 'note', protected: false } as SNNote

  try {
    act(() => root.render(<FilePlugin currentNote={note} />))
    act(() => {
      mockEditor.dispatchCommand(OPEN_FILE_UPLOAD_MODAL_COMMAND, undefined)
    })
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!
    const upload = dialog.querySelector<HTMLButtonElement>('button:last-child:not([aria-label])')!
    expect(dialog.textContent).toContain('No file selected')
    expect(upload.disabled).toBe(true)
    expect(dialog.querySelector('label')?.textContent).toBe('Choose file')

    const file = new File([new Uint8Array([0x12, 0x34])], 'Original & Résumé.pdf', { type: 'application/pdf' })
    act(() => {
      input.focus()
      Object.defineProperty(input, 'files', { value: [file] })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(dialog.querySelector('label')?.textContent).toBe('Escolher ficheiro')
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Carregar ficheiro')
    expect(dialog.querySelector('[aria-label="Fechar"]')).not.toBeNull()
    expect(document.activeElement).toBe(input)
    expect(dialog.querySelector('bdi')?.textContent).toBe(file.name)
    expect(upload.textContent).toBe(i18n.t('common:upload'))
    expect(mockFilesController.uploadNewFile).not.toHaveBeenCalled()

    act(() => upload.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(mockFilesController.uploadNewFile).toHaveBeenCalledTimes(1)
    expect(mockFilesController.uploadNewFile.mock.calls[0][0]).toBe(file)
    expect(mockLinkingController.linkItems).not.toHaveBeenCalled()

    await act(() => changeLanguage('ar'))
    const savedFile = { uuid: 'attachment', name: file.name } as FileItem
    await act(async () => {
      finishUpload(savedFile)
    })
    expect(mockFilesController.uploadNewFile).toHaveBeenCalledTimes(1)
    expect(mockLinkingController.linkItems).toHaveBeenCalledWith(note, savedFile)
  } finally {
    act(() => root.unmount())
    container.remove()
    window.matchMedia = originalMatchMedia
    await changeLanguage('en-US')
  }
})
