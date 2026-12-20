import { act, type ReactNode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType } from '@standardrednotes/snjs'
import { ClassicFileReader } from '@standardrednotes/filepicker'
import { readFileAsText, type ConversionResult, type Importer } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { runInAction } from 'mobx'
import ApplicationProvider from '@/Components/ApplicationProvider'
import type { ModalAction } from '../Modal/Modal'
import ImportModal from './ImportModal'
import { ImportModalController, type ImportModalFile } from './ImportModalController'
import ImportModalFileItem from './ImportModalFileItem'
import { describeImportFailure } from './importFailureCopy'
import { DocumentImportError } from '../SuperEditor/Lexical/Utils/DocImport/DocumentImportError'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it.each(['Standard Red Notes', 'Standard Notes'])('recognizes %s backup errors for translation', (product) => {
  const translate = (key: string) => key
  expect(describeImportFailure(`Content is not a ${product} backup`, translate)).toBe('importUiInvalidBackup')
  expect(describeImportFailure(`${product} backup import is not available`, translate)).toBe(
    'importUiBackupUnavailable',
  )
})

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
jest.mock('@standardrednotes/filepicker', () => ({
  ClassicFileReader: { selectFiles: jest.fn() },
}))
jest.mock('@/Assistant/assistantNoteChanges', () => ({
  flushAssistantNoteEditors: jest.fn(),
}))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>((done) => (resolve = done))
  return { promise, resolve }
}

it('ends format detection with a localized alert when a file becomes unreadable', async () => {
  initializeI18n()
  await changeLanguage('fr')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let reader: FileReader | undefined
  const read = jest.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
    reader = this
  })
  const source = new File(['Local data'], 'Unavailable file.txt')
  const detectService = jest.fn(async (file: File) => {
    await readFileAsText(file)
    return 'plaintext'
  })
  const importer = { detectService } as unknown as Importer
  const FileRow = () => {
    const [file, setFile] = useState<ImportModalFile>({
      id: 'unreadable',
      file: source,
      service: undefined,
      status: 'pending',
    })
    return <ImportModalFileItem file={file} updateFile={setFile} removeFile={() => undefined} importer={importer} />
  }
  try {
    await act(async () => root.render(<FileRow />))
    expect(container.querySelector('[role="status"]')).not.toBeNull()
    const cause = new DOMException('Native file system error', 'NotReadableError')
    await act(async () => {
      Object.defineProperty(reader!, 'error', { value: cause })
      reader!.dispatchEvent(new ProgressEvent('error'))
    })
    expect(container.querySelector('[role="status"]')).toBeNull()
    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe('Impossible de lire ce fichier. Vérifiez qu’il est disponible, puis réessayez.')
    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('[role="alert"]')).toBe(alert)
    expect(alert?.textContent).toBe(
      'Não foi possível ler este ficheiro. Verifique se está disponível e tente novamente.',
    )
    expect(container.textContent).toContain(source.name)
    expect(container.querySelector('select')).not.toBeNull()
    expect(detectService).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    read.mockRestore()
    await changeLanguage('en-US')
  }
})

it('distinguishes an empty file from an interrupted read', async () => {
  await expect(readFileAsText(new File([], 'empty.txt'))).rejects.toMatchObject({ reason: 'empty' })
  const read = jest.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
    this.dispatchEvent(new ProgressEvent('abort'))
  })
  try {
    await expect(readFileAsText(new File(['Text'], 'interrupted.txt'))).rejects.toMatchObject({ reason: 'unreadable' })
  } finally {
    read.mockRestore()
  }
})

