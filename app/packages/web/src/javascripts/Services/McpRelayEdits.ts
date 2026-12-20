import type { WebApplication } from '@/Application/WebApplication'
import { beginMcpPresence } from '@/Assistant/assistantPresence'
import { getAssistantSuperNoteLiveBridge } from '@/Assistant/assistantSuperNoteLiveBridge'
import { removeCollaborationRevisionStamp } from '@/Components/SuperEditor/Collaboration/CollaborationRevisionStamp'
import { roomTitle } from '@/Components/SuperEditor/Collaboration/CollaborationTitle'
import { getMcpChanges } from '@/Assistant/assistantChangeLedger'
import { flushAssistantNoteEditors } from '@/Assistant/assistantNoteChanges'
import { sheetTools } from '@/Components/SuperEditor/Lexical/Nodes/SpreadsheetTools'
import {
  AppDataField,
  ContentType,
  FolderMutator,
  isLitePayload,
  MutationType,
  NoteContent,
  NoteMutator,
  NoteType,
  PayloadVaultOverrides,
  PayloadEmitSource,
  SNFolder,
  SNNote,
  SNTag,
  SyncQueueStrategy,
} from '@standardrednotes/snjs'
import { productivityTools, runProductivityTool, productivityNote } from './McpProductivity'
import type { RelayEdit, RelayGrant } from './McpRelayTypes'

const historyKey = 'mcpChanges:v1' as AppDataField
const snapshotKeys = ['title', 'text', 'pinned', 'archived']
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
const only = (value: object, keys: string[]) =>
  Reflect.ownKeys(value).every((key) => {
    const field = Object.getOwnPropertyDescriptor(value, key)
    return typeof key === 'string' && keys.includes(key) && field?.enumerable && 'value' in field
  })
// The relay envelope is bounded to about 1.5 MiB before base64 encoding.
const text = (value: unknown): value is string => typeof value === 'string' && value.length <= 1_572_864
const title = (value: unknown): value is string => typeof value === 'string' && value.length <= 4096

function requireEdit(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('MCP edit unavailable, unauthorized or stale')
  }
}

function validate(grant: RelayGrant, edit: RelayEdit) {
  requireEdit(
    record(grant) && record(edit) && uuid(edit.id) && uuid(edit.tokenUuid) && edit.tokenUuid === grant.tokenUuid,
  )
  requireEdit(
    Number.isSafeInteger(edit.issuedAt) &&
      typeof edit.changeTitle === 'string' &&
      edit.changeTitle.trim() &&
      edit.changeTitle.length <= 120 &&
      !/\p{Cc}/u.test(edit.changeTitle),
  )
  requireEdit(
    Array.isArray(grant.tools) &&
      grant.tools.includes(edit.tool) &&
      typeof edit.tool === 'string' &&
      edit.tool !== 'notes.delete',
  )
  requireEdit(
    Array.isArray(grant.folderUuids) &&
      Array.from(grant.folderUuids).every(uuid) &&
      Array.isArray(grant.tagUuids) &&
      Array.from(grant.tagUuids).every(uuid),
  )
  requireEdit(grant.vaultUuid === undefined || uuid(grant.vaultUuid))
  requireEdit(grant.sharedVaultUuid === undefined || (uuid(grant.sharedVaultUuid) && grant.vaultUuid))
  const { patch, base, tool } = edit
  const create = tool === 'notes.create'
  const envelope = ['id', 'tokenUuid', 'issuedAt', 'tool', 'changeTitle', 'patch']
  requireEdit(only(edit, create ? envelope : [...envelope, 'uuid', 'base']))
  if (!create) {
    requireEdit(
      uuid(edit.uuid) &&
        record(base) &&
        only(base, snapshotKeys) &&
        title(base.title) &&
        text(base.text) &&
        typeof base.pinned === 'boolean' &&
        typeof base.archived === 'boolean',
    )
  }
  requireEdit(record(patch) && Object.keys(patch).length > 0)
  switch (tool) {
    case 'notes.create':
      requireEdit(
        !grant.tagUuids.length &&
          only(patch, ['title', 'text']) &&
          title(patch.title) &&
          patch.title.trim() &&
          text(patch.text),
      )
      break
    case 'notes.update':
      requireEdit(
        only(patch, ['title', 'text']) &&
          (!('title' in patch) || title(patch.title)) &&
          (!('text' in patch) || text(patch.text)),
      )
      break
    case 'notes.rename':
      requireEdit(only(patch, ['title']) && title(patch.title) && patch.title.trim())
      break
    case 'notes.pin':
      requireEdit(only(patch, ['pinned']) && typeof patch.pinned === 'boolean')
      break
    case 'notes.archive':
      requireEdit(only(patch, ['archived']) && typeof patch.archived === 'boolean')
      break
    default:
      if (productivityTools.some((spec) => spec.name === tool && spec.mutating)) {
        requireEdit(only(patch, ['args']) && record(patch.args))
      } else {
        requireEdit(
          sheetTools.some((spec) => spec.name === tool && spec.mutating) &&
            only(patch, ['text']) &&
            text(patch.text) &&
            patch.text.length > 0,
        )
      }
  }
}

