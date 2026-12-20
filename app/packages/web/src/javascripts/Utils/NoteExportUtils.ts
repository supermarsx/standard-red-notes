import { WebApplication } from '@/Application/WebApplication'
import { HeadlessSuperConverter } from '@/Components/SuperEditor/Tools/HeadlessSuperConverter'
import { NoteType, PrefKey, SNNote, PrefDefaults, FileItem, PrefValue, isItemExportable } from '@standardrednotes/snjs'
import { WebApplicationInterface } from '@standardrednotes/ui-services'
import { type ZipDirectoryEntry } from '@zip.js/zip.js'
import superEditorCSS from '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!../Components/SuperEditor/Lexical/Theme/editor.scss'
import snColorsCSS from '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!@standardrednotes/styles/src/Styles/_colors.scss'
import exportOverridesCSS from '!css-loader?{"sourceMap":false}!sass-loader?{"api":"modern","sassOptions":{"quietDeps":true,"silenceDeprecations":["import","legacy-js-api"]}}!../Components/SuperEditor/Lexical/Theme/export-overrides.scss'
import { getBase64FromBlob } from './Utils'
import {
  superStringToDocModel,
  buildPlainTextDocModel,
} from '@/Components/SuperEditor/Lexical/Utils/DocExport/DocModel'
import { buildDocxBlob } from '@/Components/SuperEditor/Lexical/Utils/DocExport/DocxGenerator'
import { buildOdtBlob } from '@/Components/SuperEditor/Lexical/Utils/DocExport/OdtGenerator'
import {
  PAGE_TOKEN,
  noteLayoutToPageLayoutOptions,
} from '@/Components/SuperEditor/Lexical/Utils/DocExport/PageLayoutOptions'
import { DEFAULT_NOTE_LAYOUT, loadNoteLayout } from '@/Components/SuperEditor/Layout/layoutSettings'
import { parseFileName, parseAndCreateZippableFileName } from '@standardrednotes/utils'
import { getFullNoteText } from './Items/rehydrateLazyDecryptedNote'
import { exportNoteBaseName, localizedArchiveFileName } from './localizedExportFileNames'
import { getAttachmentExportCopy } from './localizedAttachmentExport'
import i18n from '@/Internationalization/i18n'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import englishExportNotes from '@/Internationalization/Resources/en/exportNotes'

export const getNoteFormat = (application: WebApplicationInterface, note: SNNote) => {
  if (note.noteType === NoteType.Super) {
    const superNoteExportFormatPref = application.getPreference(
      PrefKey.SuperNoteExportFormat,
      PrefDefaults[PrefKey.SuperNoteExportFormat],
    )

    return superNoteExportFormatPref
  }

  const editor = application.componentManager.editorForNote(note)
  return editor.fileType
}

export const getNoteFileName = (application: WebApplicationInterface, note: SNNote, locale?: string): string => {
  const format = getNoteFormat(application, note)
  const filename = exportNoteBaseName(note, locale)
  return `${filename}.${format}`
}

const headlessSuperConverter = new HeadlessSuperConverter()

// note.title is untrusted: it can be set by another actor via an imported note
// (Google Keep / Evernote / Zoho / OneNote / HTML titles all flow straight into
// content.title) or by a write-capable member of a shared vault. Both export
// templates below interpolate it into markup, so it MUST be neutralized at the
// sink or a `</title><script>…` title executes when the exported .html is opened
// from disk, and a title with a newline injects arbitrary YAML frontmatter keys.
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Emit the title as a double-quoted YAML scalar: escape backslash and quote, and
// collapse newlines to the \n escape so the value can never open a new frontmatter
// key or close the --- block.
const escapeYamlDoubleQuoted = (value: string) =>
  '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n') + '"'

export const superHTML = (note: SNNote, content: string, locale = i18n.resolvedLanguage ?? i18n.language) => {
  const { code, dir } = getLocaleDescriptor(locale)
  const t = i18n.isInitialized ? i18n.getFixedT(locale, 'editor') : undefined
  const title = note.title.trim() ? note.title : (t?.('exportUntitledNote') ?? englishExportNotes.exportUntitledNote)

  return `<!DOCTYPE html>
<html lang="${code}" dir="${dir}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
${snColorsCSS.toString()}
${superEditorCSS.toString()}
${exportOverridesCSS.toString()}
    </style>
  </head>
  <body style="--font-size: 1rem; --line-height: 1.5; font-size: var(--font-size); line-height: var(--line-height);">
    ${content}
  </body>
</html>
`
}

export const superMarkdown = (note: SNNote, content: string) => `---
title: ${escapeYamlDoubleQuoted(note.title)}
created_at: ${note.created_at.toISOString()}
updated_at: ${note.serverUpdatedAt.toISOString()}
uuid: ${note.uuid}
---

${content}
`

