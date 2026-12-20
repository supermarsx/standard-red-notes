import { ContentType, NoteType, SNNote } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { normalizeNoteLayout, resetNoteLayout, saveNoteLayout } from '@/Components/SuperEditor/Layout/layoutSettings'

// The export path must re-hydrate each note's body before reading it: under
// lazy-decrypt an un-opened note is a body-less "lite" projection (text === ''),
// so reading raw note.text writes a BLANK file. Mock the rehydration helper so we
// can assert the export actually calls it and uses its (full) result — not the
// note's empty in-memory text.
const getFullNoteTextMock = jest.fn<Promise<string>, [unknown, SNNote]>()
const renderPdfMock = jest.fn()
jest.mock('@/Components/SuperEditor/Lexical/Utils/PDFExport/PDFWorkerClient', () => ({
  renderPDFInWorker: (...args: unknown[]) => renderPdfMock(...args),
}))
jest.mock('./Items/rehydrateLazyDecryptedNote', () => ({
  getFullNoteText: (sync: unknown, note: SNNote) => getFullNoteTextMock(sync, note),
}))

// superHTML inlines three SCSS bundles via `${css.toString()}`. Under jest those
// specifiers map to identity-obj-proxy, whose `.toString` is a string (not callable),
// so stub them with a real toString — the CSS content is irrelevant to these assertions.
jest.mock(
  '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!../Components/SuperEditor/Lexical/Theme/editor.scss',
  () => ({ __esModule: true, default: '' }),
  { virtual: true },
)
jest.mock(
  '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!@standardrednotes/styles/src/Styles/_colors.scss',
  () => ({ __esModule: true, default: '' }),
  { virtual: true },
)
jest.mock(
  '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!../Components/SuperEditor/Lexical/Theme/export-overrides.scss',
  () => ({ __esModule: true, default: '' }),
  { virtual: true },
)

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createNoteExport, createQuickPdfExport, noteHasEmbeddedFiles, superHTML, superMarkdown, validatePDFBlob } =
  require('./NoteExportUtils') as typeof import('./NoteExportUtils')

const makeLiteNote = (overrides: Partial<SNNote> = {}): SNNote => {
  return {
    uuid: 'note-uuid-1',
    // Real notes always carry a content_type; the export path now filters on it
    // (never emit an items key / user preferences), so the mock must set it too.
    content_type: ContentType.TYPES.Note,
    title: 'Lite Note',
    // LITE: body was stripped on cold-load — reading this directly exports blank.
    text: '',
    noteType: NoteType.Plain,
    ...overrides,
  } as unknown as SNNote
}

const makeApplication = (): WebApplication => {
  return {
    // getPreference(key, default) → return the default in tests.
    getPreference: (_key: unknown, def: unknown) => def,
    isAuthorizedToRenderItem: () => true,
    sync: { id: 'sync-slice' },
    componentManager: {
      editorForNote: () => ({ fileType: 'txt' }),
    },
  } as unknown as WebApplication
}

