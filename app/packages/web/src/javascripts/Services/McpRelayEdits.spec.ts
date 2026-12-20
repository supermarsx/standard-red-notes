import * as Y from 'yjs'
import { runSheetTool } from '@/Components/SuperEditor/Lexical/Nodes/SpreadsheetTools'
import { bindRoomTitle, TitleMapName } from '@/Components/SuperEditor/Collaboration/CollaborationTitle'
import { registerAssistantSuperNoteLiveBridge } from '@/Assistant/assistantSuperNoteLiveBridge'
import { randomUUID } from 'node:crypto'
import type { WebApplication } from '@/Application/WebApplication'
import { getMcpChanges } from '@/Assistant/assistantChangeLedger'
import {
  AppDataField,
  DefaultAppDomain,
  DecryptedPayload,
  FillItemContent,
  MutationType,
  NoteContent,
  NoteMutator,
  NoteType,
  PayloadTimestampDefaults,
  PayloadEmitSource,
  SNFolder,
  SNNote,
  SNTag,
} from '@standardrednotes/snjs'
import { applyRelayEdit } from './McpRelayEdits'
import type { RelayEdit, RelayGrant } from './McpRelayTypes'

function fixture(shared = false) {
  const account = randomUUID()
  const tokenUuid = randomUUID()
  const id = randomUUID()
  const uuid = randomUUID()
  const folderId = randomUUID()
  const tagId = randomUUID()
  const templateUuid = randomUUID()
  const vault = shared
    ? {
        uuid: randomUUID(),
        systemIdentifier: randomUUID(),
        isSharedVaultListing: () => true,
        sharing: { sharedVaultUuid: randomUUID() },
      }
    : undefined
  const scope = { key_system_identifier: vault?.systemIdentifier, shared_vault_uuid: vault?.sharing.sharedVaultUuid }
  const grant: RelayGrant = {
    tokenUuid,
    key: 'unused',
    vaultUuid: vault?.uuid,
    sharedVaultUuid: scope.shared_vault_uuid,
    folderUuids: [folderId],
    tagUuids: [tagId],
    tools: [
      'notes.update',
      'notes.pin',
      'notes.archive',
      'notes.rename',
      'notes.create',
      'templates.set',
      'templates.apply',
    ],
  }
  const base = { title: 'Original', text: '', pinned: false, archived: false }
  const edit: RelayEdit = {
    id,
    tokenUuid,
    issuedAt: Date.now(),
    tool: 'notes.update',
    changeTitle: 'Improve clarity',
    uuid,
    base,
    patch: { text: 'New body' },
  }
  const items = new Map<string, SNNote | SNFolder | SNTag>()
  const put = (item: SNNote | SNFolder | SNTag) => {
    items.set(item.uuid, item)
    return item
  }
  const makeNote = (noteId: string, content: Partial<NoteContent>, overrides: object = scope) =>
    new SNNote(
      new DecryptedPayload<NoteContent>({
        ...PayloadTimestampDefaults(),
        uuid: noteId,
        content_type: 'Note',
        ...overrides,
        content: FillItemContent<NoteContent>({ noteType: NoteType.Plain, ...content }),
      }),
    )
  const note = makeNote(uuid, base)
  put(note)
  const template = makeNote(templateUuid, {
    title: 'Guide',
    text: 'Outline',
    appData: { [DefaultAppDomain]: { ['isTemplate' as AppDataField]: true } },
  })
  put(template)
  const refs = [uuid, templateUuid].map((uuid) => ({ uuid, content_type: 'Note' }))
  const folder = new SNFolder(
    new DecryptedPayload({
      ...PayloadTimestampDefaults(),
      ...scope,
      uuid: folderId,
      content_type: 'Folder',
      content: FillItemContent({ title: 'Folder', expanded: true, iconString: 'folder' as const, references: refs }),
    }),
  )
  put(folder)
  const tag = new SNTag(
    new DecryptedPayload({
      ...PayloadTimestampDefaults(),
      ...scope,
      uuid: tagId,
      content_type: 'Tag',
      content: FillItemContent({ title: 'Topic', expanded: true, iconString: 'tag' as const, references: refs }),
    }),
  )
  put(tag)
  const clean = (item: SNNote | SNFolder) => {
    return item instanceof SNNote
      ? new SNNote(item.payload.copy({ dirty: false }))
      : new SNFolder(item.payload.copy({ dirty: false }))
  }
  const sync = jest.fn(async ({ downloadOnly }: { downloadOnly?: boolean }) => {
    if (downloadOnly) {
      return { downloadOnly: true, successful: true }
    }
    for (const item of items.values()) {
      if (item.dirty && !(item instanceof SNTag)) {
        put(clean(item))
      }
    }
    return undefined
  })
  const beforeMutation = jest.fn()
  const changeItem = jest.fn(async (item: SNNote, write: (mutator: NoteMutator) => void) => {
    const mutator = new NoteMutator(item, MutationType.UpdateUserTimestamps)
    beforeMutation()
    write(mutator)
    return put(new SNNote(mutator.getResult()))
  })
  const insertItems = jest.fn(async (batch: (SNNote | SNFolder)[]) => batch.map(put))
  const insertItem = jest.fn(async (item: SNNote) => put(item))
  const member = { user_uuid: account, shared_vault_uuid: scope.shared_vault_uuid, permission: 'write' }
  const app = {
    sessions: { getUser: () => ({ uuid: account }), isSignedIn: () => true, isCurrentSessionReadOnly: () => false },
    protections: { isLocked: jest.fn(async () => false) },
    sync: { sync, isDatabaseLoaded: () => true },
    items: {
      findItem: (id: string) => items.get(id),
      createTemplateItem: (_type: string, content: NoteContent, overrides: object) =>
        makeNote(randomUUID(), content, overrides),
    },
    vaults: { getVaults: () => (vault ? [vault] : []), getItemVault: () => vault },
    vaultLocks: { isVaultLocked: () => false },
    vaultUsers: {
      isCurrentUserSharedVaultOwner: () => false,
      getSharedVaultUsersFromServer: jest.fn(async () => [member]),
      isCurrentUserReadonlyVaultMember: () => false,
    },
    isAuthorizedToRenderItem: () => true,
    mutator: { changeItem, insertItems, insertItem },
  }
  const apply = (input: RelayEdit = edit, active?: () => void) =>
    applyRelayEdit(app as unknown as WebApplication, grant, input, active)
  const latest = (id: string = uuid) => items.get(id) as SNNote
  const create: RelayEdit = {
    id,
    tokenUuid,
    issuedAt: edit.issuedAt,
    tool: 'notes.create',
    changeTitle: 'New entry',
    patch: { title: 'Created', text: 'Body' },
  }
  const useTemplate: RelayEdit = { ...edit, tool: 'templates.apply', patch: { args: { templateUuid } } }
  return {
    app,
    grant,
    edit,
    create,
    apply,
    latest,
    items,
    note,
    folder,
    tag,
    member,
    template,
    useTemplate,
    put,
    makeNote,
    beforeMutation,
  }
}

