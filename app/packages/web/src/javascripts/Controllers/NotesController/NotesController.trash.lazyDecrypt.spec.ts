/**
 * REGRESSION GUARD: trashing / deleting a COLD-LOADED (lite) note.
 *
 * `lazyDecryptEnabled` is on in the web app, so a note the user has never opened keeps only its
 * metadata in memory and its body is stripped. The model safety guard deliberately REFUSES to
 * dirty such a payload (syncing it would overwrite the real ciphertext with an empty body), which
 * surfaced in production as an uncaught `LitePayloadSafetyError` from
 * `setTrashSelectedNotes → deleteNotes → changeSelectedNotes → changeItems → getResult`, with the
 * note simply not deleting and nothing shown to the user.
 *
 * These tests drive the controller against a REAL `NoteMutator` (so the real guard runs) and
 * assert three things the previous code got wrong: the note is actually trashed, the notes acted
 * upon are the ones the user confirmed, and any note that could not be written is reported.
 */
import {
  ContentType,
  DecryptedPayload,
  DecryptedPayloadInterface,
  FillItemContent,
  MutationType,
  NoteContent,
  NoteMutator,
  PayloadTimestampDefaults,
  SNNote,
  createLitePayloadFromDecrypted,
} from '@standardrednotes/snjs'
import { addToast, dismissToast, ToastType } from '@standardrednotes/toast'
import { confirmDialog } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { NotesController } from './NotesController'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  addToast: jest.fn(),
  dismissToast: jest.fn(),
  updateToast: jest.fn(),
  ToastType: { Error: 'error', Success: 'success', Info: 'info', Progress: 'progress', Regular: 'regular' },
}))

jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))

jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  confirmDialog: jest.fn(),
}))

jest.mock('@/Achievements', () => ({
  achievements: { increment: jest.fn(), setAtLeast: jest.fn() },
  METRICS: new Proxy({}, { get: (_target, key) => String(key) }),
}))

jest.mock('@/Services/Achievements/restoreCounter', () => ({
  recordItemRestore: jest.fn(() => 1),
}))

const mockedAddToast = jest.mocked(addToast)
const mockedConfirmDialog = jest.mocked(confirmDialog)

const fullPayload = (uuid: string, title: string, text: string): DecryptedPayloadInterface<NoteContent> =>
  new DecryptedPayload<NoteContent>({
    uuid,
    content_type: ContentType.TYPES.Note,
    content: FillItemContent<NoteContent>({ title, text }),
    ...PayloadTimestampDefaults(),
  })

const createHarness = () => {
  /** In-memory item collection, standing in for ItemManager. */
  const items = new Map<string, SNNote>()
  /** On-disk full payloads, standing in for `sync.getFullContentPayload`. */
  const disk = new Map<string, DecryptedPayloadInterface<NoteContent>>()

  let selection: string[] = []

  const seedFullNote = (uuid: string, title = uuid, text = `body of ${uuid}`) => {
    const payload = fullPayload(uuid, title, text)
    disk.set(uuid, payload)
    items.set(uuid, new SNNote(payload))
    return items.get(uuid) as SNNote
  }

  /** A note as it exists after a cold load: metadata only, body stripped. */
  const seedLiteNote = (uuid: string, options: { onDisk?: boolean } = {}) => {
    const payload = fullPayload(uuid, uuid, `body of ${uuid}`)
    if (options.onDisk ?? true) {
      disk.set(uuid, payload)
    }
    items.set(uuid, new SNNote(createLitePayloadFromDecrypted(payload)))
    return items.get(uuid) as SNNote
  }

  const changeItems = jest.fn(
    async (notes: SNNote[], mutate: (mutator: NoteMutator) => void, mutationType: MutationType) => {
      /** Mirrors MutatorService: resolve LIVE items by uuid, build every payload, then emit. */
      const payloads = notes.map((note) => {
        const live = items.get(note.uuid)
        if (!live) {
          throw Error('Attempting to change non-existant item')
        }
        const mutator = new NoteMutator(live, mutationType)
        mutate(mutator)
        return mutator.getResult()
      })

      payloads.forEach((payload) => items.set(payload.uuid, new SNNote(payload)))

      return payloads.map((payload) => items.get(payload.uuid) as SNNote)
    },
  )

  const selectNextItem = jest.fn(() => {
    /**
     * The real `selectNextItem` fires an UNAWAITED async selection replacement. Reproducing that
     * here is the point of the race test: the controller must not re-read the selection after an
     * await and act on whatever landed in the meantime.
     */
    void Promise.resolve().then(() => {
      selection = ['next-note']
    })
  })

  const application = {
    itemControllerGroup: {
      itemControllers: [] as Array<{
        item: SNNote
        editorHasPendingChanges: () => boolean
        hasPendingLocalSave: boolean
        flushAndAwaitPendingSave: () => Promise<void>
      }>,
    },
    items: { findItem: (uuid: string) => items.get(uuid) },
    sync: {
      sync: jest.fn().mockResolvedValue(undefined),
      getFullContentPayload: jest.fn(async (uuid: string) => disk.get(uuid)),
    },
    mutator: {
      changeItems,
      changeItem: jest.fn(),
      emitItemFromPayload: jest.fn(async (payload: DecryptedPayloadInterface) => {
        items.set(payload.uuid, new SNNote(payload as DecryptedPayloadInterface<NoteContent>))
        return items.get(payload.uuid)
      }),
      deleteItem: jest.fn(async (note: SNNote) => {
        items.delete(note.uuid)
      }),
      emptyTrash: jest.fn(async () => undefined),
    },
    itemListController: {
      selectNextItem,
      deselectAll: jest.fn(),
      getFilteredSelectedItems: () => selection.map((uuid) => items.get(uuid)).filter((note) => !!note),
    },
    alerts: { alert: jest.fn().mockResolvedValue(undefined) },
  }

  const controller = Object.create(NotesController.prototype) as NotesController
  Object.assign(controller as object, { application })

  return {
    controller,
    application,
    changeItems,
    selectNextItem,
    items,
    disk,
    seedFullNote,
    seedLiteNote,
    select: (...uuids: string[]) => {
      selection = uuids
    },
  }
}