it('keeps the selected file and format through translation and runs each pending import step only once', async () => {
  initializeI18n()
  localizeAlertActions()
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
  const importedAttachment = {
    uuid: 'imported-attachment',
    content_type: ContentType.TYPES.File,
  } as ConversionResult['successful'][number]
  const skipped = { name: 'Author-supplied entry name', error: new Error('Could not parse notes') }
  const converterFailures: ConversionResult['errored'] = [
    { name: 'OneNote entry', error: new Error('Could not import OneNote page') },
    { name: 'Zoho Notebook entry', error: new Error('Could not import Zoho Notebook card') },
    {
      name: 'Google Keep note 5',
      error: new Error('Could not import Google Keep note'),
      source: { kind: 'google-keep', position: 5 },
    },
  ]
  const backupFailure: ConversionResult['errored'][number] = {
    name: 'item',
    error: new Error('Failed to decrypt or import item'),
    source: { kind: 'backup' },
  }
  const evernoteFailure: ConversionResult['errored'][number] = {
    name: 'Export.enex - Note #3',
    error: new Error('Invalid Evernote note content'),
    source: { kind: 'evernote', fileName: 'Export.enex', position: 3 },
  }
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
    expect(format.querySelector('[value="super"]')?.textContent).toBe('Nota Super (JSON)')
    format.value = 'plaintext'
    format.focus()
    await act(async () => changeLanguage('en-US'))
    expect(container.querySelector('select')).toBe(format)
    expect(format.value).toBe('plaintext')
    expect(document.activeElement).toBe(format)
    await act(async () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    expect(controller.files[0]).toMatchObject({ file: source, id: fileId, service: 'plaintext' })

    await act(async () => button('Preview import').click())
    const generatedCopy = previewFromFile.mock.calls[0][2]
    expect(generatedCopy).toMatchObject({
      untitledNoteTitle: 'Untitled',
      googleKeep: { linksHeading: 'Links', attachmentsHeading: 'Attachments', attachmentsNotice: expect.any(String) },
    })
    expect(previewFromFile).toHaveBeenCalledWith(source, 'plaintext', generatedCopy)
    expect(importFromFile).not.toHaveBeenCalled()
    await act(async () => changeLanguage('pt-PT'))
    expect(controller.operation).toBe('preview')
    expect(previewFromFile).toHaveBeenCalledTimes(1)
    await act(async () =>
      preview.resolve({
        successful: [importedNote],
        links: [],
        errored: [skipped, ...converterFailures, evernoteFailure],
      }),
    )
    expect(container.textContent).toContain(importedTitle)
    expect(container.textContent).toContain('Não foi possível ler o ficheiro no formato de importação selecionado.')
    await act(async () => changeLanguage('zh-CN'))
    expect(container.querySelector('section[aria-label="检查导入内容"]')?.textContent).toContain(importedTitle)
    expect(container.textContent).toContain('已跳过 Author-supplied entry name。')
    expect(container.textContent).toContain('Google Keep 笔记 5')
    expect(container.textContent).toContain('Export.enex · 第 3 条笔记')
    expect(container.textContent?.match(/无法导入此条目。/g)).toHaveLength(converterFailures.length)
    expect(previewFromFile).toHaveBeenCalledTimes(1)
    await act(async () => changeLanguage('pt-PT'))
    expect(generatedCopy.evernote.noteTitle(3)).toBe('Imported note 3 from Evernote')
    await act(async () =>
      [...container.querySelectorAll('button')].find((item) => item.textContent === 'Importar')!.click(),
    )
    expect(importFromFile).toHaveBeenCalledWith(
      source,
      'plaintext',
      expect.any(Function),
      expect.any(Function),
      generatedCopy,
    )

    await act(async () => changeLanguage('en-US'))
    expect(controller.operation).toBe('import')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Importing files…')
    expect(importFromFile).toHaveBeenCalledTimes(1)
    await act(async () =>
      importing.resolve({
        successful: [importedNote, importedAttachment],
        errored: [skipped, externalFailure, documentFailure, ...converterFailures, backupFailure, evernoteFailure],
      }),
    )
    expect(controller.files[0]).toMatchObject({ file: source, id: fileId, status: 'finished' })
    expect(container.textContent).toContain('Imported items: 2')
    expect(container.textContent).toContain('Notes: 1')
    expect(container.textContent).toContain('Attachments: 1')
    const details = button('Items that failed to import: 8')
    await act(async () => details.click())
    expect(container.textContent).toContain('The OpenDocument (.odt) file is missing its main document content.')
    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Notas: 1')
    expect(container.textContent).toContain('Anexos: 1')
    expect(button('Itens que não foi possível importar: 8')).toBe(details)
    expect(details.getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('Upstream detail 123')
    expect(container.textContent).toContain('Falta o conteúdo principal do documento no ficheiro OpenDocument (.odt).')
    expect(container.textContent).toContain('Nota 5 do Google Keep')
    expect(container.textContent).toContain('Item da cópia de segurança')
    expect(container.textContent).toContain('Não foi possível desencriptar ou importar este item.')
    expect(container.textContent).toContain('Export.enex · Nota 3')
    expect(container.textContent?.match(/Não foi possível importar esta entrada\./g)).toHaveLength(
      converterFailures.length,
    )

    await act(async () => {
      runInAction(() => {
        controller.receipt = { id: 'first-batch', owner: 'account', items: [], topics: [] }
      })
    })
    await act(async () => button('Desfazer última importação').click())
    const confirmation = document.querySelector('.sk-modal')
    expect(confirmation?.textContent).toContain('Desfazer última importação')
    await act(() => changeLanguage('fr'))
    expect(document.querySelector('.sk-modal')).toBe(confirmation)
    expect(confirmation?.textContent).toContain('Annuler la dernière importation')
    expect(confirmation?.textContent).toContain(
      'Déplacer les notes et pièces jointes importées dans la corbeille et supprimer les sujets créés lors de cette importation ?',
    )
    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(confirmation)
    expect(confirmation?.textContent).toContain('Undo last import')
    await act(async () => {
      runInAction(() => {
        controller.receipt = { id: 'next-batch', owner: 'account', items: [], topics: [] }
      })
      confirmation?.querySelector<HTMLButtonElement>('#button-1')?.click()
    })
    expect(controller.receipt?.id).toBe('next-batch')
    expect(controller.undoStatus).toBeUndefined()
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
