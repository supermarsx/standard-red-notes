import { autorun } from 'mobx'
import {
  ContentType,
  DecryptedPayload,
  DeletedPayload,
  FillItemContent,
  ItemManager,
  MutatorService,
  NoteContent,
  NoteMutator,
  NoteType,
  PayloadEmitSource,
  PayloadManager,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { NotesController } from './NotesController'

jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  confirmDialog: jest.fn(),
}))
jest.mock('@/Achievements', () => ({ achievements: { increment: jest.fn() }, METRICS: {} }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

const setup = async () => {
  const events = { publish: jest.fn(), publishSync: jest.fn(), addEventHandler: jest.fn() }
  const payloads = new PayloadManager(
    { debug: jest.fn(), error: jest.fn() } as unknown as ConstructorParameters<typeof PayloadManager>[0],
    events as unknown as ConstructorParameters<typeof PayloadManager>[1],
  )
  const items = new ItemManager(payloads, events as unknown as ConstructorParameters<typeof ItemManager>[1])
  const mutator = new MutatorService(
    items,
    payloads,
    { alert: jest.fn() } as unknown as ConstructorParameters<typeof MutatorService>[2],
    events as unknown as ConstructorParameters<typeof MutatorService>[3],
  )
  let selected = ['personal-trash']
  const application = {
    events,
    items,
    mutator,
    preferences: { getValue: (_key: unknown, fallback: unknown) => fallback },
    commands: { add: jest.fn(() => jest.fn()) },
    keyboardService: { addCommandHandler: jest.fn(() => jest.fn()) },
    itemControllerGroup: { addActiveControllerChangeObserver: jest.fn(() => jest.fn()), itemControllers: [] },
    itemListController: {
      getFilteredSelectedItems: () => items.findItems<SNNote>(selected),
      selectNextItem: jest.fn(),
    },
    sync: { sync: jest.fn().mockResolvedValue(undefined) },
    isAuthorizedToRenderItem: () => true,
    alerts: { alert: jest.fn().mockResolvedValue(undefined) },
  }
  const seed = async (uuid: string, trashed: boolean, vault?: string) => {
    await payloads.emitPayload(
      new DecryptedPayload<NoteContent>({
        uuid,
        content_type: ContentType.TYPES.Note,
        key_system_identifier: vault,
        content: FillItemContent<NoteContent>({ title: uuid, text: 'content', trashed }),
        ...PayloadTimestampDefaults(),
      }),
      PayloadEmitSource.LocalDatabaseLoaded,
    )
  }
  await seed('personal-trash', true)
  await seed('vault-trash', true, 'vault-a')
  await seed('ordinary', false)
  const controller = new NotesController(
    application as unknown as ConstructorParameters<typeof NotesController>[0],
    {} as ConstructorParameters<typeof NotesController>[1],
    {} as ConstructorParameters<typeof NotesController>[2],
  )
  return {
    items,
    payloads,
    mutator,
    controller,
    seed,
    select: (uuid: string) => {
      selected = [uuid]
    },
  }
}

describe('observed Trash count', () => {
  beforeEach(() => {
    jest.mocked(confirmDialog).mockResolvedValue(true)
  })

  it('updates an already observed badge immediately after permanent deletion and Empty Trash across vaults', async () => {
    const { controller, items, payloads } = await setup()
    const counts: number[] = []
    const stop = autorun(() => counts.push(controller.trashedNotesCount))
    try {
      expect(counts).toEqual([2])
      await controller.deleteNotesPermanently()
      expect(items.findItem('personal-trash')).toBeUndefined()
      expect(counts).toEqual([2, 1])
      await controller.emptyTrash()
      expect(items.findItem('vault-trash')).toBeUndefined()
      expect(items.findItem('ordinary')).toBeDefined()
      expect(counts).toEqual([2, 1, 0])
    } finally {
      stop()
      controller.deinit()
      items.deinit()
      payloads.deinit()
    }
  })

  it('tracks cross-tab clean tombstones, trash/restoration and new inserts without pulsing for body-only saves', async () => {
    const { controller, items, payloads, mutator, seed } = await setup()
    const counts: number[] = []
    const stop = autorun(() => counts.push(controller.trashedNotesCount))
    try {
      await payloads.emitPayload(
        new DeletedPayload({
          uuid: 'personal-trash',
          content_type: ContentType.TYPES.Note,
          deleted: true,
          content: undefined,
          ...PayloadTimestampDefaults(),
        }),
        PayloadEmitSource.LocalRetrieved,
      )
      expect(counts).toEqual([2, 1])
      await mutator.changeItem<NoteMutator>(items.findSureItem('ordinary'), (m) => {
        m.trashed = true
      })
      expect(counts).toEqual([2, 1, 2])
      await mutator.changeItem<NoteMutator>(items.findSureItem('ordinary'), (m) => {
        m.text = 'new text'
      })
      expect(counts).toEqual([2, 1, 2])
      await mutator.changeItem<NoteMutator>(items.findSureItem('ordinary'), (m) => {
        m.trashed = false
      })
      await seed('new-trash', true, 'another-vault')
      expect(counts).toEqual([2, 1, 2, 1, 2])
    } finally {
      stop()
      controller.deinit()
      items.deinit()
      payloads.deinit()
    }
  })

  it('unsubscribes the count observer on teardown', async () => {
    const { controller, items, payloads, seed } = await setup()
    controller.deinit()
    await expect(seed('after-close', true)).resolves.toBeUndefined()
    items.deinit()
    payloads.deinit()
  })
})

it('retranslates PDF compatibility warnings and rechecks the note after confirmation', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  jest.mocked(confirmDialog).mockImplementationOnce(jest.requireActual('@standardrednotes/ui-services').confirmDialog)
  const { controller, items, payloads, mutator } = await setup()
  let completion: Promise<void> | undefined
  const dialog = () => document.querySelector('.sk-modal')
  try {
    await payloads.emitPayload(
      new DecryptedPayload<NoteContent>({
        uuid: 'pdf-note',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({
          title: 'Math example',
          text: JSON.stringify({ root: { children: [{ type: 'math' }] } }),
          noteType: NoteType.Super,
        }),
        ...PayloadTimestampDefaults(),
      }),
      PayloadEmitSource.LocalDatabaseLoaded,
    )
    completion = controller.quickExportPdf(items.findSureItem<SNNote>('pdf-note'))
    await Promise.resolve()
    const warning = dialog()
    expect(warning?.textContent).toContain('Equations use source text in this format.')
    await changeLanguage('pt-PT')
    expect(dialog()).toBe(warning)
    expect(warning?.textContent).toContain('As equações utilizam o texto de origem neste formato.')
    await mutator.changeItem<NoteMutator>(items.findSureItem('pdf-note'), (m) => {
      m.text = 'New version'
    })
    warning?.querySelector<HTMLButtonElement>('#button-1')?.click()
    await Promise.resolve()
    expect(dialog()?.textContent).toContain('A nota mudou. Volte a exportar para verificar a versão mais recente.')
  } finally {
    dialog()?.querySelector<HTMLButtonElement>('#button-0')?.click()
    await completion
    controller.deinit()
    items.deinit()
    payloads.deinit()
    await changeLanguage('en-US')
  }
})
