/** @jest-environment jsdom */

const mockGeneratePDF = jest.fn<Promise<Blob>, unknown[]>()

jest.mock('../Lexical/Utils/PDFExport/PDFExport', () => ({
  $generatePDFFromNodes: (...args: unknown[]) => mockGeneratePDF(...args),
}))

import { HeadlessSuperConverter } from './HeadlessSuperConverter'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createParagraphNode, $createTextNode, $getRoot, createEditor, type LexicalEditor } from 'lexical'
import { $setChecklistDueAt, $setChecklistFlags, $setChecklistRecurrence } from '../Lexical/Nodes/ChecklistItemNode'
import { DEFAULT_CHECKLIST_TOTAL } from '../Checklist/checklistTotals'
import { createChecklistRecurrence } from '../Checklist/checklistRecurrence'
import { createHeadlessEditor } from '@lexical/headless'
import { SuperExportNodes } from '../Lexical/Nodes/AllNodes'
import { $createCalloutNode } from '../Lexical/Nodes/CalloutNode'
import { $createChecklistTotalNode } from '../Lexical/Nodes/ChecklistTotalNode'
import { $createCommentNode } from '../Lexical/Nodes/CommentNode'
import { $createExcalidrawNode } from '../Lexical/Nodes/ExcalidrawNode'
import { $createFootnoteReferenceNode } from '../Lexical/Nodes/FootnoteReferenceNode'
import { $createFootnotesNode } from '../Lexical/Nodes/FootnotesNode'
import { $createGanttChartNode, GANTT_VERSION } from '../Lexical/Nodes/GanttChartNode'
import { $createKanbanNode } from '../Lexical/Nodes/KanbanNode'
import { SharedImageNode } from '../Lexical/Nodes/SharedImageNode'
import { $createShipmentTrackingNode, DEFAULT_SHIPMENT_TRACKING_DATA } from '../Lexical/Nodes/ShipmentTrackingNode'
import { $createTimelineNode, TIMELINE_VERSION } from '../Lexical/Nodes/TimelineNode'
import { $createYouTubeNode } from '../Lexical/Nodes/YouTubeNode'
import BlocksEditorTheme from '../Lexical/Theme/Theme'
import { $createFileNode } from '../Plugins/EncryptedFilePlugin/Nodes/FileUtils'
import { $createBubbleNode } from '../Plugins/ItemBubblePlugin/Nodes/BubbleUtils'
import { $createRemoteImageNode } from '../Plugins/RemoteImagePlugin/RemoteImageNode'
import type { FileItem } from '@standardrednotes/snjs'

function checklistDocument(): string {
  const editor = createEditor({ nodes: [ListNode, ListItemNode] })
  editor.update(
    () => {
      const item = $createListItemNode(false).append($createTextNode('Ship release'))
      const dueAt = '2099-01-02T03:04:00.000Z'
      $setChecklistDueAt(item, dueAt)
      $setChecklistFlags(item, { pinned: true, priority: 'high' })
      $setChecklistRecurrence(item, createChecklistRecurrence('daily', dueAt, 'UTC'))
      $getRoot().append($createListNode('check').append(item))
    },
    { discrete: true },
  )
  return JSON.stringify(editor.getEditorState().toJSON())
}

function embeddedDocument(secret: string, ...fileIds: string[]): string {
  const editor = createHeadlessEditor({
    namespace: 'HeadlessSuperConverterConcurrencyFixture',
    theme: BlocksEditorTheme,
    editable: false,
    onError: (error: Error) => {
      throw error
    },
    nodes: SuperExportNodes,
  })
  editor.update(
    () => {
      $getRoot().append(
        $createParagraphNode().append($createTextNode(secret)),
        ...fileIds.map((id) => $createFileNode(id)),
      )
    },
    { discrete: true },
  )
  return JSON.stringify(editor.getEditorState().toJSON())
}

it('keeps footnote and attachment copy local to each concurrent HTML export', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const editor = createEditor({ nodes: SuperExportNodes })
  editor.update(
    () => {
      $getRoot().append(
        $createParagraphNode().append(
          $createFootnoteReferenceNode('example'),
          $createChecklistTotalNode(DEFAULT_CHECKLIST_TOTAL),
        ),
        $createFootnotesNode([{ footnoteId: 'example', content: 'Original note text' }]),
        new SharedImageNode({ fileName: 'example.png' }),
        $createYouTubeNode('ABCDEFGHIJK'),
      )
    },
    { discrete: true },
  )

  const input = JSON.stringify(editor.getEditorState().toJSON())
  const converter = new HeadlessSuperConverter()
  const [arabic, portuguese] = await Promise.all([
    converter.convertSuperStringToOtherFormat(input, 'html', { locale: 'ar-EG' }),
    converter.convertSuperStringToOtherFormat(input, 'html', { locale: 'pt-PT' }),
  ])
  expect(arabic).toContain('[حاشية سفلية]')
  expect(arabic).toContain('aria-label="الحواشي السفلية"')
  expect(arabic).toContain('١. Original note text')
  expect(arabic).toContain('example.png · هذا المرفق غير متاح في الصفحة المشتركة.')
  expect(portuguese).toContain('[Nota de rodapé]')
  expect(portuguese).toContain('aria-label="Notas de rodapé"')
  expect(portuguese).toContain('1. Original note text')
  expect(portuguese).toContain('example.png · Este anexo não está disponível na página partilhada.')
  expect(portuguese).toContain('title="Vídeo incorporado"')
  expect(portuguese).toContain('hl=pt-PT')
  expect(portuguese).toContain('Total: Nenhum montante correspondente')
  expect(i18n.language).toBe('en-US')
})

