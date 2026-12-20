/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createEditor } from 'lexical'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import { Deferred } from '@standardrednotes/utils'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { getFullNoteText } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { normalizeNoteLayout, resetNoteLayout, saveNoteLayout } from '../Layout/layoutSettings'
import { installExportTestEnv } from '../Lexical/Utils/DocExport/testEnvPolyfill'
import { ExportTimeoutError, withExportTimeout } from '../Lexical/Utils/PDFExport/exportTimeout'
import type { PDFWorkerInterface } from '../Lexical/Utils/PDFExport/PDFWorker.worker'
import type { HeadlessSuperConverter } from '../Tools/HeadlessSuperConverter'
import { FormBatchDialog } from './FormBatchDialog'
import { normalizeFormField } from './formField'
import { MAX_FORM_BATCH_RECORDS } from './formBatch'

installExportTestEnv()

const mockForm = { uuid: 'form', title: 'Form' }
const mockSource = { uuid: 'source', title: 'Source', noteType: NoteType.Spreadsheet }
const mockApplication = {
  items: {
    findItem: (id: string) => [mockForm, mockSource].find((item) => item.uuid === id),
    getItems: () => [mockSource],
  },
  isAuthorizedToRenderItem: () => true,
  sessions: { getUser: () => undefined },
  getPreference: (_key: unknown, fallback: unknown) => fallback,
  archiveService: { downloadData: jest.fn<void, [Blob, string]>() },
  isNativeMobileWeb: () => false,
}
const mockProjectPdf = jest.fn<Promise<Blob>, Parameters<HeadlessSuperConverter['withSuperPDFProjection']>>()
const mockRenderPdf = jest.fn<Promise<Blob>, Parameters<PDFWorkerInterface['renderPDF']>>()

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Utils/Items/rehydrateLazyDecryptedNote', () => ({ getFullNoteText: jest.fn() }))
jest.mock('@/Utils/NoteExportUtils', () => ({ validatePDFBlob: async (blob: Blob) => blob }))
jest.mock('../Tools/HeadlessSuperConverter', () => ({
  HeadlessSuperConverter: class {
    withSuperPDFProjection = mockProjectPdf
  },
}))
jest.mock('../Lexical/Utils/PDFExport/PDFWorkerClient', () => ({
  renderPDFInWorker: (...args: Parameters<PDFWorkerInterface['renderPDF']>) => mockRenderPdf(...args),
}))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({
    children,
    actions,
  }: {
    children: ReactNode
    actions: { label: string; type: string; disabled?: boolean; onClick: () => void }[]
  }) => (
    <>
      {children}
      {actions.map(({ label, type, disabled, onClick }) => (
        <button key={type} type="button" disabled={disabled} onClick={onClick}>
          {label}
        </button>
      ))}
    </>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('explains duplicate worksheet headings and updates the existing error when the language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.mocked(getFullNoteText).mockResolvedValue(
    JSON.stringify({
      sheets: [{ rows: [{ cells: [{ value: 'Group' }, { value: 'group' }] }] }, { name: 'Data' }],
    }),
  )

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(async () => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const worksheets = host.querySelectorAll('select')[1]
    expect([...worksheets.options].map((option) => option.textContent)).toEqual(['Sheet1', 'Data'])
    await act(() => {
      const download = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Download PDFs')
      expect(download?.disabled).toBe(false)
      download?.click()
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Use a different name for each column in the first row.',
    )
    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Use um nome diferente para cada coluna na primeira linha.',
    )
    expect(source.value).toBe('note:source')
    expect(worksheets.value).toBe('0')
    expect([...worksheets.options].map((option) => option.textContent)).toEqual(['Folha1', 'Data'])
  } finally {
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('localizes both row limits in an existing form export error', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest
    .mocked(getFullNoteText)
    .mockResolvedValue(JSON.stringify({ sheets: [{ rows: [{ cells: [{ value: 'Group' }] }] }] }))

  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(() => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const download = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Download PDFs')!
    await act(() => download.click())
    const error = host.querySelector('[role="alert"]')!
    expect(error.textContent).toContain(`between 1 and ${MAX_FORM_BATCH_RECORDS}`)

    await act(() => changeLanguage('ar'))
    const numbers = new Intl.NumberFormat('ar')
    expect(host.querySelector('[role="alert"]')).toBe(error)
    expect(error.textContent).toContain(`بين ${numbers.format(1)} و${numbers.format(MAX_FORM_BATCH_RECORDS)}`)
  } finally {
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('downloads a ZIP whose filename and PDF entry names use the language selected at export start', async () => {
  initializeI18n()
  await changeLanguage('pt-PT')
  jest.mocked(getFullNoteText).mockResolvedValue(
    JSON.stringify({
      sheets: [{ rows: ['Group', 'A', 'B'].map((value) => ({ cells: [{ value }] })) }],
    }),
  )

  const started = Deferred<void>()
  const allowRendering = Deferred<void>()
  const downloaded = Deferred<{ blob: Blob; filename: string }>()
  mockProjectPdf.mockImplementation(async (_snapshot, options, project) => {
    if (!project) {
      throw new Error('Expected the batch PDF projection')
    }
    const field = normalizeFormField({ kind: 'text', name: 'Group' })
    return project(
      new AbortController().signal,
      [{ type: 'FormField', field }],
      'A4',
      [],
      false,
      options?.pdf?.pageLayout,
    )
  })
  mockRenderPdf.mockImplementation(async () => {
    started.resolve()
    await allowRendering.promise
    return new Blob(['%PDF-1.7'], { type: 'application/pdf' })
  })
  mockApplication.archiveService.downloadData.mockImplementation((blob, filename) =>
    downloaded.resolve({ blob, filename }),
  )

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(() => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const button = [...host.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === 'Transferir PDFs',
    )!
    expect(button.disabled).toBe(false)
    await act(async () => {
      button.click()
      await withExportTimeout(started.promise, 2_000, 'First PDF render')
    })
    await act(() => changeLanguage('en-US'))
    await act(async () => {
      allowRendering.resolve()
      await withExportTimeout(downloaded.promise, 2_000, 'Form export ZIP download')
    })

    const { blob, filename } = await downloaded.promise
    expect(filename).toBe('Form-lote.zip')
    expect(mockRenderPdf.mock.calls.map((call) => call[4]?.pageNumberLocale)).toEqual(['pt-PT', 'pt-PT'])
    const { BlobReader, ZipReader } = await import('@zip.js/zip.js')
    const zip = new ZipReader(new BlobReader(blob))
    try {
      expect((await zip.getEntries()).map((entry) => entry.filename)).toEqual(['registo-1.pdf', 'registo-2.pdf'])
    } finally {
      await zip.close()
    }
  } finally {
    allowRendering.resolve()
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('explains a timed-out batch export and updates the alert when the interface language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest
    .mocked(getFullNoteText)
    .mockResolvedValue(JSON.stringify({ sheets: [{ rows: ['Group', 'A'].map((value) => ({ cells: [{ value }] })) }] }))
  mockProjectPdf.mockRejectedValueOnce(new ExportTimeoutError('PDF export'))
  const priorDownloads = mockApplication.archiveService.downloadData.mock.calls.length
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(async () => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const download = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Download PDFs')!
    await act(async () => download.click())
    const alert = host.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe('The export took too long. Try again.')
    expect(download.disabled).toBe(false)
    expect(mockApplication.archiveService.downloadData).toHaveBeenCalledTimes(priorDownloads)

    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('[role="alert"]')).toBe(alert)
    expect(alert?.textContent).toBe('A exportação demorou demasiado tempo. Tente novamente.')
  } finally {
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('explains why the columns prevent export and translates that explanation in place', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  saveNoteLayout(
    mockForm.uuid,
    normalizeNoteLayout({
      pageSizeId: 'custom',
      customPageWidthMm: 10,
      customPageHeightMm: 100,
      marginId: 'none',
      columns: 6,
    }),
  )
  jest
    .mocked(getFullNoteText)
    .mockResolvedValue(JSON.stringify({ sheets: [{ rows: ['Group', 'A'].map((value) => ({ cells: [{ value }] })) }] }))
  const projectCalls = mockProjectPdf.mock.calls.length
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() =>
      root.render(<FormBatchDialog note={mockForm as SNNote} editor={createEditor()} close={jest.fn()} />),
    )
    const source = host.querySelector('select')!
    await act(() => {
      source.value = 'note:source'
      source.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const button = [...host.querySelectorAll('button')].find((candidate) => candidate.textContent === 'Download PDFs')!
    await act(() => button.click())
    const alert = host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Page columns leave no printable area.')
    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('[role="alert"]')).toBe(alert)
    expect(alert?.textContent).toContain('As colunas não deixam área imprimível.')
    expect(source.value).toBe('note:source')
    expect(mockProjectPdf).toHaveBeenCalledTimes(projectCalls)
  } finally {
    await act(() => root.unmount())
    host.remove()
    resetNoteLayout(mockForm.uuid)
    await changeLanguage('en-US')
  }
})
