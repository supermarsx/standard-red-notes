import { NoteType } from '@standardrednotes/features'
import { DecryptedItemInterface, FileItem, ItemContent, NoteContent, SNNote, SNTag } from '@standardrednotes/models'
import { ConversionResult } from './ConversionResult'
import { SuperConverterHTMLOptions } from '@standardrednotes/snjs'

export type HTMLToSuperConverterFunction = (html: string, options?: SuperConverterHTMLOptions) => string

export type ImportGeneratedCopy = {
  untitledNoteTitle: string
  googleKeep?: {
    linksHeading: string
    attachmentsHeading: string
    attachmentsNotice: string
  }
  evernote?: {
    noteTitle: (position: number) => string
    tagTitle: (position: number) => string
  }
}

export interface Converter {
  getImportType(): string

  getSupportedFileTypes?: () => string[]
  getFileExtension?: () => string

  isContentValid: (content: string) => boolean

  convert(
    file: File,
    dependencies: {
      insertNote: InsertNoteFn
      insertTag: InsertTagFn
      canUploadFiles: boolean
      uploadFile: UploadFileFn
      canUseSuper: boolean
      convertHTMLToSuper: HTMLToSuperConverterFunction
      convertMarkdownToSuper: (markdown: string) => string
      readFileAsText: (file: File) => Promise<string>
      generatedCopy?: ImportGeneratedCopy
      linkItems(
        item: DecryptedItemInterface<ItemContent>,
        itemToLink: DecryptedItemInterface<ItemContent>,
      ): Promise<void>
      cleanupItems(items: DecryptedItemInterface<ItemContent>[]): Promise<void>
    },
  ): Promise<ConversionResult>
}

export type InsertNoteFn = (options: {
  createdAt: Date
  updatedAt: Date
  title: string
  text: string
  noteType?: NoteType
  archived?: boolean
  pinned?: boolean
  trashed?: boolean
  editorIdentifier?: NoteContent['editorIdentifier']
  useSuperIfPossible: boolean
}) => Promise<SNNote>

export type InsertTagFn = (options: {
  createdAt: Date
  updatedAt: Date
  title: string
  references: SNTag['references']
}) => Promise<SNTag>

export type UploadFileFn = (file: File) => Promise<FileItem | undefined>

export type LinkItemsFn = (
  item: DecryptedItemInterface<ItemContent>,
  itemToLink: DecryptedItemInterface<ItemContent>,
) => Promise<void>

export type CleanupItemsFn = (items: DecryptedItemInterface<ItemContent>[]) => Promise<void>