it.each(['txt', 'md'] as const)('uses the selected locale for generated labels in %s exports', async (format) => {
  initializeI18n()
  await changeLanguage('en-US')
  const editor = createEditor({ nodes: SuperExportNodes })
  editor.update(
    () => {
      $getRoot().append(
        $createCalloutNode({ variant: 'warning', text: 'Original warning' }),
        $createCommentNode({ text: 'Original comment' }),
        $createExcalidrawNode(),
        $createGanttChartNode({
          version: GANTT_VERSION,
          title: null,
          tasks: [{ name: '', section: '', start: '2026-01-01', duration: '5d' }],
        }),
        $createKanbanNode({ title: null, columns: [] }),
        $createShipmentTrackingNode({ ...DEFAULT_SHIPMENT_TRACKING_DATA, trackingNumber: '1234567890' }),
        $createTimelineNode({
          version: TIMELINE_VERSION,
          title: null,
          items: [{ id: 'item', label: '', start: '2026-01-01', end: '2026-01-02' }],
        }),
        $createParagraphNode().append($createBubbleNode('note-id')),
        $createRemoteImageNode('https://example.test/a.png'),
        $createRemoteImageNode('https://example.test/b.png', 'Authored alt'),
        new SharedImageNode({ fileName: 'example.png' }),
      )
    },
    { discrete: true },
  )

  const converter = new HeadlessSuperConverter()
  const input = JSON.stringify(editor.getEditorState().toJSON())
  const output = await converter.convertSuperStringToOtherFormat(input, format, { locale: 'pt-PT' })

  expect(output).toContain('[Aviso] Original warning')
  expect(output).toContain('[Comentário] Original comment')
  expect(output).toContain('[Desenho]')
  expect(output).toContain('title Plano do projeto')
  expect(output).toContain('Tarefa 1')
  expect(output).toContain('# Quadro Kanban')
  expect(output).toContain('Seguimento de encomendas: 1234567890')
  expect(output).toContain('# Cronologia')
  expect(output).toContain('Item sem título (2026-01-01 – 2026-01-02)')
  expect(output).toContain(i18n.getFixedT('pt-PT', 'editor')('exportItemReference', { id: 'note-id' }))
  expect(output).toContain('![Imagem](https://example.test/a.png)')
  expect(output).toContain('![Authored alt](https://example.test/b.png)')
  expect(output).toContain('example.png · Este anexo não está disponível na página partilhada.')
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toContain('[Warning] Original warning')
  expect(i18n.language).toBe('en-US')
})

it('projects localized checklist totals from one snapshot into text, HTML, and the PDF input', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const editor = createEditor({ nodes: SuperExportNodes })
  const config = { ...DEFAULT_CHECKLIST_TOTAL, scope: 'document' as const, display: 'all' as const }
  editor.update(
    () => {
      const item = $createListItemNode(false).append(
        $createTextNode('Tickets (12.50) '),
        $createChecklistTotalNode(config),
      )
      $getRoot().append(
        $createListNode('check').append(item),
        $createParagraphNode().append($createChecklistTotalNode({ ...config, title: 'Trip costs' })),
      )
    },
    { discrete: true },
  )

  const input = JSON.stringify(editor.getEditorState())
  const converter = new HeadlessSuperConverter()
  const options = { locale: 'pt-PT' }
  const outputs = await Promise.all(
    (['txt', 'md', 'html'] as const).map((format) => converter.convertSuperStringToOtherFormat(input, format, options)),
  )
  mockGeneratePDF.mockImplementationOnce(async (exportEditor) => {
    outputs.push((exportEditor as LexicalEditor).getEditorState().read(() => $getRoot().getTextContent()))
    return new Blob(['%PDF-1.7'], { type: 'application/pdf' })
  })
  await converter.convertSuperStringToPDFBlob(input, options)

  for (const output of outputs) {
    expect(output).toContain('Total: Todos 12,50')
    expect(output).toContain('Trip costs: Todos 12,50')
    expect(output).not.toContain('{{total:')
  }
  expect(outputs).toHaveLength(4)
  expect(await converter.convertSuperStringToOtherFormat(input, 'json', options)).toBe(input)
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toContain('{{total:document}}')
})

