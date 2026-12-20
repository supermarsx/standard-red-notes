import {
  AppDataField,
  ContentType,
  DefaultAppDomain,
  isLitePayload,
  isNote,
  MutationType,
  SyncMode,
  type NoteContent,
  type NoteMutator,
  type SNNote,
} from '@standardrednotes/snjs'
import { PayloadEmitSource } from '@standardrednotes/models'
import { NoteType } from '@standardrednotes/features'
import type { WebApplication } from '@/Application/WebApplication'
import { flushAssistantNoteEditors } from '@/Assistant/assistantNoteChanges'
import { stripPrivateReviewMetadata } from '@/Components/SharedView/stripPrivateReviewMetadata'
import { loadNoteLayout, saveNoteLayout } from '../Layout/layoutSettings'
import { getDiffableTextFromContent } from '@/Components/RevisionHistoryModal/RevisionDiff'
import { compareForkBodies } from './forkChanges'

const SOURCE_KEY = 'srnForkSource' as AppDataField

export function noteForkSource(note: SNNote): string | undefined {
  const value = note.getAppDomainValue<unknown>(SOURCE_KEY)
  return typeof value === 'string' && value !== note.uuid ? value : undefined
}

function readableForkNote(application: WebApplication, uuid: string): SNNote | undefined {
  const note = application.items.findItem(uuid)
  return note && isNote(note) && !note.trashed && application.isAuthorizedToRenderItem(note) ? note : undefined
}

export function resolveForkSourceNote(application: WebApplication, note: SNNote): SNNote | undefined {
  const sourceId = noteForkSource(note)
  return sourceId ? readableForkNote(application, sourceId) : undefined
}

export function listForkRelations(application: WebApplication, uuid: string) {
  const note = readableForkNote(application, uuid)
  const source = note && resolveForkSourceNote(application, note)
  const forks = note
    ? application.items
        .getItems<SNNote>(ContentType.TYPES.Note)
        .filter(
          (candidate) =>
            noteForkSource(candidate) === uuid && !candidate.trashed && application.isAuthorizedToRenderItem(candidate),
        )
        .sort((left, right) => left.title.localeCompare(right.title))
    : []
  return { source, forks }
}

type ForkSnapshot = Pick<NoteContent, 'text' | 'noteType' | 'editorIdentifier'> & { uuid: string; title: string }
type ForkPair = { source: ForkSnapshot; fork: ForkSnapshot }

async function readForkSnapshot(application: WebApplication, note: SNNote): Promise<ForkSnapshot | undefined> {
  let text = note.text
  if (isLitePayload(note.payload)) {
    const full = await application.sync.getFullContentPayload(note.uuid)
    if (!full || isLitePayload(full) || full.content_type !== ContentType.TYPES.Note) {
      return undefined
    }
    const content = full.content as NoteContent
    if (typeof content?.text !== 'string') {
      return undefined
    }
    text = content.text
  }
  return { uuid: note.uuid, title: note.title, text, noteType: note.noteType, editorIdentifier: note.editorIdentifier }
}

export async function readForkPair(
  application: WebApplication,
  sourceUuid: string,
  forkUuid: string,
): Promise<ForkPair | undefined> {
  const user = application.sessions.getUser()
  const findPair = () => {
    const source = readableForkNote(application, sourceUuid)
    const fork = readableForkNote(application, forkUuid)
    return source && fork && noteForkSource(fork) === source.uuid ? { source, fork } : undefined
  }
  if (!findPair()) {
    return undefined
  }
  await flushAssistantNoteEditors(application, sourceUuid)
  await flushAssistantNoteEditors(application, forkUuid)
  const live = findPair()
  if (!live || application.sessions.getUser() !== user) {
    return undefined
  }
  const [source, fork] = await Promise.all([
    readForkSnapshot(application, live.source),
    readForkSnapshot(application, live.fork),
  ])
  const current = findPair()
  return source &&
    fork &&
    application.sessions.getUser() === user &&
    current?.source === live.source &&
    current.fork === live.fork
    ? { source, fork }
    : undefined
}