describe('applyRelayEdit', () => {
  it('saves an expense Sankey beside income in a shared vault once, even after a retry', async () => {
    const { apply, grant, edit, note, latest, put, makeNote, app } = fixture(true)
    grant.tools.push('charts.create')
    const run = (name: string, text: string, args: Record<string, unknown>) =>
      runSheetTool(
        name,
        text,
        { uuid: note.uuid, changeTitle: 'Expenses', revision: 'rev', sheetId: 'flows', ...args },
        'rev',
      )
    const sheet = run('spreadsheet.create', JSON.stringify({ root: { children: [] } }), {
      columns: ['From', 'To', 'Amount'],
      values: [
        ['Salary', 'Account', '100'],
        ['Account', 'Rent', '60'],
      ],
    }).nextText!
    const axes = { label: 0, extra: 1, value: 2, chartType: 'sankey' }
    const income = run('charts.create', sheet, { ...axes, startRow: 1, endRow: 1 }).nextText!
    const both = run('charts.create', income, { ...axes, startRow: 2, endRow: 2 }).nextText!
    put(makeNote(note.uuid, { title: note.title, text: income, noteType: NoteType.Super }))
    const request = {
      ...edit,
      tool: 'charts.create',
      changeTitle: 'Expenses',
      base: { ...edit.base!, text: income },
      patch: { text: both },
    }
    const doc = new Y.Doc()
    const room = bindRoomTitle(
      app as unknown as WebApplication,
      note.uuid,
      () => 'lease',
      doc,
      () => true,
      () => true,
      jest.fn(),
    )
    const dispose = registerAssistantSuperNoteLiveBridge(note.uuid, {
      matchesBody: (text) => text === income,
      read: jest.fn(),
      preparePatch: jest.fn(),
    })
    try {
      await expect(apply(request)).resolves.toBe(note.uuid)
      await expect(apply(request)).rejects.toThrow()
      await expect(apply({ ...request, id: randomUUID() })).rejects.toThrow()
      expect(run('charts.inspect', latest().text, {}).result.charts).toMatchObject([
        { valid: true, tableLink: { startRow: 1 } },
        { valid: true, tableLink: { startRow: 2 } },
      ])
      expect(getMcpChanges(latest())).toMatchObject([{ id: edit.id, roomEdit: true }])
      expect(latest().dirty).toBeFalsy()
    } finally {
      dispose()
      room.dispose()
      doc.destroy()
    }
  })

  it('sends a room rename to the other Yjs peer and rejects an edit based on an older room title', async () => {
    const { app, apply, edit, note, latest } = fixture(true)
    const doc = new Y.Doc()
    const peer = new Y.Doc()
    doc.on('update', (update) => Y.applyUpdate(peer, update))
    const room = bindRoomTitle(
      app as unknown as WebApplication,
      note.uuid,
      () => 'lease',
      doc,
      () => true,
      () => true,
      jest.fn(),
    )
    const rename = { ...edit, tool: 'notes.rename', patch: { title: 'Revised' } }
    try {
      doc.getMap(TitleMapName).set('value', 'Unsaved human title')
      await expect(apply(rename)).rejects.toThrow()
      expect(latest().title).toBe(note.title)
      doc.getMap(TitleMapName).set('value', note.title)
      await apply(rename)
      expect(getMcpChanges(latest())[0].roomEdit).toBe(true)
      expect(peer.getMap(TitleMapName).get('value')).toBe('Revised')
    } finally {
      room.dispose()
      doc.destroy()
      peer.destroy()
    }
  })

  it('clears the previous room stamp when editing a closed note so the saver can import it', async () => {
    const { apply, note, put, makeNote, latest } = fixture(true)
    const stamp = 'collaborationRevision' as AppDataField
    put(
      makeNote(note.uuid, {
        title: note.title,
        text: note.text,
        appData: { [DefaultAppDomain]: { [stamp]: { at: 1 } } },
      }),
    )
    expect(latest().getAppDomainValue(stamp)).toEqual({ at: 1 })
    await apply()
    expect(latest().getAppDomainValue(stamp)).toBeUndefined()
    expect(getMcpChanges(latest())[0].roomEdit).toBeUndefined()
  })

  it('rejects a stale Super editor snapshot even when the item has not been saved yet', async () => {
    const { apply, note, put, makeNote, latest } = fixture(true)
    put(makeNote(note.uuid, { title: note.title, text: note.text, noteType: NoteType.Super }))
    const dispose = registerAssistantSuperNoteLiveBridge(note.uuid, {
      matchesBody: () => false,
      read: jest.fn(),
      preparePatch: jest.fn(),
    })
    try {
      await expect(apply()).rejects.toThrow()
      expect(latest().text).toBe(note.text)
      expect(getMcpChanges(latest())).toHaveLength(0)
    } finally {
      dispose()
    }
  })

  it.each([
    ['notes.update', { title: 'Revision', text: 'New' }],
    ['notes.rename', { title: 'Rename' }],
    ['notes.pin', { pinned: true }],
    ['notes.archive', { archived: true }],
  ] as const)('applies %s and records the relay id in the encrypted note', async (tool, patch) => {
    const { apply, edit, latest, app } = fixture()
    expect(await apply({ ...edit, tool, patch })).toBe(edit.uuid)
    expect(latest()).toMatchObject(patch)
    expect(app.mutator.changeItem).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Function),
      MutationType.UpdateUserTimestamps,
      PayloadEmitSource.AssistantChanged,
    )
    expect(getMcpChanges(latest())).toMatchObject([{ id: edit.id, changeTitle: edit.changeTitle, tool }])
    expect(app.sync.sync).toHaveBeenNthCalledWith(1, expect.objectContaining({ downloadOnly: true }))
    expect(app.sync.sync).toHaveBeenCalledTimes(2)
    expect(app.sync.sync).toHaveBeenLastCalledWith(expect.objectContaining({ awaitAll: false }))
  })

  it.each([false, true])('creates and links in the first folder in one batch (shared=%s)', async (shared) => {
    const { apply, create, grant, folder, items, latest, app } = fixture(shared)
    grant.tagUuids = []
    grant.folderUuids.push(randomUUID())
    const id = await apply(create)
    expect(app.mutator.insertItems).toHaveBeenCalledTimes(1)
    expect(latest(id)).toMatchObject({
      ...create.patch,
      shared_vault_uuid: grant.sharedVaultUuid,
      key_system_identifier: folder.key_system_identifier,
    })
    expect(getMcpChanges(latest(id))[0].id).toBe(create.id)
    expect(items.get(folder.uuid)?.references).toContainEqual({ uuid: id, content_type: 'Note' })
  })

  it('creates in a shared vault without a folder and rejects tag-restricted creation', async () => {
    const { apply, grant, create, app, latest } = fixture(true)
    grant.folderUuids = []
    await expect(apply(create)).rejects.toThrow()
    grant.tagUuids = []
    const id = await apply(create)
    expect(app.mutator.insertItem).toHaveBeenCalledTimes(1)
    expect(latest(id).shared_vault_uuid).toBe(grant.sharedVaultUuid)
  })

  it.each([
    ['notes.delete', { text: 'bad' }],
    ['notes.pin', { archived: true }],
    ['notes.pin', { pinned: 1 }],
    ['notes.rename', { title: 'Ok', text: 'bad' }],
    ['notes.update', { pinned: true }],
    ['notes.update', {}],
    ['notes.update', { text: 123 }],
    ['notes.update', { text: 'ok', trashed: true }],
    ['templates.list', { args: {} }],
    ['unknown.write', { args: {} }],
    ['templates.set', { args: [] }],
    ['templates.set', { args: { isTemplate: true }, text: 'injected' }],
    ['format.apply', { title: 'bad' }],
  ] as const)('rejects invalid %s input %j before syncing', async (tool, patch) => {
    const { apply, grant, edit, app } = fixture()
    grant.tools.push(tool)
    await expect(apply({ ...edit, tool, patch } as RelayEdit)).rejects.toThrow()
    expect(app.sync.sync).not.toHaveBeenCalled()
  })

  it('rejects missing grants, stale requests, malformed snapshots and unsigned fields', async () => {
    const { apply, grant, edit, app } = fixture()
    for (const bad of [
      { tokenUuid: randomUUID() },
      { issuedAt: Date.now() - 46000 },
      { issuedAt: Date.now() + 60000 },
      { changeTitle: '\n' },
      { base: undefined },
      { base: { ...edit.base, text: false } },
      { base: { ...edit.base, extra: true } },
      { extra: true },
      { uuid: 'invalid' },
    ]) {
      await expect(apply({ ...edit, ...bad } as RelayEdit)).rejects.toThrow()
    }
    grant.tools = []
    await expect(apply()).rejects.toThrow()
    expect(app.sync.sync).not.toHaveBeenCalled()
  })

  it.each([{ title: 'different' }, { text: 'other' }, { pinned: true }, { archived: true }])(
    'requires the complete base %j',
    async (delta) => {
      const { apply, edit, latest, note } = fixture()
      await expect(apply({ ...edit, base: { ...edit.base!, ...delta } })).rejects.toThrow()
      expect(latest()).toBe(note)
    },
  )

  it('rejects replacement or revocation while native mutation is awaiting its callback', async () => {
    const { apply, latest, beforeMutation, makeNote, note, put } = fixture()
    const replacement = makeNote(note.uuid, { title: 'Concurrent edit' })
    beforeMutation.mockImplementationOnce(() => put(replacement))
    await expect(apply()).rejects.toThrow()
    expect(latest()).toBe(replacement)
    put(note)
    let active = true
    beforeMutation.mockImplementationOnce(() => {
      active = false
    })
    await expect(
      apply(undefined, () => {
        if (!active) {
          throw Error('revoked')
        }
      }),
    ).rejects.toThrow('revoked')
    expect(latest()).toBe(note)
  })

  it('requires an online refresh and checks expiry and lock state again before writing', async () => {
    const { app, apply, grant } = fixture()
    app.sync.sync.mockResolvedValueOnce(undefined)
    await expect(apply()).rejects.toThrow()
    app.protections.isLocked.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await expect(apply()).rejects.toThrow()
    grant.expiresAt = new Date(0).toISOString()
    await expect(apply()).rejects.toThrow()
    expect(app.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('rejects protected notes and scope loss during a native change', async () => {
    const { apply, app, note, makeNote, put, beforeMutation, items, tag, latest } = fixture()
    put(makeNote(note.uuid, { ...note.content, passcodeProtected: true }))
    await expect(apply()).rejects.toThrow()
    expect(app.mutator.changeItem).not.toHaveBeenCalled()
    put(note)
    beforeMutation.mockImplementationOnce(() => items.delete(tag.uuid))
    await expect(apply()).rejects.toThrow()
    expect(latest()).toBe(note)
  })

  it('retains the newest 49 prior MCP entries and rejects replay', async () => {
    const { apply, edit, note, makeNote, put, latest } = fixture()
    const rows = Array.from({ length: 50 }, () => ({
      id: randomUUID(),
      tool: 'notes.rename',
      changeTitle: 'Earlier rename',
      createdAt: new Date().toISOString(),
    }))
    put(
      makeNote(note.uuid, {
        ...note.content,
        appData: { [DefaultAppDomain]: { ['mcpChanges:v1' as AppDataField]: rows } },
      }),
    )
    await apply()
    const history = getMcpChanges(latest())
    expect(history).toHaveLength(50)
    expect(history.slice(1)).toEqual(rows.slice(0, 49))
    await expect(apply({ ...edit, base: { ...edit.base!, text: 'New body' } })).rejects.toThrow()
    expect(getMcpChanges(latest())).toEqual(history)
  })

  it('refuses a session change during download before any native mutation', async () => {
    const { app, apply } = fixture()
    app.sync.sync.mockImplementationOnce(async () => {
      app.sessions.getUser = () => ({ uuid: randomUUID() })
      return { downloadOnly: true, successful: true }
    })
    await expect(apply()).rejects.toThrow()
    expect(app.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('checks revocation after resolving shared access and before publishing a creation', async () => {
    const { app, grant, apply, create, member } = fixture(true)
    grant.tagUuids = []
    let active = true
    app.vaultUsers.getSharedVaultUsersFromServer.mockImplementationOnce(async () => {
      active = false
      return [member]
    })
    await expect(
      apply(create, () => {
        if (!active) {
          throw new Error('revoked')
        }
      }),
    ).rejects.toThrow('revoked')
    expect(app.mutator.insertItems).not.toHaveBeenCalled()
  })

  it('compares the base after flushing a pending edit from the open note', async () => {
    const { app, apply, latest, note, makeNote, put } = fixture()
    const flush = jest.fn(async () => put(makeNote(note.uuid, { title: note.title, text: 'Unsaved local draft' })))
    Object.assign(app, {
      itemControllerGroup: { itemControllers: [{ item: note, flushAndAwaitPendingSaveStrict: flush }] },
    })
    await expect(apply()).rejects.toThrow()
    expect(flush).toHaveBeenCalledTimes(1)
    expect(latest().text).toBe('Unsaved local draft')
    expect(getMcpChanges(latest())).toHaveLength(0)
  })

  it('does not acknowledge an edit that remains dirty after the upload', async () => {
    const { app, apply, latest } = fixture()
    app.sync.sync.mockResolvedValueOnce({ downloadOnly: true, successful: true }).mockResolvedValueOnce(undefined)
    await expect(apply()).rejects.toThrow()
    expect(latest().dirty).toBe(true)
  })

  it('refuses a missing first folder without creating an orphan in the next folder', async () => {
    const { app, grant, create, apply } = fixture(true)
    grant.tagUuids = []
    grant.folderUuids.unshift(randomUUID())
    await expect(apply(create)).rejects.toThrow()
    expect(app.mutator.insertItems).not.toHaveBeenCalled()
    expect(app.mutator.insertItem).not.toHaveBeenCalled()
  })

  it('requires current shared membership, a writable session and an unlocked vault', async () => {
    const { apply, member, app } = fixture(true)
    member.permission = 'read'
    await expect(apply()).rejects.toThrow()
    member.permission = 'admin'
    app.vaultUsers.isCurrentUserReadonlyVaultMember = () => true
    await expect(apply()).rejects.toThrow()
    app.vaultUsers.isCurrentUserReadonlyVaultMember = () => false
    app.vaultLocks.isVaultLocked = () => true
    await expect(apply()).rejects.toThrow()
    app.vaultLocks.isVaultLocked = () => false
    app.sessions.isCurrentSessionReadOnly = () => true
    await expect(apply()).rejects.toThrow()
    expect(app.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('requires both direct note edges and the exact vault identifiers', async () => {
    const { apply, items, tag, folder, put, makeNote, note, app } = fixture(true)
    items.delete(tag.uuid)
    await expect(apply()).rejects.toThrow()
    put(tag)
    put(
      new SNFolder(
        folder.payload.copy({
          content: { ...folder.content, references: [{ uuid: note.uuid, content_type: 'Folder' }] },
        }),
      ),
    )
    await expect(apply()).rejects.toThrow()
    put(folder)
    put(
      makeNote(note.uuid, note.content, {
        key_system_identifier: note.key_system_identifier,
        shared_vault_uuid: randomUUID(),
      }),
    )
    await expect(apply()).rejects.toThrow()
    expect(app.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('applies registered productivity metadata and logs it without accepting arbitrary fields', async () => {
    const { apply, edit, latest } = fixture()
    const tool = 'templates.set'
    await expect(apply({ ...edit, tool, patch: { args: { isTemplate: true, locked: true } } })).rejects.toThrow()
    await apply({ ...edit, tool, patch: { args: { isTemplate: true } } })
    expect(latest().getAppDomainValue('isTemplate' as AppDataField)).toBe(true)
    expect(latest().text).toBe('')
    expect(getMcpChanges(latest())[0].tool).toBe(tool)
  })

  it('resolves template content only from a separate eligible note', async () => {
    const { apply, useTemplate, template, latest } = fixture(true)
    await apply(useTemplate)
    expect(latest().text).toBe(template.text)
    expect(getMcpChanges(latest())[0].tool).toBe('templates.apply')
  })

  it.each(['protected', 'locked', 'trashed', 'vault', 'folder', 'tag', 'missing'])(
    'blocks %s templates',
    async (reason) => {
      const { apply, useTemplate, template, latest, put, items, folder, tag } = fixture(true)
      if (reason === 'missing') {
        items.delete(template.uuid)
      } else if (reason === 'folder') {
        put(
          new SNFolder(
            folder.payload.copy({ content: { ...folder.content, references: folder.references.slice(0, 1) } }),
          ),
        )
      } else if (reason === 'tag') {
        put(new SNTag(tag.payload.copy({ content: { ...tag.content, references: tag.references.slice(0, 1) } })))
      } else if (reason === 'vault') {
        put(new SNNote(template.payload.copy({ key_system_identifier: randomUUID() })))
      } else {
        put(
          new SNNote(
            template.payload.copy({
              content: {
                ...template.content,
                [reason]: true,
                appData: { [DefaultAppDomain]: { ['isTemplate' as AppDataField]: true, locked: reason === 'locked' } },
              },
            }),
          ),
        )
      }
      await expect(apply(useTemplate)).rejects.toThrow()
      expect(latest().text).toBe('')
    },
  )
})