describe('HeadlessSuperConverter PDF Blob path', () => {
  beforeEach(() => {
    mockGeneratePDF.mockReset()
  })

  it('bounds file preparation and prevents an expired export from later starting a PDF job', async () => {
    jest.useFakeTimers()
    try {
      const converter = new HeadlessSuperConverter()
      let finishFile!: (value: string) => void
      const result = converter.convertSuperStringToPDFBlob(embeddedDocument('Timeout fixture', 'file-id'), {
        embedBehavior: 'inline',
        getFileItem: () => ({ mimeType: 'image/png', name: 'image.png' }) as FileItem,
        getFileBase64: () =>
          new Promise<string>((resolve) => {
            finishFile = resolve
          }),
      })
      const assertion = expect(result).rejects.toThrow('PDF export took too long')
      await jest.advanceTimersByTimeAsync(90_000)
      await assertion
      finishFile('data:image/png;base64,chart')
      for (let turn = 0; turn < 10; turn++) {
        await Promise.resolve()
      }
      expect(mockGeneratePDF).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('generates a real blank PDF for an empty note instead of returning an empty URL/string', async () => {
    const expected = new Blob(['%PDF-1.7\nblank page'], { type: 'application/pdf' })
    mockGeneratePDF.mockResolvedValue(expected)
    const converter = new HeadlessSuperConverter()

    const actual = await converter.convertSuperStringToPDFBlob('', { pdf: { pageSize: 'A4' } })

    expect(actual).toBe(expected)
    expect(actual.size).toBeGreaterThan(5)
    expect(mockGeneratePDF).toHaveBeenCalledTimes(1)
  })

  it('keeps the legacy string API CSP-safe without creating an object URL', async () => {
    const expected = new Blob(['%PDF-1.7\nbody'], { type: 'application/pdf' })
    mockGeneratePDF.mockResolvedValue(expected)
    const converter = new HeadlessSuperConverter()
    const createObjectURL = jest.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })

    const result = await converter.convertSuperStringToOtherFormat('', 'pdf', { pdf: { pageSize: 'LETTER' } })

    expect(result).toMatch(/^data:application\/pdf;base64,/)
    expect(createObjectURL).not.toHaveBeenCalled()
  })
})

describe('HeadlessSuperConverter portable checklist exports', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it.each(['txt', 'md', 'html'] as const)('includes semantic checklist deadlines in %s output', async (format) => {
    jest.useFakeTimers().setSystemTime(new Date('2098-01-01T00:00:00.000Z'))
    const converter = new HeadlessSuperConverter()

    const output = await converter.convertSuperStringToOtherFormat(checklistDocument(), format)

    expect(output).toContain('Ship release')
    expect(output).toContain('Due ')
    expect(output).toContain('2099')
    expect(output.match(/Due /g)).toHaveLength(1)
  })

  it('uses the captured export locale for generated checklist labels after the UI language changes', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    try {
      await changeLanguage('ar')
      const converter = new HeadlessSuperConverter()
      const output = await converter.convertSuperStringToOtherFormat(checklistDocument(), 'txt', {
        locale: 'pt-PT',
        now: Date.parse('2098-01-01T00:00:00.000Z'),
      })

      expect(output).toContain('Ship release')
      expect(output).toContain('Afixado · Prioridade alta · Prazo:')
      expect(output).toContain('Faltam')
      expect(output).toContain('Diariamente')
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('leaves the lossless JSON contract unchanged', async () => {
    const input = checklistDocument()
    const converter = new HeadlessSuperConverter()

    await expect(converter.convertSuperStringToOtherFormat(input, 'json')).resolves.toBe(input)
  })
})

describe('HeadlessSuperConverter concurrent export isolation', () => {
  it('uses the export language for reference and inline attachment labels after file loading changes the UI language', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    try {
      const converter = new HeadlessSuperConverter()
      const input = embeddedDocument('Attachments', 'kept-reference', 'inline-id')
      const output = await converter.convertSuperStringToOtherFormat(input, 'html', {
        embedBehavior: 'inline',
        getFileItem: (id) =>
          id === 'inline-id' ? ({ name: 'notes.txt', mimeType: 'text/plain' } as FileItem) : undefined,
        getFileBase64: async () => {
          await changeLanguage('ar')
          return 'data:text/plain;base64,bm90ZXM='
        },
      })

      expect(output).toContain('[Ficheiro: kept-reference]')
      expect(output).toContain('[Ficheiro: notes.txt]')
      expect(output).toContain('data-file-source="data:text/plain;base64,bm90ZXM="')
      await expect(converter.convertSuperStringToOtherFormat(input, 'json')).resolves.toBe(input)
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('keeps distinct secrets in their owning export while the first export awaits file I/O', async () => {
    const converter = new HeadlessSuperConverter()
    const alphaSecret = 'ALPHA_EXPORT_PRIVATE_13a2b'
    const betaSecret = 'BETA_EXPORT_PRIVATE_97c4d'
    const alphaFileId = 'alpha-file-id'
    const betaFileId = 'beta-file-id'
    let releaseAlpha!: () => void
    let markAlphaStarted!: () => void
    const alphaRelease = new Promise<void>((resolve) => {
      releaseAlpha = resolve
    })
    const alphaStarted = new Promise<void>((resolve) => {
      markAlphaStarted = resolve
    })
    const fileItem = (id: string) =>
      ({ uuid: id, name: `${id}.txt`, title: `${id}.txt`, mimeType: 'text/plain' }) as unknown as FileItem

    const alphaExport = converter.convertSuperStringToOtherFormat(embeddedDocument(alphaSecret, alphaFileId), 'html', {
      embedBehavior: 'inline',
      getFileItem: fileItem,
      getFileBase64: async (id) => {
        expect(id).toBe(alphaFileId)
        markAlphaStarted()
        await alphaRelease
        return 'data:text/plain;base64,YWxwaGE='
      },
    })

    await alphaStarted

    const betaExport = await converter.convertSuperStringToOtherFormat(embeddedDocument(betaSecret, betaFileId), 'md', {
      embedBehavior: 'inline',
      getFileItem: fileItem,
      getFileBase64: async (id) => {
        expect(id).toBe(betaFileId)
        return 'data:text/plain;base64,YmV0YQ=='
      },
    })
    releaseAlpha()
    const resolvedAlphaExport = await alphaExport

    expect(resolvedAlphaExport).toContain(alphaSecret)
    expect(resolvedAlphaExport).not.toContain(betaSecret)
    expect(betaExport).toContain(betaSecret)
    expect(betaExport).not.toContain(alphaSecret)
  })
})

/**
 * The two round-trip ends the converter itself owns: the TXT bytes a note
 * downloads as, and the depth a markdown note arrives with.
 *
 * Both fixtures are built through the real `ListItemNode.setIndent` / the real
 * `@lexical/markdown` conversion, so the tree has the shape Lexical actually
 * produces — an indented row inside a text-less WRAPPER list item.
 */
describe('HeadlessSuperConverter nested-checklist round trip', () => {
  const indentedChecklist = (rows: { depth: number; checked: boolean; text: string }[]): string => {
    const editor = createHeadlessEditor({
      namespace: 'BlocksEditor',
      theme: BlocksEditorTheme,
      editable: false,
      onError: (error: Error) => {
        throw error
      },
      nodes: SuperExportNodes,
    })
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const list = $createListNode('check')
        const items = rows.map((row) => $createListItemNode(row.checked).append($createTextNode(row.text)))
        list.append(...items)
        root.append(list)
        items.forEach((item, index) => {
          if (rows[index].depth > 0) {
            item.setIndent(rows[index].depth)
          }
        })
      },
      { discrete: true },
    )
    return JSON.stringify(editor.getEditorState())
  }

  it('exports the exact TXT bytes for a four-level list with mixed state', async () => {
    const converter = new HeadlessSuperConverter()

    const txt = await converter.convertSuperStringToOtherFormat(
      indentedChecklist([
        { depth: 0, checked: true, text: 'Pack' },
        { depth: 1, checked: false, text: 'Socks' },
        { depth: 2, checked: true, text: 'Wool' },
        { depth: 3, checked: false, text: 'Thick' },
      ]),
      'txt',
    )

    // Exact bytes: TXT is the format people grep and diff, and the whole point
    // is that `[x]`/`[ ]` and the depth are now in them.
    expect(txt).toBe('[x] Pack\n  [ ] Socks\n    [x] Wool\n      [ ] Thick')
  })

  it('imports two-space nested markdown at full depth', async () => {
    const converter = new HeadlessSuperConverter()
    const superString = converter.convertOtherFormatToSuperString(
      ['- [ ] a', '  - [x] b', '    - [ ] c', '      - [x] d', ''].join('\n'),
      'md',
    )

    // Round-tripped back out through TXT, which now carries both facts, so the
    // assertion is on bytes a human can read rather than on a tree shape. The
    // trailing blank is the empty paragraph the markdown import always leaves
    // behind; it is unrelated to the list and is pinned here rather than trimmed.
    await expect(converter.convertSuperStringToOtherFormat(superString, 'txt')).resolves.toBe(
      '[ ] a\n  [x] b\n    [ ] c\n      [x] d\n\n',
    )
  })
})