function logChange(note: SNNote, mutator: NoteMutator, edit: RelayEdit, roomEdit = false) {
  const now = Date.now()
  const previous = getMcpChanges(note, now)
  requireEdit(!previous.some((row) => row.id === edit.id))
  mutator.setAppDataItem(historyKey, [
    {
      id: edit.id,
      tool: edit.tool,
      changeTitle: edit.changeTitle.trim(),
      createdAt: new Date(now).toISOString(),
      ...(roomEdit && { roomEdit: true }),
    },
    ...previous.slice(0, 49),
  ])
}

function applyPatch(note: SNNote, mutator: NoteMutator, edit: RelayEdit, target: (id: string) => SNNote) {
  const { patch } = edit
  let body = patch.text
  if (patch.args) {
    let template
    if (edit.tool === 'templates.apply' && typeof patch.args.templateUuid === 'string') {
      requireEdit(uuid(patch.args.templateUuid) && patch.args.templateUuid !== note.uuid)
      const scoped = target(patch.args.templateUuid)
      requireEdit(!isLitePayload(scoped.payload))
      template = productivityNote(scoped)
    }
    const result = runProductivityTool(edit.tool, productivityNote(note), patch.args, template)
    requireEdit(record(result) && only(result, ['text', 'data', 'rows']))
    body = result.text
    if (result.data !== undefined) {
      requireEdit(record(result.data))
      for (const [key, value] of Object.entries(result.data)) {
        requireEdit(['bookmarks', 'reminders', 'reference', 'isTemplate'].includes(key))
        mutator.setAppDataItem(key as AppDataField, value)
      }
    }
    requireEdit(body !== undefined || Object.keys(result.data ?? {}).length)
  }
  if (body !== undefined) {
    requireEdit(text(body))
    mutator.text = body
    mutator.preview_plain = ''
    mutator.preview_html = undefined
  }
  if (patch.title !== undefined) {
    mutator.title = patch.title
  }
  if (patch.pinned !== undefined) {
    mutator.pinned = patch.pinned
  }
  if (patch.archived !== undefined) {
    mutator.archived = patch.archived
  }
  if (body !== undefined && body !== note.text) {
    // A previous Yjs vector cannot describe a replacement body. A live room
    // will stamp its own checkpoint after receiving the editor update.
    removeCollaborationRevisionStamp(mutator)
    return true
  }
  return false
}