describe('NotesController trash/delete under lazy-decrypt', () => {
  it('flushes pending work before trashing the original note with its current body', async () => {
    const harness = createHarness()
    const original = harness.seedFullNote('note-1', 'note-1', 'Before the pending edit')
    harness.seedFullNote('next-note')
    harness.select('note-1')
    const flush = jest.fn(async () => {
      harness.items.set('note-1', new SNNote(fullPayload('note-1', 'note-1', 'Latest pending text')))
      harness.select('next-note')
    })
    harness.application.itemControllerGroup.itemControllers.push({
      item: original,
      editorHasPendingChanges: () => true,
      hasPendingLocalSave: false,
      flushAndAwaitPendingSave: flush,
    })
    expect(await harness.controller.deleteNotes(false)).toBe(true)
    expect(flush).toHaveBeenCalledTimes(1)
    expect(harness.items.get('note-1')!.text).toBe('Latest pending text')
    expect(harness.items.get('note-1')!.trashed).toBe(true)
    expect(harness.items.get('next-note')!.trashed).toBe(false)
  })
  it('retains the note and selection when genuine pending collaboration work cannot be saved', async () => {
    const harness = createHarness()
    const note = harness.seedFullNote('note-1')
    harness.select('note-1')
    harness.application.itemControllerGroup.itemControllers.push({
      item: note,
      editorHasPendingChanges: () => true,
      hasPendingLocalSave: false,
      flushAndAwaitPendingSave: async () => {
        throw Error('Socket saver unavailable')
      },
    })
    expect(await harness.controller.deleteNotes(false)).toBe(false)
    expect(harness.items.get('note-1')!.trashed).toBe(false)
    expect(harness.selectNextItem).not.toHaveBeenCalled()
    expect(harness.changeItems).not.toHaveBeenCalled()
    expect(mockedAddToast).toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Error }))
  })
  it('does not demand a collaboration acknowledgement when the unedited note has nothing pending', async () => {
    const harness = createHarness()
    const note = harness.seedFullNote('note-1')
    harness.select('note-1')
    const flush = jest.fn()
    harness.application.itemControllerGroup.itemControllers.push({
      item: note,
      editorHasPendingChanges: () => false,
      hasPendingLocalSave: false,
      flushAndAwaitPendingSave: flush,
    })
    expect(await harness.controller.deleteNotes(false)).toBe(true)
    expect(flush).not.toHaveBeenCalled()
  })

  it('abandons a confirmed trash operation if its controller is torn down during the durability barrier', async () => {
    const harness = createHarness()
    const note = harness.seedFullNote('note-1')
    harness.select('note-1')
    harness.application.itemControllerGroup.itemControllers.push({
      item: note,
      editorHasPendingChanges: () => true,
      hasPendingLocalSave: false,
      flushAndAwaitPendingSave: async () => {
        Object.assign(harness.controller, { application: undefined })
      },
    })
    expect(await harness.controller.deleteNotes(false)).toBe(false)
    expect(harness.changeItems).not.toHaveBeenCalled()
    expect(harness.selectNextItem).not.toHaveBeenCalled()
  })
  beforeAll(() => {
    initializeI18n()
    localizeAlertActions()
  })

  beforeEach(async () => {
    await changeLanguage('en-US')
    mockedConfirmDialog.mockResolvedValue(true)
    jest.mocked(addLocalizedToast).mockImplementation((options, copy) => addToast({ ...options, ...copy() }))
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('trashes a cold-loaded lite note end to end, keeping its real body', async () => {
    const harness = createHarness()
    harness.seedLiteNote('note-1')
    harness.select('note-1')

    const didDelete = await harness.controller.deleteNotes(false)

    expect(didDelete).toBe(true)
    const after = harness.items.get('note-1') as SNNote
    expect(after.trashed).toBe(true)
    /** The body must survive: writing the stripped payload is the data loss the guard prevents. */
    expect(after.text).toEqual('body of note-1')
    expect(mockedAddToast).not.toHaveBeenCalled()
  })

  it('acts on the notes the user confirmed, not on whatever the selection moved to', async () => {
    const harness = createHarness()
    harness.seedLiteNote('note-1')
    harness.seedFullNote('next-note')
    harness.select('note-1')

    await harness.controller.deleteNotes(false)

    expect(harness.selectNextItem).toHaveBeenCalled()
    expect((harness.items.get('note-1') as SNNote).trashed).toBe(true)
    /** The note the selection jumped to must be untouched — trashing it would be silent data loss. */
    expect((harness.items.get('next-note') as SNNote).trashed).toBeFalsy()
  })

  it('reports partial failure with a count when some bodies cannot be read back', async () => {
    const harness = createHarness()
    harness.seedLiteNote('note-1')
    harness.seedLiteNote('note-2', { onDisk: false })
    harness.seedLiteNote('note-3', { onDisk: false })
    harness.select('note-1', 'note-2', 'note-3')

    await harness.controller.deleteNotes(false)

    /** The one note that could be written still is — a failure elsewhere must not block it. */
    expect((harness.items.get('note-1') as SNNote).trashed).toBe(true)
    expect((harness.items.get('note-2') as SNNote).trashed).toBeFalsy()
    expect((harness.items.get('note-3') as SNNote).trashed).toBeFalsy()

    expect(mockedAddToast).toHaveBeenCalledTimes(1)
    const toast = mockedAddToast.mock.calls[0][0]
    expect(toast.type).toEqual(ToastType.Error)
    expect(toast.message).toEqual(
      'Notes moved to Trash: 1 of 3. Failed: 2. Could not load content from this device. Open the affected notes, then try again.',
    )

    /** Toasting does not replace diagnosis: the failure is still logged. */
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('failed for 2 of 3 notes'), ['note-2', 'note-3'])
  })

  it('reports a single note that could not be trashed', async () => {
    const harness = createHarness()
    harness.seedLiteNote('note-1', { onDisk: false })
    harness.select('note-1')

    const didDelete = await harness.controller.deleteNotes(false)

    expect(didDelete).toBe(false)
    expect((harness.items.get('note-1') as SNNote).trashed).toBeFalsy()
    expect(mockedAddToast.mock.calls[0][0].message).toEqual(
      'Notes moved to Trash: 0 of 1. Failed: 1. Could not load content from this device. Open the affected notes, then try again.',
    )
  })

  it('does not toast, or mutate, when the user cancels the confirmation', async () => {
    const harness = createHarness()
    mockedConfirmDialog.mockResolvedValue(false)
    harness.seedLiteNote('note-1', { onDisk: false })
    harness.select('note-1')

    expect(await harness.controller.deleteNotes(false)).toBe(false)
    expect(harness.changeItems).not.toHaveBeenCalled()
    expect(mockedAddToast).not.toHaveBeenCalled()
  })

  it('reports notes that could not be permanently deleted instead of counting them as deleted', async () => {
    const harness = createHarness()
    harness.seedFullNote('note-1')
    harness.seedFullNote('note-2')
    harness.select('note-1', 'note-2')

    harness.application.mutator.deleteItem.mockImplementation(async (note: SNNote) => {
      if (note.uuid === 'note-2') {
        throw new Error('blob deletion failed')
      }
      harness.items.delete(note.uuid)
    })

    const didDelete = await harness.controller.deleteNotes(true)

    expect(didDelete).toBe(true)
    expect(harness.items.has('note-1')).toBe(false)
    expect(harness.items.has('note-2')).toBe(true)
    expect(mockedAddToast.mock.calls[0][0].message).toEqual(
      'Notes permanently deleted: 1 of 2. Failed: 1. See the developer console for details, then try again.',
    )
  })

  it('escapes the authored title in a localized permanent-delete prompt and retains the confirmed target', async () => {
    await changeLanguage('pt-PT')
    const harness = createHarness()
    harness.seedFullNote('note-1', '<Important> & review')
    harness.seedFullNote('next-note')
    harness.select('note-1')
    mockedConfirmDialog.mockImplementationOnce(async () => {
      harness.select('next-note')
      return true
    })

    expect(await harness.controller.deleteNotes(true)).toBe(true)

    const prompt = mockedConfirmDialog.mock.lastCall?.[0]
    expect(prompt?.confirmButtonStyle).toBe('danger')
    expect(typeof prompt?.title === 'function' && prompt.title()).toBe('Eliminar definitivamente')
    expect(typeof prompt?.text === 'function' && prompt.text()).toBe(
      'Eliminar definitivamente «&lt;Important&gt; &amp; review»?',
    )
    expect(harness.items.has('note-1')).toBe(false)
    expect(harness.items.has('next-note')).toBe(true)
  })

  it('retranslates the open Empty Bin prompt and leaves the Bin untouched when cancelled', async () => {
    await changeLanguage('en-GB')
    const harness = createHarness()
    Object.assign(harness.controller, { trashedNotesCount_: 3 })
    const { confirmDialog: realConfirmDialog } =
      jest.requireActual<typeof import('@standardrednotes/ui-services')>('@standardrednotes/ui-services')
    mockedConfirmDialog.mockImplementationOnce(realConfirmDialog)

    const completion = harness.controller.emptyTrash()
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    try {
      expect(dialog.textContent).toContain('Permanently delete all notes and files in the Bin? Notes in the Bin: 3.')
      await changeLanguage('pt-PT')
      expect(document.querySelector('.sk-modal')).toBe(dialog)
      expect(dialog.textContent).toContain(
        'Eliminar definitivamente todas as notas e ficheiros no lixo? Notas no lixo: 3.',
      )
      expect(cancel.textContent?.trim()).toBe('Cancelar')
      expect(document.activeElement).toBe(cancel)
    } finally {
      cancel.click()
      await completion
    }

    expect(harness.application.mutator.emptyTrash).not.toHaveBeenCalled()
  })

  it('relocalizes a partial archive outcome without retrying the affected notes', async () => {
    const harness = createHarness()
    harness.seedFullNote('archive-ok')
    harness.seedLiteNote('archive-unavailable', { onDisk: false })
    harness.select('archive-ok', 'archive-unavailable')

    await harness.controller.setArchiveSelectedNotes(true)
    const copy = jest.mocked(addLocalizedToast).mock.lastCall?.[1]
    expect(copy?.().message).toContain('“Archive” completed for 1 of 2 selected notes. Failed: 1.')
    await changeLanguage('pt-PT')
    expect(copy?.().message).toContain('«Arquivar» concluído em 1 de 2 notas selecionadas. Falhas: 1.')
    expect(harness.changeItems).toHaveBeenCalledTimes(1)
    expect(harness.items.get('archive-ok')?.archived).toBe(true)
    expect(harness.items.get('archive-unavailable')?.archived).toBe(false)
  })

  it('relocalizes a duplicate notification and still opens the duplicate from its action', async () => {
    const harness = createHarness()
    const note = harness.seedFullNote('original')
    const duplicate = harness.seedFullNote('duplicate', 'My note copy')
    const duplicateItem = jest.fn().mockResolvedValue(duplicate)
    const selectUuids = jest.fn().mockResolvedValue(undefined)
    const controller = new NotesController(
      {
        ...harness.application,
        events: { addEventHandler: jest.fn() },
        preferences: { getValue: jest.fn() },
        items: { ...harness.application.items, trashedItems: [], addObserver: () => jest.fn() },
        mutator: { ...harness.application.mutator, duplicateItem },
        itemListController: { getFilteredSelectedItems: () => [note], selectUuids },
        keyboardService: { addCommandHandler: () => jest.fn() },
        itemControllerGroup: { addActiveControllerChangeObserver: () => jest.fn() },
      } as never,
      {} as never,
      {} as never,
    )

    try {
      await controller.duplicateSelectedNotes()
      const copy = jest.mocked(addLocalizedToast).mock.lastCall?.[1]
      expect(copy?.().message).toBe('Duplicated note “My note copy”')
      expect(copy?.().actions?.[0].label).toBe('Open')
      await changeLanguage('pt-PT')
      const notification = copy?.()
      expect(notification?.message).toBe('Nota «My note copy» duplicada')
      expect(notification?.actions?.[0].label).toBe('Abrir')
      notification?.actions?.[0].handler('duplicate-toast')
      expect(selectUuids).toHaveBeenCalledWith(['duplicate'], true)
      expect(dismissToast).toHaveBeenCalledWith('duplicate-toast')
      expect(duplicateItem).toHaveBeenCalledTimes(1)
    } finally {
      controller.deinit()
    }
  })
})
