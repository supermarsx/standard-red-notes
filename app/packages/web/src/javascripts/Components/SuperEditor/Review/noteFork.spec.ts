import {
  AppDataField,
  ContentType,
  DecryptedPayload,
  DefaultAppDomain,
  FillItemContent,
  MutationType,
  type NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardrednotes/snjs'
import { PayloadEmitSource } from '@standardrednotes/models'
import { NoteType } from '@standardrednotes/features'
import type { WebApplication } from '@/Application/WebApplication'
import { buildForkContent, canMergeFork, listForkRelations, mergeForkSelection, readForkPair } from './noteFork'

function draft(uuid: string, content: Partial<NoteContent> = {}): SNNote {
  return new SNNote(
    new DecryptedPayload(
      {
        uuid,
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({ title: uuid, text: '', noteType: NoteType.Plain, ...content }),
        ...PayloadTimestampDefaults(),
      },
      PayloadSource.Constructor,
    ),
  )
}

function applicationFixture(notes: SNNote[]) {
  const items = new Map(notes.map((note) => [note.uuid, note]))
  const inaccessible = new Set<string>()
  const user = {}
  const changeItem = jest.fn(async (_item: SNNote, update: (mutator: { text?: string }) => void) => {
    const mutator: { text?: string } = {}
    update(mutator)
    return mutator
  })
  const application = {
    items: { findItem: (uuid: string) => items.get(uuid), getItems: () => [...items.values()] },
    sessions: { getUser: () => user, isCurrentSessionReadOnly: () => false },
    itemControllerGroup: { itemControllers: [] },
    vaults: { getItemVault: () => undefined },
    protections: { requiresPasscode: (note: SNNote) => note.content.passcodeProtected === true },
    isAuthorizedToRenderItem: (note: SNNote) => !inaccessible.has(note.uuid),
    mutator: { changeItem },
    sync: { sync: async () => undefined },
  } as unknown as WebApplication
  return { application, items, inaccessible, changeItem }
}

test('forks the current editor body with lineage and access protections but independent review history', () => {
  const root = {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Current note' }] }],
    $: { 'srnReviewEntry:1': { before: ['Deleted text'] }, srnReviewPolicy: { locked: true }, other: 'kept' },
  }
  const content = FillItemContent<NoteContent>({
    title: 'Source',
    text: JSON.stringify({ root }),
    noteType: NoteType.Super,
    spellcheck: false,
    protected: true,
    passcodeProtected: true,
    appData: {
      [DefaultAppDomain]: { [AppDataField.LocalOnly]: true, ['privateHistory' as AppDataField]: 'not copied' },
    },
  })
  const note = new SNNote(
    new DecryptedPayload(
      { uuid: 'source', content_type: ContentType.TYPES.Note, content, ...PayloadTimestampDefaults() },
      PayloadSource.Constructor,
    ),
  )
  const fork = buildForkContent(note, 'Source (fork)')
  expect(fork).toMatchObject({
    title: 'Source (fork)',
    noteType: NoteType.Super,
    spellcheck: false,
    protected: true,
    passcodeProtected: true,
    references: [],
  })
  expect(fork.appData?.[DefaultAppDomain]).toEqual({ srnForkSource: note.uuid, [AppDataField.LocalOnly]: true })
  expect(JSON.parse(fork.text).root).toEqual({ ...root, $: { other: 'kept' } })
  expect(JSON.parse(note.text).root).toEqual(root)
})

test('discovers accessible forks and rejects applying a selection after source edits or access loss', async () => {
  const source = draft('source', { text: 'project draft' })
  const fork = draft('fork', { ...buildForkContent(source, 'Project fork'), text: 'project updated' })
  const hidden = draft('hidden', buildForkContent(source, 'Hidden fork'))
  const { application, items, inaccessible, changeItem } = applicationFixture([source, fork, hidden])
  inaccessible.add(hidden.uuid)
  expect(listForkRelations(application, source.uuid).forks.map(({ uuid }) => uuid)).toEqual([fork.uuid])
  expect(listForkRelations(application, fork.uuid).source?.uuid).toBe(source.uuid)

  const comparison = await readForkPair(application, source.uuid, fork.uuid)
  expect(comparison).toBeDefined()
  await expect(mergeForkSelection(application, comparison!, new Set([0]))).resolves.toBe(true)
  expect(changeItem).toHaveBeenCalledWith(
    source,
    expect.any(Function),
    MutationType.UpdateUserTimestamps,
    PayloadEmitSource.NoteBodyReplaced,
  )
  await expect(changeItem.mock.results[0].value).resolves.toMatchObject({ text: fork.text })

  items.set(source.uuid, draft(source.uuid, { text: 'newer edit' }))
  await expect(mergeForkSelection(application, comparison!, new Set([0]))).resolves.toBe(false)
  items.set(source.uuid, source)
  inaccessible.add(fork.uuid)
  await expect(mergeForkSelection(application, comparison!, new Set([0]))).resolves.toBe(false)
  expect(changeItem).toHaveBeenCalledTimes(1)
})

test('guards against merging local-only or protected data into a weaker source', () => {
  const source = draft('source')
  const passwordFork = draft('protected', { passcodeProtected: true })
  const localFork = draft('local', { appData: { [DefaultAppDomain]: { [AppDataField.LocalOnly]: true } } })
  const { application } = applicationFixture([source, passwordFork, localFork])
  expect(canMergeFork(application, source, passwordFork)).toBe(false)
  expect(canMergeFork(application, source, localFork)).toBe(false)
})
