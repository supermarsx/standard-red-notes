import {
  AppDataField,
  ContentType,
  DefaultAppDomain,
  isLitePayload,
  type NoteContent,
  type SNNote,
} from '@standardnotes/snjs'
import { NoteType } from '@standardnotes/features'
import type { WebApplication } from '@/Application/WebApplication'
import { flushAssistantNoteEditors } from '@/Assistant/assistantNoteChanges'
import { stripPrivateReviewMetadata } from '@/Components/SharedView/stripPrivateReviewMetadata'
import { loadNoteLayout, saveNoteLayout } from '../Layout/layoutSettings'

const SOURCE_KEY = 'srnForkSource' as AppDataField

export function noteForkSource(note: SNNote): string | undefined {
  const value = note.getAppDomainValue<unknown>(SOURCE_KEY)
  return typeof value === 'string' && value !== note.uuid ? value : undefined
}

export function canForkNote(application: WebApplication, note: SNNote): boolean {
  if (
    note.trashed ||
    isLitePayload(note.payload) ||
    application.sessions.isCurrentSessionReadOnly() ||
    !application.isAuthorizedToRenderItem(note)
  )
    return false
  const vault = application.vaults.getItemVault(note)
  return !vault?.isSharedVaultListing() || !application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)
}

export function buildForkContent(note: SNNote, title: string): NoteContent {
  return {
    title,
    text: note.noteType === NoteType.Super ? stripPrivateReviewMetadata(note.text) : note.text,
    editorIdentifier: note.editorIdentifier,
    noteType: note.noteType,
    spellcheck: note.spellcheck,
    editorWidth: note.editorWidth,
    hidePreview: note.hidePreview,
    protected: note.protected,
    passcodeProtected: note.content.passcodeProtected,
    references: [],
    appData: {
      [DefaultAppDomain]: { [SOURCE_KEY]: note.uuid, ...(note.localOnly ? { [AppDataField.LocalOnly]: true } : {}) },
    },
  }
}

export async function forkNote(application: WebApplication, note: SNNote, makeTitle: (source: SNNote) => string) {
  if (!canForkNote(application, note)) return undefined
  const user = application.sessions.getUser()
  await flushAssistantNoteEditors(application, note.uuid)
  const source = application.items.findItem<SNNote>(note.uuid)
  if (application.sessions.getUser() !== user || !source || !canForkNote(application, source)) return undefined

  const copy = application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
    ...buildForkContent(source, makeTitle(source)),
    passcodeProtected: application.protections.requiresPasscode(source) || undefined,
  })
  const fork = await application.mutator.insertItem(copy)
  saveNoteLayout(fork.uuid, loadNoteLayout(source.uuid))
  if (!fork.localOnly) void application.sync.sync().catch(console.error)
  return fork
}