export function canMergeFork(application: WebApplication, source: SNNote, fork: SNNote): boolean {
  // Shared rooms own their editor state, including durable collaboration data.
  // Avoid injecting a replacement body into that room via the item mutator.
  return (
    !source.locked &&
    !source.shared_vault_uuid &&
    !application.sessions.isCurrentSessionReadOnly() &&
    !application.vaults.getItemVault(source)?.isSharedVaultListing() &&
    (!fork.localOnly || source.localOnly) &&
    (!fork.protected || source.protected) &&
    (!application.protections.requiresPasscode(fork) || application.protections.requiresPasscode(source))
  )
}

function snapshotsMatch(expected: ForkSnapshot, current: ForkSnapshot): boolean {
  return (
    expected.uuid === current.uuid &&
    expected.title === current.title &&
    expected.text === current.text &&
    expected.noteType === current.noteType &&
    expected.editorIdentifier === current.editorIdentifier
  )
}

export async function mergeForkSelection(
  application: WebApplication,
  expected: ForkPair,
  selected: ReadonlySet<number>,
) {
  const user = application.sessions.getUser()
  const current = await readForkPair(application, expected.source.uuid, expected.fork.uuid)
  if (
    !current ||
    application.sessions.getUser() !== user ||
    !snapshotsMatch(expected.source, current.source) ||
    !snapshotsMatch(expected.fork, current.fork)
  ) {
    return false
  }
  const source = readableForkNote(application, current.source.uuid)
  const fork = readableForkNote(application, current.fork.uuid)
  if (!source || !fork || !canMergeFork(application, source, fork)) {
    return false
  }
  const comparison = compareForkBodies(current.source, current.fork)
  if (!comparison || !selected.size || [...selected].some((id) => !comparison.changes[id])) {
    return false
  }
  const text = comparison.rebuild(selected)
  const preview = getDiffableTextFromContent({ ...source.content, text, title: '' }).slice(0, 1000)
  try {
    const updated = await application.mutator.changeItem<NoteMutator, SNNote>(
      source,
      (mutator) => {
        // The mutator may rehydrate the source before opening its edit callback.
        // Check the freshest body and permissions immediately before touching it.
        const liveSource = readableForkNote(application, source.uuid)
        const liveFork = readableForkNote(application, fork.uuid)
        if (
          !liveSource ||
          liveFork !== fork ||
          noteForkSource(liveFork) !== liveSource.uuid ||
          application.sessions.getUser() !== user ||
          isLitePayload(liveSource.payload) ||
          !snapshotsMatch(expected.source, liveSource) ||
          !canMergeFork(application, liveSource, liveFork)
        ) {
          throw new Error('Fork comparison changed before merge')
        }
        mutator.text = text
        mutator.preview_plain = preview
        mutator.preview_html = undefined
      },
      MutationType.UpdateUserTimestamps,
      PayloadEmitSource.NoteBodyReplaced,
    )
    void application.sync.sync(updated.localOnly ? { mode: SyncMode.LocalOnly } : undefined).catch(console.error)
    return true
  } catch {
    return false
  }
}

export function canForkNote(application: WebApplication, note: SNNote): boolean {
  if (
    note.trashed ||
    isLitePayload(note.payload) ||
    application.sessions.isCurrentSessionReadOnly() ||
    !application.isAuthorizedToRenderItem(note)
  ) {
    return false
  }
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
  if (!canForkNote(application, note)) {
    return undefined
  }
  const user = application.sessions.getUser()
  await flushAssistantNoteEditors(application, note.uuid)
  const source = application.items.findItem<SNNote>(note.uuid)
  if (application.sessions.getUser() !== user || !source || !canForkNote(application, source)) {
    return undefined
  }

  const copy = application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
    ...buildForkContent(source, makeTitle(source)),
    passcodeProtected: application.protections.requiresPasscode(source) || undefined,
  })
  const fork = await application.mutator.insertItem(copy)
  saveNoteLayout(fork.uuid, loadNoteLayout(source.uuid))
  if (!fork.localOnly) {
    void application.sync.sync().catch(console.error)
  }
  return fork
}