const PDF_SIGNATURE = '%PDF-'

const readBlobAsArrayBuffer = (blob: Blob): Promise<ArrayBuffer> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read generated PDF'))
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result)
      } else {
        reject(new Error('Could not read generated PDF'))
      }
    }
    reader.readAsArrayBuffer(blob)
  })

/** Reject corrupt/HTML output before it is downloaded with a misleading .pdf suffix. */
export const validatePDFBlob = async (blob: Blob): Promise<Blob> => {
  const signatureBytes = new Uint8Array(await readBlobAsArrayBuffer(blob.slice(0, PDF_SIGNATURE.length)))
  const signature = String.fromCharCode(...signatureBytes)
  if (signature !== PDF_SIGNATURE) {
    throw new Error('Generated PDF did not contain a valid PDF signature')
  }
  return blob.type === 'application/pdf' ? blob : blob.slice(0, blob.size, 'application/pdf')
}

export const getNoteBlob = async (
  application: WebApplication,
  note: SNNote,
  superEmbedBehavior: PrefValue[PrefKey.SuperNoteExportEmbedBehavior],
  /**
   * LAZY-DECRYPT: the full note body. Under lazy-decrypt an un-opened note is a
   * body-less "lite" projection (`note.text === ''`), so callers MUST pass the
   * re-hydrated body here — reading raw `note.text` would export a blank file.
   * Defaults to `note.text` for the flag-off / already-full case.
   */
  noteText: string = note.text,
  /** Stable clock snapshot shared by every due-date projection in this export. */
  exportNow: number = Date.now(),
  pdf = false,
  locale = i18n.resolvedLanguage ?? i18n.language,
) => {
  const format = pdf ? 'pdf' : getNoteFormat(application, note)

  const getFileItem = (id: string) => application.items.findItem<FileItem>(id)
  const getFileBase64 = async (id: string) => {
    const fileItem = application.items.findItem<FileItem>(id)
    if (!fileItem) {
      return
    }
    const fileBlob = await application.filesController.getFileBlob(fileItem)
    if (!fileBlob) {
      return
    }
    return await getBase64FromBlob(fileBlob)
  }

  // Paginated formats honor the resolved per-note Page geometry and bands.
  // Text/data exports do not depend on physical page margins or dimensions.
  const layout = loadNoteLayout(note.uuid)
  const customGeometry = (
    [
      'pageSizeId',
      'customPageWidthMm',
      'customPageHeightMm',
      'orientation',
      'marginId',
      'customMargin',
      'columns',
    ] as const
  ).some((key) => layout[key] !== DEFAULT_NOTE_LAYOUT[key])
  const t = i18n.isInitialized ? i18n.getFixedT(locale, 'editor') : undefined
  const pageLayoutOptions = noteLayoutToPageLayoutOptions(
    layout,
    ['docx', 'odt', 'pdf'].includes(format) && (!pdf || customGeometry),
    t?.('viewPageNumber', { number: PAGE_TOKEN, defaultValue: `Page ${PAGE_TOKEN}` }) ?? `Page ${PAGE_TOKEN}`,
    format === 'pdf' ? locale : undefined,
  )

  if (pdf && note.noteType === NoteType.Plain) {
    const { renderPDFInWorker } = await import('@/Components/SuperEditor/Lexical/Utils/PDFExport/PDFWorkerClient')
    const pageSize = application.getPreference(
      PrefKey.SuperNoteExportPDFPageSize,
      PrefDefaults[PrefKey.SuperNoteExportPDFPageSize],
    )
    const paragraphs = noteText.split(/\r?\n/).map((line) => ({ type: 'Text' as const, children: line || ' ' }))
    return validatePDFBlob(await renderPDFInWorker(paragraphs, pageSize, [], false, pageLayoutOptions))
  }

  // Structured DOCX / ODT: build the shared DocModel (a real Lexical-tree walk)
  // and emit genuine OOXML / ODF — replacing the old Word-only altChunk hack, so
  // the files open faithfully in Word, LibreOffice, Google Docs and Pages.
  if (format === 'docx' || format === 'odt') {
    const attachmentCopy = getAttachmentExportCopy(locale)
    const blocks =
      note.noteType === NoteType.Super
        ? await superStringToDocModel(noteText, {
            renderDiagrams: true,
            embedBehavior: superEmbedBehavior,
            getFileItem,
            getFileBase64,
            attachmentCopy,
            now: exportNow,
            locale,
          })
        : buildPlainTextDocModel(noteText)
    return format === 'docx'
      ? buildDocxBlob(blocks, pageLayoutOptions, attachmentCopy.image)
      : buildOdtBlob(blocks, pageLayoutOptions, attachmentCopy.image, locale)
  }

  let type: string
  switch (format) {
    case 'html':
      type = 'text/html'
      break
    case 'json':
      type = 'application/json'
      break
    case 'md':
      type = 'text/markdown'
      break
    case 'pdf':
      type = 'application/pdf'
      break
    default:
      type = 'text/plain'
      break
  }
  if (note.noteType === NoteType.Super) {
    if (format === 'pdf') {
      const pdf = await headlessSuperConverter.convertSuperStringToPDFBlob(noteText, {
        embedBehavior: superEmbedBehavior,
        getFileItem,
        getFileBase64,
        pdf: {
          pageSize: application.getPreference(
            PrefKey.SuperNoteExportPDFPageSize,
            PrefDefaults[PrefKey.SuperNoteExportPDFPageSize],
          ),
          pageLayout: pageLayoutOptions,
        },
        now: exportNow,
        locale,
      })
      return validatePDFBlob(pdf)
    }

    const content = await headlessSuperConverter.convertSuperStringToOtherFormat(
      noteText,
      format as 'txt' | 'md' | 'html' | 'json',
      {
        embedBehavior: superEmbedBehavior,
        getFileItem,
        getFileBase64,
        pdf: {
          pageSize: application.getPreference(
            PrefKey.SuperNoteExportPDFPageSize,
            PrefDefaults[PrefKey.SuperNoteExportPDFPageSize],
          ),
          pageLayout: pageLayoutOptions,
        },
        now: exportNow,
        locale,
      },
    )
    const useMDFrontmatter =
      format === 'md' &&
      application.getPreference(
        PrefKey.SuperNoteExportUseMDFrontmatter,
        PrefDefaults[PrefKey.SuperNoteExportUseMDFrontmatter],
      )
    const result =
      format === 'html' ? superHTML(note, content, locale) : useMDFrontmatter ? superMarkdown(note, content) : content
    const blob = new Blob([result], {
      type,
    })
    return blob
  }
  const blob = new Blob([noteText], {
    type,
  })
  return blob
}