export async function applyRelayEdit(
  application: WebApplication,
  inputGrant: RelayGrant,
  inputEdit: RelayEdit,
  assertActive: () => void = () => undefined,
): Promise<string> {
  validate(inputGrant, inputEdit)
  // Keep the validated scope and patch stable across sync and editor flushes.
  const grant = { ...inputGrant, folderUuids: [...inputGrant.folderUuids], tagUuids: [...inputGrant.tagUuids] }
  const edit = { ...inputEdit, base: inputEdit.base && { ...inputEdit.base }, patch: { ...inputEdit.patch } }
  const account = application.sessions.getUser()?.uuid
  const guard = () => {
    assertActive()
    const now = Date.now()
    requireEdit(
      account &&
        application.sessions.getUser()?.uuid === account &&
        application.sessions.isSignedIn() &&
        application.sessions.isCurrentSessionReadOnly() === false &&
        application.sync.isDatabaseLoaded() &&
        edit.issuedAt <= now + 5000 &&
        edit.issuedAt + 45000 > now &&
        (grant.expiresAt === undefined || (typeof grant.expiresAt === 'string' && Date.parse(grant.expiresAt) > now)),
    )
  }
  guard()
  requireEdit(!(await application.protections.isLocked()))
  guard()
  const synced = await application.sync.sync({
    downloadOnly: true,
    queueStrategy: SyncQueueStrategy.ForceSpawnNew,
    awaitAll: false,
    isUserInitiated: true,
  })
  guard()
  requireEdit(record(synced) && synced.downloadOnly === true && synced.successful === true)
  const resolveVault = () => {
    if (!grant.vaultUuid) {
      return undefined
    }
    const vault = application.vaults.getVaults().find((item) => item.uuid === grant.vaultUuid)
    requireEdit(
      vault &&
        vault.systemIdentifier &&
        !application.vaultLocks.isVaultLocked(vault) &&
        vault.isSharedVaultListing() === !!grant.sharedVaultUuid &&
        vault.sharing?.sharedVaultUuid === grant.sharedVaultUuid,
    )
    return vault
  }
  const vault = resolveVault()
  if (vault?.isSharedVaultListing() && !application.vaultUsers.isCurrentUserSharedVaultOwner(vault)) {
    const members = await application.vaultUsers.getSharedVaultUsersFromServer(vault)
    guard()
    const self = members?.find((row) => row.user_uuid === account && row.shared_vault_uuid === grant.sharedVaultUuid)
    requireEdit(self && (self.permission === 'write' || self.permission === 'admin'))
  }
  const writable = () => {
    guard()
    const current = resolveVault()
    requireEdit(current?.systemIdentifier === vault?.systemIdentifier)
    if (current?.isSharedVaultListing()) {
      requireEdit(!application.vaultUsers.isCurrentUserReadonlyVaultMember(current))
    }
  }
  const inScope = (item: SNNote | SNFolder | SNTag) =>
    item.payload.deleted === false &&
    !item.trashed &&
    !item.protected &&
    !item.content.passcodeProtected &&
    !item.locked &&
    !item.localOnly &&
    (item.key_system_identifier ?? undefined) === vault?.systemIdentifier &&
    (item.shared_vault_uuid ?? undefined) === grant.sharedVaultUuid &&
    application.vaults.getItemVault(item)?.uuid === grant.vaultUuid &&
    application.isAuthorizedToRenderItem(item)

  const member = (id: string, type: string, noteId: string) => {
    const item = application.items.findItem<SNFolder | SNTag>(id)
    return (
      item?.uuid === id &&
      item.content_type === type &&
      inScope(item) &&
      !isLitePayload(item.payload) &&
      item.references.some((ref) => ref.uuid === noteId && ref.content_type === ContentType.TYPES.Note)
    )
  }
  const target = (id: string) => {
    writable()
    const note = application.items.findItem<SNNote>(id)
    requireEdit(note?.uuid === id && note.content_type === ContentType.TYPES.Note && inScope(note))
    requireEdit(!grant.folderUuids.length || grant.folderUuids.some((folder) => member(folder, 'Folder', id)))
    requireEdit(!grant.tagUuids.length || grant.tagUuids.some((tag) => member(tag, ContentType.TYPES.Tag, id)))
    return note
  }

  let finishPresence: (() => void) | undefined
  try {
    if (edit.uuid) {
      target(edit.uuid)
      await flushAssistantNoteEditors(application, edit.uuid)
      guard()
    }
    requireEdit(!(await application.protections.isLocked()))
    writable()
    let affected: string
    if (edit.uuid && edit.base) {
      const { uuid: id, base } = edit
      const note = target(id)
      const binding = roomTitle(application, id)
      const lease = binding?.leaseId
      const title = edit.patch.title
      const rename = title !== undefined && title !== base.title
      const checkRoom = () => {
        requireEdit(roomTitle(application, id) === binding)
        if (binding) {
          requireEdit(lease && lease === binding.leaseId && binding.ready() && binding.editable())
          if (rename) {
            requireEdit((binding.read() ?? base.title) === base.title)
          }
        }
      }
      await application.mutator.changeItem<NoteMutator, SNNote>(
        note,
        (mutator) => {
          // Native mutation can await lazy decryption. Re-read all relationships
          // and the full body at the actual write boundary.
          const current = target(id)
          requireEdit(
            current === mutator.immutableItem &&
              !isLitePayload(current.payload) &&
              current.title === base.title &&
              current.text === base.text &&
              current.pinned === base.pinned &&
              current.archived === base.archived,
          )
          const changesBody = applyPatch(current, mutator, edit, target)
          if (changesBody || rename) {
            checkRoom()
          }
          if (changesBody && current.noteType === NoteType.Super) {
            const live = getAssistantSuperNoteLiveBridge(id)
            if (binding || live) {
              requireEdit(live?.matchesBody?.(base.text))
            }
          }
          logChange(current, mutator, edit, !!binding && (changesBody || rename))
          finishPresence = beginMcpPresence(application, id, edit.id)
        },
        MutationType.UpdateUserTimestamps,
        PayloadEmitSource.AssistantChanged,
      )
      guard()
      if (binding && rename && binding.read() !== title) {
        // The room title has its own Y.Map. Never overwrite a simultaneous rename.
        checkRoom()
        requireEdit(binding.write(title))
      }
      affected = id
    } else {
      const folderId = grant.folderUuids[0]
      const folder = folderId ? application.items.findItem<SNFolder>(folderId) : undefined
      if (folderId) {
        requireEdit(
          folder?.uuid === folderId &&
            folder.content_type === 'Folder' &&
            inScope(folder) &&
            !isLitePayload(folder.payload),
        )
      }
      const template = application.items.createTemplateItem<NoteContent, SNNote>(
        ContentType.TYPES.Note,
        { title: edit.patch.title!, text: edit.patch.text!, noteType: NoteType.Plain, references: [] },
        PayloadVaultOverrides(vault),
      )
      const mutation = new NoteMutator(template, MutationType.UpdateUserTimestamps)
      logChange(template, mutation, edit)
      const created = new SNNote(mutation.getResult())
      requireEdit(inScope(created) && !application.items.findItem(created.uuid))
      if (folder) {
        // The native service exposes batch insertion beyond MutatorClientInterface.
        // Never publish an unlinked note as a fallback for a folder-only grant.
        const batch = application.mutator
        requireEdit('insertItems' in batch && typeof batch.insertItems === 'function')
        const link = new FolderMutator(folder, MutationType.UpdateUserTimestamps)
        link.addNote(created)
        const linked = new SNFolder(link.getResult())
        writable()
        await batch.insertItems([created, linked])
      } else {
        writable()
        await application.mutator.insertItem(created)
      }
      guard()
      affected = created.uuid
    }
    await application.sync.sync({
      queueStrategy: SyncQueueStrategy.ForceSpawnNew,
      // Wait for this upload, not unrelated queued work from other notes.
      // The exact receipt and dirty checks below still gate acknowledgement.
      awaitAll: false,
      isUserInitiated: true,
    })
    guard()
    const saved = target(affected)
    if (!edit.uuid && grant.folderUuids.length) {
      requireEdit(!application.items.findItem<SNFolder>(grant.folderUuids[0])?.dirty)
    }
    requireEdit(!saved.dirty && getMcpChanges(saved).some((row) => row.id === edit.id))
    return affected
  } finally {
    finishPresence?.()
  }
}
