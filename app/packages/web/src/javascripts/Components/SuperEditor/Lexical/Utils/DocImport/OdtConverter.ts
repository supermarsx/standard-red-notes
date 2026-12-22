/**
 * ODT (OpenDocument Text) → Super import converter (web-only).
 *
 * Like `DocxConverter`, this reuses the existing HTML→Super seam: it unzips the
 * .odt with `@zip.js/zip.js` (already a web dependency), walks `content.xml`
 * with the DOM `DOMParser`, and emits plain HTML — resolving the automatic text
 * styles into `<strong>/<em>/…` and inlining `Pictures/*` as base64 `<img>` —
 * then hands that HTML to the injected `convertHTMLToSuper(html)`.
 *
 * ODF-only constructs (footnotes, comments, text boxes, exact fonts/spacing) are
 * flattened to their text or dropped; the note's readable content and structure
 * survive. This mirrors the export fidelity boundary in `.orchestration/plans/t46.md`.
 */
import { parseFileName } from '@standardrednotes/utils'
import { Converter } from '@standardrednotes/ui-services'
import { DocumentImportError } from './DocumentImportError'

export const ODT_IMPORT_MIME_TYPE = 'application/vnd.oasis.opendocument.text'

// Decompression-bomb guards. The import pipeline caps the COMPRESSED .odt at
// `MaxImportFileSizeBytes` (50MB), but deflate can expand ~1000x, so a small archive
// can still decompress to gigabytes and exhaust memory. We reject past these
// DECOMPRESSED ceilings using each entry's central-directory `uncompressedSize`,
// checked BEFORE `getData` ever materializes the bytes. The ceilings are far above
// any legitimate note (a real content.xml is a few MB; images a few MB each) yet
// well under an OOM.
const MAX_ENTRY_DECOMPRESSED_BYTES = 100 * 1_000_000
const MAX_TOTAL_DECOMPRESSED_BYTES = 300 * 1_000_000
const MAX_ZIP_ENTRY_COUNT = 4096

const PICTURE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
}

export class OdtConverter implements Converter {
  getImportType(): string {
    return 'odt'
  }

  getFileExtension(): string {
    return 'odt'
  }

  getSupportedFileTypes(): string[] {
    return [ODT_IMPORT_MIME_TYPE]
  }

  /** A .odt is a zip; read as text it still begins with the "PK" magic. */
  isContentValid(content: string): boolean {
    return content.startsWith('PK')
  }

  convert: Converter['convert'] = async (file, { insertNote, convertHTMLToSuper, canUseSuper }) => {
    if (!canUseSuper) {
      throw new DocumentImportError(
        'importUiRequiresEditor',
        'Importing an OpenDocument (.odt) requires the Super editor',
      )
    }

    const arrayBuffer = await file.arrayBuffer()

    const [zip, { odfContentToHtml }] = await Promise.all([
      import('@zip.js/zip.js'),
      import('./odfContentToHtml'),
    ])
    const { ZipReader, Uint8ArrayReader, TextWriter, Data64URIWriter } = zip
    const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(arrayBuffer)))

    let contentXml = ''
    let stylesXml = ''
    const pictures = new Map<string, string>()

    try {
      const entries = await reader.getEntries()
      if (entries.length > MAX_ZIP_ENTRY_COUNT) {
        throw new DocumentImportError(
          'importUiOdtTooManyEntries',
          'The .odt file has too many entries to import safely',
        )
      }
      let totalDecompressedBytes = 0
      for (const entry of entries) {
        if (entry.directory || !entry.getData) {
          continue
        }
        const isContent = entry.filename === 'content.xml'
        const isStyles = entry.filename === 'styles.xml'
        const isPicture = entry.filename.startsWith('Pictures/')
        if (!isContent && !isStyles && !isPicture) {
          continue
        }
        // Bound decompressed size BEFORE materializing the entry, per-entry and in
        // total, so a decompression bomb is rejected rather than buffered into memory.
        const uncompressedSize = entry.uncompressedSize ?? 0
        if (uncompressedSize > MAX_ENTRY_DECOMPRESSED_BYTES) {
          throw new DocumentImportError(
            'importUiOdtEntryTooLarge',
            'The .odt file is too large to import because of an oversized entry',
          )
        }
        totalDecompressedBytes += uncompressedSize
        if (totalDecompressedBytes > MAX_TOTAL_DECOMPRESSED_BYTES) {
          throw new DocumentImportError('importUiOdtExpandedTooLarge', 'The expanded .odt file is too large to import')
        }
        if (isContent) {
          contentXml = await entry.getData(new TextWriter())
        } else if (isStyles) {
          stylesXml = await entry.getData(new TextWriter())
        } else {
          const ext = (entry.filename.split('.').pop() || '').toLowerCase()
          const mime = PICTURE_MIME_BY_EXT[ext] || 'application/octet-stream'
          pictures.set(entry.filename, await entry.getData(new Data64URIWriter(mime)))
        }
      }
    } catch (cause) {
      if (cause instanceof DocumentImportError) {
        throw cause
      }
      throw new DocumentImportError('importUiOdtUnreadable', 'Could not unpack the OpenDocument (.odt) file', { cause })
    } finally {
      await reader.close()
    }

    if (!contentXml) {
      throw new DocumentImportError('importUiOdtMissingBody', 'The .odt file has no content.xml')
    }

    const parser = new DOMParser()
    const contentDoc = parser.parseFromString(contentXml, 'application/xml')
    if (contentDoc.getElementsByTagName('parsererror').length) {
      throw new DocumentImportError('importUiOdtUnreadable', 'Could not read the OpenDocument (.odt) content')
    }
    const stylesDoc = stylesXml ? parser.parseFromString(stylesXml, 'application/xml') : null

    const html = odfContentToHtml(contentDoc, stylesDoc, pictures)
    const text = convertHTMLToSuper(html)

    const { name } = parseFileName(file.name)
    const createdAtDate = file.lastModified ? new Date(file.lastModified) : new Date()
    const updatedAtDate = file.lastModified ? new Date(file.lastModified) : new Date()

    const note = await insertNote({
      createdAt: createdAtDate,
      updatedAt: updatedAtDate,
      title: name,
      text,
      useSuperIfPossible: true,
    })

    return {
      successful: [note],
      errored: [],
    }
  }
}