const isSuperNote = (note: SNNote) => {
  return note.noteType === NoteType.Super
}

export const noteHasEmbeddedFiles = (note: SNNote, noteText: string = note.text) => {
  return noteText.includes('"type":"snfile"')
}

const noteRequiresFolder = (
  note: SNNote,
  superExportFormat: PrefValue[PrefKey.SuperNoteExportFormat],
  superEmbedBehavior: PrefValue[PrefKey.SuperNoteExportEmbedBehavior],
  noteText: string = note.text,
) => {
  if (!isSuperNote(note)) {
    return false
  }
  if (
    superExportFormat === 'json' ||
    superExportFormat === 'pdf' ||
    superExportFormat === 'docx' ||
    superExportFormat === 'odt' ||
    (superExportFormat as string) === 'txt'
  ) {
    return false
  }
  if (superEmbedBehavior !== 'separate') {
    return false
  }
  return noteHasEmbeddedFiles(note, noteText)
}

const addEmbeddedFilesToFolder = async (
  application: WebApplication,
  note: SNNote,
  folder: ZipDirectoryEntry,
  noteText: string = note.text,
) => {
  try {
    const filenameCounts: Record<string, number> = {}
    const embeddedFileIDs = headlessSuperConverter.getEmbeddedFileIDsFromSuperString(noteText)
    for (const embeddedFileID of embeddedFileIDs) {
      const fileItem = application.items.findItem<FileItem>(embeddedFileID)
      if (!fileItem) {
        continue
      }
      const embeddedFileBlob = await application.filesController.getFileBlob(fileItem)
      if (!embeddedFileBlob) {
        continue
      }
      filenameCounts[fileItem.title] =
        filenameCounts[fileItem.title] == undefined ? 0 : filenameCounts[fileItem.title] + 1
      let name = fileItem.title
      if (filenameCounts[fileItem.title] > 0) {
        const { name: _name, ext } = parseFileName(fileItem.title)
        name = `${_name}-${fileItem.uuid}.${ext}`
      }
      folder.addBlob(parseAndCreateZippableFileName(name), embeddedFileBlob)
    }
  } catch (error) {
    console.error(error)
  }
}

export const createQuickPdfExport = async (application: WebApplication, note: SNNote, editorSnapshot?: string) => {
  if (!isItemExportable(note) || (note.noteType !== NoteType.Super && note.noteType !== NoteType.Plain)) {
    return undefined
  }
  const canExport = () => application.isAuthorizedToRenderItem(note)
  if (!canExport()) {
    return undefined
  }
  const locale = i18n.resolvedLanguage ?? i18n.language
  const noteText = editorSnapshot ?? (await getFullNoteText(application.sync, note))
  const blob = await getNoteBlob(application, note, 'inline', noteText, Date.now(), true, locale)
  return canExport() ? { blob, fileName: `${exportNoteBaseName(note, locale)}.pdf` } : undefined
}

