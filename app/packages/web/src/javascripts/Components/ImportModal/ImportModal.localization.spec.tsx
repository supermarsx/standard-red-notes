import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType } from '@standardnotes/snjs'
import { ClassicFileReader } from '@standardnotes/filepicker'
import type { ConversionResult } from '@standardnotes/ui-services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ApplicationProvider from '@/Components/ApplicationProvider'
import type { ModalAction } from '../Modal/Modal'
import ImportModal from './ImportModal'
import { ImportModalController } from './ImportModalController'
import { DocumentImportError } from '../SuperEditor/Lexical/Utils/DocImport/DocumentImportError'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
      {actions
        .filter((action) => !action.hidden)
        .map((action) => (
          <button key={action.type} type="button" disabled={action.disabled} onClick={action.onClick}>
            {action.label}
          </button>
        ))}
    </section>
  ),
}))
jest.mock('@standardnotes/filepicker', () => ({
  ClassicFileReader: { selectFiles: jest.fn() },
}))
jest.mock('@/Assistant/assistantNoteChanges', () => ({
  flushAssistantNoteEditors: jest.fn(),
}))

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>((done) => (resolve = done))
  return { promise, resolve }
}

it('keeps the selected file and format through translation and runs each pending import step only once', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const source = new File(['Preserved content'], 'Untouched source.md')
  jest.mocked(ClassicFileReader.selectFiles).mockResolvedValueOnce([source])
  const detection = deferred<string | null>()
  const preview = deferred<ConversionResult & { links: [] }>()
  const importing = deferred<ConversionResult>()
  const detectService = jest.fn().mockReturnValue(detection.promise)
  const previewFromFile = jest.fn().mockReturnValue(preview.promise)
  const importFromFile = jest.fn().mockReturnValue(importing.promise)
  const importer = { detectService, previewFromFile, importFromFile }
  const application = {
    importer,
    addEventObserver: () => () => undefined,
    sessions: { getUser: () => ({ uuid: 'account' }), isCurrentSessionReadOnly: () => false },
    isAuthorizedToRenderItem: () => true,
  } as never
  const controller = new ImportModalController(
    importer as never,
    {} as never,
    { getItems: () => [] } as never,
    {} as never,
    {} as never,
    { addEventObserver: () => () => undefined } as never,
    {} as never,
    application,
  )
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(label))!
  const importedTitle = 'Untouched note title'
  const importedNote = {
    uuid: 'imported',
    content_type: ContentType.TYPES.Note,
    content: { title: importedTitle },
  } as unknown as ConversionResult['successful'][number]
  const skipped = { name: 'Author-supplied entry name', error: new Error('Could not parse notes') }
  const externalFailure = { name: 'External entry', error: new Error('Upstream detail 123') }
  const documentFailure = {
    name: 'Unreadable document',
    error: new DocumentImportError('importUiOdtMissingBody', 'The .odt file has no content.xml'),
  }
  try {
    controller.setIsVisible(true)
    await act(async () =>
      root.render(
        <ApplicationProvider application={application}>
          <ImportModal importModalController={controller} />
        </ApplicationProvider>,
      ),
    )
    expect(detectService).not.toHaveBeenCalled()
    await act(async () => button('Or click to choose files').click())
    const fileRow = container.querySelector('bdi')
    const fileId = controller.files[0].id
    expect(fileRow?.textContent).toBe(source.name)
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Detecting file format…')

    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('bdi')).toBe(fileRow)
    expect(container.querySelector('[role="status"]')?.textContent).toBe('A detetar o formato do ficheiro…')
    expect(detectService).toHaveBeenCalledWith(source)
    expect(detectService).toHaveBeenCalledTimes(1)

    await act(async () => detection.resolve(null))
    const format = container.querySelector('select')!
    format.value = 'plaintext'
    format.focus()
    await act(async () => changeLanguage('en-US'))
    expect(container.querySelector('select')).toBe(format)
    expect(format.value).toBe('plaintext')
    expect(document.activeElement).toBe(format)
    await act(async () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    expect(controller.files[0]).toMatchObject({ file: source, id: fileId, service: 'plaintext' })

    await act(async () => button('Preview import').click())
    expect(previewFromFile).toHaveBeenCalledWith(source, 'plaintext')
    expect(importFromFile).not.toHaveBeenCalled()
    await act(async () => changeLanguage('pt-PT'))
    expect(controller.operation).toBe('preview')
    expect(previewFromFile).toHaveBeenCalledTimes(1)
    await act(async () => preview.resolve({ successful: [importedNote], links: [], errored: [skipped] }))
    expect(container.textContent).toContain(importedTitle)
    expect(container.textContent).toContain('Não foi possível ler o ficheiro no formato de importação selecionado.')
    await act(async () =>
      [...container.querySelectorAll('button')].find((item) => item.textContent === 'Importar')!.click(),
    )
    expect(importFromFile).toHaveBeenCalledWith(source, 'plaintext', expect.any(Function), expect.any(Function))

    await act(async () => changeLanguage('en-US'))
    expect(controller.operation).toBe('import')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Importing files…')
    expect(importFromFile).toHaveBeenCalledTimes(1)
    await act(async () =>
      importing.resolve({ successful: [importedNote], errored: [skipped, externalFailure, documentFailure] }),
    )
    expect(controller.files[0]).toMatchObject({ file: source, id: fileId, status: 'finished' })
    expect(container.textContent).toContain('Imported items: 1')
    const details = button('Items that failed to import: 3')
    await act(async () => details.click())
    expect(container.textContent).toContain('The OpenDocument (.odt) file is missing its main document content.')
    await act(async () => changeLanguage('pt-PT'))
    expect(button('Itens que não foi possível importar: 3')).toBe(details)
    expect(details.getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('Upstream detail 123')
    expect(container.textContent).toContain('Falta o conteúdo principal do documento no ficheiro OpenDocument (.odt).')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
