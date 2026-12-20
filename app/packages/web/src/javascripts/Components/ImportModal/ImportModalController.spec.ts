/** @jest-environment jsdom */
import {
  CreateDecryptedMutatorForItem,
  DecryptedPayload,
  FillItemContent,
  MutationType,
  NoteContent,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardrednotes/models'
import { ContentType } from '@standardrednotes/snjs'
import type { ItemMutator, TransactionalMutation } from '@standardrednotes/models'
import { ImportModalController } from './ImportModalController'
import { DocumentImportError } from '../SuperEditor/Lexical/Utils/DocImport/DocumentImportError'

jest.mock('@/Assistant/assistantNoteChanges', () => ({
  flushAssistantNoteEditors: jest.fn(async () => {}),
}))

function note(uuid: string, title: string, text = 'imported'): SNNote {
  return new SNNote(
    new DecryptedPayload({
      uuid,
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({ title, text, references: [] }),
      ...PayloadTimestampDefaults(),
    }),
  )
}

function setup() {
  const original = note('existing', 'Example')
  const incoming = note('new', 'Example')
  const tracked = new Map<string, SNNote>([[original.uuid, original]])
  let owner = 'account'
  const previewFromFile = jest.fn(async () => ({
    successful: [incoming],
    links: [],
    errored: [{ name: 'Unreadable', error: new Error('Malformed entry') }],
  }))
  const importFromFile = jest.fn(async (_file: File, _format: string, remember: (item: SNNote) => void) => {
    tracked.set(incoming.uuid, incoming)
    remember(incoming)
    return { successful: [incoming], errored: [] }
  })
  const references = jest.fn<string[], [string]>(() => [])
  const findItem = (uuid: string) => tracked.get(uuid)
  const runTransactionalMutations = jest.fn(async (transactions: TransactionalMutation[]) => {
    const updated = transactions.map((transaction) => {
      const current = tracked.get(transaction.itemUuid)!
      const mutator = CreateDecryptedMutatorForItem(current, MutationType.UpdateUserTimestamps)
      // The bundled app may have separate class instances for the model
      // package. Exercise the mutator contract across that identity boundary.
      const bridged = new Proxy(Object.create(null) as ItemMutator, {
        has: (_, key) => Reflect.has(mutator, key),
        get: (_, key) => {
          const value = Reflect.get(mutator, key)
          return typeof value === 'function' ? value.bind(mutator) : value
        },
        set: (_, key, value) => Reflect.set(mutator, key, value),
      })
      transaction.mutate(bridged)
      return new SNNote(mutator.getResult() as DecryptedPayload<NoteContent>)
    })
    for (const item of updated) tracked.set(item.uuid, item)
    return updated
  })
  const deleteItems = jest.fn(async () => {})
  const controller = new ImportModalController(
    { previewFromFile, importFromFile } as never,
    {} as never,
    {
      getItems: () => [...tracked.values()],
      findItem,
      findSureItem: findItem,
      getCollection: () => ({ uuidsThatReferenceUuid: references }),
    } as never,
    { runTransactionalMutations, deleteItems } as never,
    {} as never,
    { addEventObserver: () => () => {} } as never,
    {} as never,
    {
      addEventObserver: () => () => {},
      sessions: { getUser: () => ({ uuid: owner }), isCurrentSessionReadOnly: () => false },
      isAuthorizedToRenderItem: () => true,
      vaults: { getItemVault: () => undefined },
      sync: { sync: async () => {} },
    } as never,
  )
  controller.setFiles([new File(['example'], 'Example.md')], 'plaintext')
  return {
    controller,
    tracked,
    previewFromFile,
    importFromFile,
    runTransactionalMutations,
    deleteItems,
    references,
    changeOwner: () => {
      owner = 'other'
    },
  }
}

it('preserves the typed document failure from preview to the import result without writing the file', async () => {
  const { controller, previewFromFile, importFromFile } = setup()
  const error = new DocumentImportError('importUiOdtMissingBody', 'The .odt file has no content.xml')
  previewFromFile.mockRejectedValueOnce(error)
  await controller.preparePreview()
  expect(controller.preview?.[0].error).toBe(error)
  await controller.parseAndImport()
  expect(importFromFile).not.toHaveBeenCalled()
  expect(controller.files[0]).toMatchObject({ status: 'error', error })
})

it('previews duplicate names and skipped entries before applying, and only trashes its new item on undo', async () => {
  const { controller, tracked, importFromFile, deleteItems } = setup()
  await controller.preparePreview()
  expect(importFromFile).not.toHaveBeenCalled()
  expect(controller.preview?.[0].entries[0]).toMatchObject({ title: 'Example', sameName: true })
  expect(controller.preview?.[0].skipped[0].name).toBe('Unreadable')
  await controller.parseAndImport()
  expect(controller.receipt?.items.map(({ uuid }) => uuid)).toEqual(['new'])

  controller.close()
  await controller.undoLastImport()
  expect(controller.undoStatus).toBe('undone')
  expect(tracked.get('new')?.trashed).toBe(true)
  expect(tracked.get('existing')?.trashed).toBe(false)
  expect(deleteItems).not.toHaveBeenCalled()
})

it.each(['edit', 'external link'])('blocks undo once the batch has a new %s', async (kind) => {
  const { controller, tracked, references, runTransactionalMutations } = setup()
  await controller.preparePreview()
  await controller.parseAndImport()
  if (kind === 'edit') tracked.set('new', note('new', 'Example', 'later edit'))
  else references.mockImplementation((id) => (id === 'new' ? ['existing'] : []))
  await controller.undoLastImport()
  expect(controller.undoStatus).toBe('unchanged')
  expect(runTransactionalMutations).not.toHaveBeenCalled()
})

it('cannot use a prepared import belonging to another account', async () => {
  const { controller, importFromFile, changeOwner } = setup()
  await controller.preparePreview()
  changeOwner()
  await controller.parseAndImport()
  expect(importFromFile).not.toHaveBeenCalled()
})