export const createNoteExport = async (
  application: WebApplication,
  notes: SNNote[],
  locale = i18n.resolvedLanguage ?? i18n.language,
): Promise<
  | {
      blob: Blob
      fileName: string
    }
  | undefined
> => {
  // A note export is human-consumable / decrypted output, so never emit an items key or user
  // preferences even if a caller passes one in (shared rule with the bulk + storage exports).
  notes = notes.filter((note) => isItemExportable(note))
  const canExport = () => notes.every((note) => application.isAuthorizedToRenderItem(note))
  if (notes.length === 0 || !canExport()) {
    return
  }

  // One export operation owns one clock snapshot. A multi-note archive therefore
  // cannot disagree about "time left" merely because an item crossed a minute or
  // deadline boundary while later notes were still being converted.
  const exportNow = Date.now()

  const superExportFormatPref = application.getPreference(
    PrefKey.SuperNoteExportFormat,
    PrefDefaults[PrefKey.SuperNoteExportFormat],
  )
  const superEmbedBehaviorPref =
    superExportFormatPref === 'pdf' || superExportFormatPref === 'docx' || superExportFormatPref === 'odt'
      ? 'inline'
      : application.getPreference(
          PrefKey.SuperNoteExportEmbedBehavior,
          PrefDefaults[PrefKey.SuperNoteExportEmbedBehavior],
        )

  if (notes.length === 1) {
    // LAZY-DECRYPT: an un-opened note is a body-less "lite" projection
    // (`note.text === ''`); re-hydrate the full body from IndexedDB before reading
    // it, or the export writes a blank file and silently drops embedded files.
    // No-op / byte-identical when the flag is off (note is never lite).
    const singleNote = notes[0]
    const singleNoteText = await getFullNoteText(application.sync, singleNote)

    if (!noteRequiresFolder(singleNote, superExportFormatPref, superEmbedBehaviorPref, singleNoteText)) {
      const blob = await getNoteBlob(
        application,
        singleNote,
        superEmbedBehaviorPref,
        singleNoteText,
        exportNow,
        false,
        locale,
      )
      const fileName = getNoteFileName(application, singleNote, locale)
      if (!canExport()) {
        return
      }
      return {
        blob,
        fileName,
      }
    }

    const zip = await import('@zip.js/zip.js')
    const zipFS = new zip.fs.FS()
    const { root } = zipFS

    const blob = await getNoteBlob(
      application,
      singleNote,
      superEmbedBehaviorPref,
      singleNoteText,
      exportNow,
      false,
      locale,
    )
    const fileName = parseAndCreateZippableFileName(getNoteFileName(application, singleNote, locale))
    root.addBlob(fileName, blob)

    await addEmbeddedFilesToFolder(application, singleNote, root, singleNoteText)

    const zippedBlob = await zipFS.exportBlob()
    if (!canExport()) {
      return
    }
    return {
      blob: zippedBlob,
      fileName: fileName + '.zip',
    }
  }

  const zip = await import('@zip.js/zip.js')
  const zipFS = new zip.fs.FS()
  const { root } = zipFS

  const filenameCounts: Record<string, number> = {}

  for (const note of notes) {
    // LAZY-DECRYPT: re-hydrate each note's body before it is read (see above).
    const noteText = await getFullNoteText(application.sync, note)
    const blob = await getNoteBlob(application, note, superEmbedBehaviorPref, noteText, exportNow, false, locale)
    const _name = parseAndCreateZippableFileName(getNoteFileName(application, note, locale))

    filenameCounts[_name] = filenameCounts[_name] == undefined ? 0 : filenameCounts[_name] + 1

    const currentFileNameIndex = filenameCounts[_name]

    const fileName = parseAndCreateZippableFileName(_name, currentFileNameIndex > 0 ? ` - ${currentFileNameIndex}` : '')

    if (!noteRequiresFolder(note, superExportFormatPref, superEmbedBehaviorPref, noteText)) {
      root.addBlob(fileName, blob)
      continue
    }

    const { name } = parseFileName(fileName)
    const folder = root.addDirectory(name)
    folder.addBlob(fileName, blob)
    await addEmbeddedFilesToFolder(application, note, folder, noteText)
  }

  const zippedBlob = await zipFS.exportBlob()
  if (!canExport()) {
    return
  }

  return {
    blob: zippedBlob,
    fileName: localizedArchiveFileName('exportArchiveName', undefined, locale),
  }
}