describe('createNoteExport (lazy-decrypt re-hydration)', () => {
  beforeEach(() => {
    getFullNoteTextMock.mockReset()
  })

  it('refuses both exports before reading a locked note body', async () => {
    const application = makeApplication()
    application.isAuthorizedToRenderItem = () => false
    const note = makeLiteNote()

    expect(await createNoteExport(application, [note])).toBeUndefined()
    expect(await createQuickPdfExport(application, note)).toBeUndefined()
    expect(getFullNoteTextMock).not.toHaveBeenCalled()
  })

  it('re-hydrates the note body and exports the FULL text (not the empty lite text)', async () => {
    const application = makeApplication()
    const note = makeLiteNote()
    const REHYDRATED = 'the real body that lives only on disk'
    getFullNoteTextMock.mockResolvedValue(REHYDRATED)

    const result = await createNoteExport(application, [note])

    // The export MUST route through the rehydration helper (with the sync slice).
    expect(getFullNoteTextMock).toHaveBeenCalledTimes(1)
    expect(getFullNoteTextMock).toHaveBeenCalledWith(application.sync, note)

    // And the produced blob must contain the re-hydrated body, so its size matches
    // the full text — NOT 0, which is what reading raw note.text ('') would give.
    expect(result).toBeDefined()
    expect(result?.blob.size).toBe(new Blob([REHYDRATED]).size)
    expect(result?.blob.size).toBeGreaterThan(0)
  })

  it('uses the active language for untitled filenames and preserves authored titles', async () => {
    initializeI18n()
    getFullNoteTextMock.mockResolvedValue('body')
    const application = makeApplication()
    const untitled = makeLiteNote({ title: '' })
    const named = makeLiteNote({ title: 'Research notes' })
    try {
      await changeLanguage('pt-PT')
      expect((await createNoteExport(application, [untitled]))?.fileName).toBe('Nota sem título.txt')
      expect((await createNoteExport(application, [named]))?.fileName).toBe('Research notes.txt')
      expect(superHTML(untitled, '<p>body</p>')).toContain('<title>Nota sem título</title>')
      expect(superHTML(named, '<p>body</p>')).toContain('<title>Research notes</title>')
      expect(superHTML(named, '<p>body</p>')).toContain('<html lang="pt-PT" dir="ltr">')
      await changeLanguage('ru')
      expect((await createNoteExport(application, [untitled]))?.fileName).toBe('Заметка без названия.txt')
      expect(superHTML(untitled, '<p>body</p>')).toContain('<title>Заметка без названия</title>')
      await changeLanguage('ar')
      const body = '<p dir="ltr">Research notes</p><p dir="rtl">ملاحظات</p>'
      const html = superHTML(named, body)
      expect(html).toContain('<html lang="ar" dir="rtl">')
      expect(html).toContain(body)
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('keeps the language selected at export start when loading an untitled note', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    const application = makeApplication()
    getFullNoteTextMock.mockImplementationOnce(async () => {
      await changeLanguage('ar')
      return 'body'
    })
    try {
      expect((await createNoteExport(application, [makeLiteNote({ title: '' })]))?.fileName).toBe('Nota sem título.txt')
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('exports EMPTY when the body cannot be re-hydrated (guards the assertion above is meaningful)', async () => {
    // Control: if re-hydration yields '' (the pre-fix behavior of reading raw
    // note.text), the blob is empty. This proves the non-empty size above is due to
    // the re-hydrated body, not incidental content.
    const application = makeApplication()
    const note = makeLiteNote()
    getFullNoteTextMock.mockResolvedValue('')

    const result = await createNoteExport(application, [note])

    expect(getFullNoteTextMock).toHaveBeenCalledTimes(1)
    expect(result?.blob.size).toBe(0)
  })

  it('EXCLUDES an items key / user preferences from a note export (no key-material leak)', async () => {
    const application = makeApplication()
    getFullNoteTextMock.mockResolvedValue('body')

    const itemsKey = makeLiteNote({ content_type: ContentType.TYPES.ItemsKey } as Partial<SNNote>)
    const userPrefs = makeLiteNote({ content_type: ContentType.TYPES.UserPrefs } as Partial<SNNote>)

    // A set containing ONLY non-exportable items produces nothing (all filtered out).
    const result = await createNoteExport(application, [itemsKey, userPrefs])

    expect(result).toBeUndefined()
    // The re-hydration/export path must never even run for a non-exportable item.
    expect(getFullNoteTextMock).not.toHaveBeenCalled()
  })
})

describe('note.title escaping (cross-actor XSS + YAML frontmatter injection)', () => {
  // note.title is attacker-influenceable: an imported note (Google Keep / Evernote /
  // Zoho / OneNote / HTML) carries a title straight from the file, and a write-capable
  // shared-vault member's title syncs to everyone. Both export templates interpolate
  // it into markup, so the raw payload must never survive to the output.

  it('HTML: neutralizes a </title><script> title so it cannot execute on open', () => {
    const payload = '</title><script>alert(document.domain)</script>'
    const note = makeLiteNote({ title: payload } as Partial<SNNote>)

    const html = superHTML(note, '<p>body</p>')

    // False-green: pre-fix the template emits `<title>${note.title}</title>`, so the
    // raw `</title><script>…</script>` appears verbatim and this assertion FAILS.
    expect(html).not.toContain('<script>alert(document.domain)</script>')
    expect(html).not.toContain('</title><script>')
    // Post-fix the payload is HTML-escaped inside the <title> text node.
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;alert(document.domain)&lt;/script&gt;</title>')
  })

  it('MD: a title with a newline cannot inject a YAML frontmatter key or close the block', () => {
    const note = makeLiteNote({
      title: 'x\npermalink: /evil',
      // superMarkdown reads these for the other frontmatter fields.
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      serverUpdatedAt: new Date('2026-01-02T00:00:00.000Z'),
    } as unknown as Partial<SNNote>)

    const md = superMarkdown(note, 'body')

    // False-green: pre-fix `title: ${note.title}` spills the newline, so `permalink: /evil`
    // becomes its own top-level YAML key — this assertion FAILS.
    expect(md).not.toMatch(/^permalink: \/evil$/m)
    // Post-fix the value is a single double-quoted scalar with the newline as \n.
    expect(md).toContain('title: "x\\npermalink: /evil"')
  })
})

describe('noteHasEmbeddedFiles', () => {
  it('detects embedded files from the RE-HYDRATED text, not the empty lite text', () => {
    const note = makeLiteNote({ noteType: NoteType.Super } as Partial<SNNote>)
    // Raw lite text is empty → false; but the re-hydrated body has an snfile node.
    expect(noteHasEmbeddedFiles(note)).toBe(false)
    expect(noteHasEmbeddedFiles(note, '[{"type":"snfile","id":"x"}]')).toBe(true)
  })
})

describe('PDF output validation', () => {
  it('keeps the export language for quick PDF page numbers and filenames during a language change', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    const application = { ...makeApplication(), getPreference: () => 'A4' } as unknown as WebApplication
    const note = makeLiteNote({ uuid: 'local-page-label', title: '' })
    saveNoteLayout(
      note.uuid,
      normalizeNoteLayout({
        pageNumbering: { enabled: true, format: 'page-n', align: 'center', location: 'footer', startAt: 3 },
      }),
    )
    getFullNoteTextMock.mockImplementationOnce(async () => {
      await changeLanguage('ar')
      return 'Text'
    })
    renderPdfMock.mockResolvedValue(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))
    try {
      const exported = await createQuickPdfExport(application, note)
      expect(exported?.fileName).toBe('Nota sem título.pdf')
      expect(renderPdfMock).toHaveBeenLastCalledWith(
        [{ type: 'Text', children: 'Text' }],
        'A4',
        [],
        false,
        expect.objectContaining({
          pageNumberLabel: 'Página {page}',
          pageNumberLocale: 'pt-PT',
          pageNumber: expect.objectContaining({ startAt: 3 }),
        }),
      )
    } finally {
      resetNoteLayout(note.uuid)
      await changeLanguage('en-US')
    }
  })

  it('downloads a real PDF directly for a plain note using its restored text and saved page size', async () => {
    const application = { ...makeApplication(), getPreference: () => 'A5' } as unknown as WebApplication
    const note = makeLiteNote()
    getFullNoteTextMock.mockResolvedValue('First line\n\nLast line')
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
    renderPdfMock.mockResolvedValue(pdf)
    const exported = await createQuickPdfExport(application, note)
    expect(renderPdfMock).toHaveBeenCalledWith(
      [
        { type: 'Text', children: 'First line' },
        { type: 'Text', children: ' ' },
        { type: 'Text', children: 'Last line' },
      ],
      'A5',
      [],
      false,
      undefined,
    )
    expect(exported).toEqual({ blob: pdf, fileName: 'Lite Note.pdf' })
  })
  const readText = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(reader.error)
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })

  it('accepts %PDF bytes and normalizes their MIME type', async () => {
    const raw = new Blob(['%PDF-1.7\nbody'], { type: 'application/octet-stream' })

    const pdf = await validatePDFBlob(raw)

    expect(pdf.type).toBe('application/pdf')
    expect(await readText(pdf.slice(0, 5))).toBe('%PDF-')
  })

  it('rejects an HTML/error response instead of downloading it as .pdf', async () => {
    const html = new Blob(['<html><h1>405 Not Allowed</h1></html>'], { type: 'text/html' })

    await expect(validatePDFBlob(html)).rejects.toThrow('valid PDF signature')
  })
})
