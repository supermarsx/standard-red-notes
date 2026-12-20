import { WebApplication } from '@/Application/WebApplication'
import { HeadlessSuperConverter } from '@/Components/SuperEditor/Tools/HeadlessSuperConverter'
import i18n from '@/Internationalization/i18n'
import {
  ContentType,
  FileItem,
  isItemExportable,
  isLitePayload,
  isNote,
  NoteType,
  PrefDefaults,
  PrefKey,
} from '@standardrednotes/snjs'
import { getBase64FromBlob } from './Utils'
import { isLiteNote } from './Items/rehydrateLazyDecryptedNote'
import { exportNoteBaseName, localizedArchiveFileName } from './localizedExportFileNames'

const headlessSuperConverter = new HeadlessSuperConverter()

export class MarkdownExportError extends Error {
  constructor(
    private readonly reason: 'exportMarkdownUnreadable' | 'exportMarkdownUnavailable',
    private readonly count: number,
  ) {
    super(i18n.t(`editor:${reason}`, { count }))
  }

  localizedMessage(): string {
    return i18n.t(`editor:${this.reason}`, { count: this.count })
  }
}

async function noteToMarkdown(
  application: WebApplication,
  note: { noteType?: string; text: string; uuid: string },
  locale: string,
): Promise<string> {
  if (note.noteType === NoteType.Super) {
    return headlessSuperConverter.convertSuperStringToOtherFormat(note.text, 'md', {
      locale,
      embedBehavior: application.getPreference(
        PrefKey.SuperNoteExportEmbedBehavior,
        PrefDefaults[PrefKey.SuperNoteExportEmbedBehavior],
      ),
      getFileItem: (id) => application.items.findItem<FileItem>(id),
      getFileBase64: async (id) => {
        try {
          const fileItem = application.items.findItem<FileItem>(id)
          if (!fileItem) {
            return
          }
          const fileBlob = await application.filesController.getFileBlob(fileItem)
          return fileBlob ? await getBase64FromBlob(fileBlob) : undefined
        } catch {
          return undefined
        }
      },
    })
  }
  // Plaintext and Markdown notes are already plain text.
  return note.text ?? ''
}

/**
 * Export every note in the account as a simple Markdown file, zipped. Super notes
 * are converted to Markdown via the headless Lexical converter; plaintext and
 * markdown notes are written as-is. Returns the number of notes exported (0 = no
 * notes, nothing downloaded).
 */
export async function exportAllNotesAsMarkdown(application: WebApplication): Promise<number> {
  const locale = i18n.resolvedLanguage ?? i18n.language
  const unreadableNotes = application.items.invalidItems.filter(
    (item) => item.content_type === ContentType.TYPES.Note && isItemExportable(item),
  )
  if (unreadableNotes.length > 0) {
    throw new MarkdownExportError('exportMarkdownUnreadable', unreadableNotes.length)
  }

  // Export every decrypted note, independent of the current vault, trash, archive, or list-display
  // filters. "Displayable" is a UI projection and silently omitted valid notes from an all-notes
  // export.
  const notes = application.items.items.filter(isNote).filter((note) => isItemExportable(note))
  if (notes.length === 0) {
    return 0
  }

  const data: { name: string; content: Blob }[] = []
  const unavailableNoteUuids: string[] = []
  for (const note of notes) {
    let text = note.text
    if (isLiteNote(note)) {
      const fullPayload = await application.sync.getFullContentPayload(note.uuid)
      const fullText = (fullPayload?.content as { text?: unknown } | undefined)?.text

      if (!fullPayload || isLitePayload(fullPayload) || typeof fullText !== 'string') {
        unavailableNoteUuids.push(note.uuid)
        continue
      }

      text = fullText
    }

    const markdown = await noteToMarkdown(application, { noteType: note.noteType, text, uuid: note.uuid }, locale)
    const title = exportNoteBaseName(note, locale)
    data.push({
      // Full uuid (not a prefix) guarantees a unique entry per note so two
      // same-titled notes can't collide and silently drop one from the export.
      name: `${title}-${note.uuid}.md`,
      content: new Blob([markdown], { type: 'text/markdown' }),
    })
  }

  if (unavailableNoteUuids.length > 0) {
    throw new MarkdownExportError('exportMarkdownUnavailable', unavailableNoteUuids.length)
  }

  const blob = await application.archiveService.zipData(data)
  application.archiveService.downloadData(
    blob,
    localizedArchiveFileName('exportMarkdownArchiveName', undefined, locale),
  )

  return notes.length
}
