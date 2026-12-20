import {
  ContentType,
  ItemManagerInterface,
  MutatorClientInterface,
  Result,
  SessionsClientInterface,
  SNNote,
  SyncServiceInterface,
} from '@standardrednotes/snjs'
import { IsNativeMobileWeb, type WebAlertService } from '@standardrednotes/ui-services'
import { NoteType } from '@standardrednotes/features'
import { NoteSyncController } from './NoteSyncController'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

describe('NoteSyncController save cancellation', () => {
  let item: SNNote
  let items: jest.Mocked<ItemManagerInterface>
  let mutator: jest.Mocked<MutatorClientInterface>
  let sessions: jest.Mocked<SessionsClientInterface>
  let sync: jest.Mocked<SyncServiceInterface>
  let alerts: jest.Mocked<Pick<WebAlertService, 'alert' | 'confirm'>>
  let isNativeMobileWeb: jest.Mocked<IsNativeMobileWeb>
  let controller: NoteSyncController

  beforeEach(() => {
    jest.useFakeTimers()
    item = {
      uuid: 'vault-note',
      text: 'retained vault plaintext',
      key_system_identifier: 'vault-key-system',
    } as SNNote
    items = {
      findItem: jest.fn().mockReturnValue(item),
      getItems: jest.fn().mockReturnValue([]),
    } as unknown as jest.Mocked<ItemManagerInterface>
    mutator = {
      changeItem: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MutatorClientInterface>
    sessions = {
      isSignedOut: jest.fn().mockReturnValue(false),
      isSignedIn: jest.fn().mockReturnValue(true),
    } as unknown as jest.Mocked<SessionsClientInterface>
    sync = {
      sync: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SyncServiceInterface>
    alerts = {
      alert: jest.fn().mockResolvedValue(undefined),
      confirm: jest.fn().mockResolvedValue(false),
    }
    isNativeMobileWeb = {
      execute: jest.fn().mockReturnValue(Result.ok(false)),
    } as unknown as jest.Mocked<IsNativeMobileWeb>

    controller = new NoteSyncController(item, items, mutator, sessions, sync, alerts, isNativeMobileWeb)
  })

  afterEach(() => {
    controller.deinit()
    jest.useRealTimers()
  })

  it('does not dirty or sync a clean note when the editor resubmits its saved body', async () => {
    const propagated = jest.fn()
    const completion = controller.saveAndAwaitLocalPropagation({
      text: item.text,
      isUserModified: true,
      onLocalPropagationComplete: propagated,
    })
    await jest.runAllTimersAsync()
    await completion

    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(sync.sync).not.toHaveBeenCalled()
    expect(propagated).toHaveBeenCalledTimes(1)
  })

  it.each([
    [NoteType.Super, 0, 0],
    [NoteType.Plain, 0, 1],
    [NoteType.Super, 1, 1],
  ])('handles a reserialized %s body with formatting %i', async (noteType, format, expectedWrites) => {
    sync.sync.mockImplementation(async (options) => options?.onPresyncSave?.())
    items.findItem.mockReturnValue({
      ...item,
      noteType,
      text: '{"root":{"type":"root","children":[{"text":"Same text","format":0}]}}',
    } as SNNote)
    const completion = controller.saveAndAwaitLocalPropagation({
      text: `{ "root": { "children": [{ "format": ${format}, "text": "Same text" }], "type": "root" } }`,
      isUserModified: true,
    })
    await jest.runAllTimersAsync()
    await completion

    expect(mutator.changeItem).toHaveBeenCalledTimes(expectedWrites)
    expect(sync.sync).toHaveBeenCalledTimes(expectedWrites)
  })

  it('still checkpoints an unchanged editor body if the existing item has pending sync', async () => {
    items.findItem.mockReturnValue({ ...item, dirty: true } as SNNote)
    sync.sync.mockImplementation(async (options) => options?.onPresyncSave?.())
    const completion = controller.saveAndAwaitLocalPropagation({ text: item.text, isUserModified: true })
    await jest.runAllTimersAsync()
    await completion

    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(sync.sync).toHaveBeenCalledTimes(1)
    expect(controller.receiptDevicePending).toBe(false)
  })

  it('cancels a queued edit when a later editor snapshot restores the persisted body', async () => {
    const edit = controller.saveAndAwaitLocalPropagation({ text: 'edited', isUserModified: true })
    const revert = controller.saveAndAwaitLocalPropagation({ text: item.text, isUserModified: true })
    await jest.runAllTimersAsync()
    await Promise.all([edit, revert])

    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(sync.sync).not.toHaveBeenCalled()
  })

  it.each([false, true])('checks matching content again after an older write (revert: %s)', async (revert) => {
    let finishFirstMutation!: () => void
    const firstMutation = new Promise<SNNote>((resolve) => {
      finishFirstMutation = () => resolve(item)
    })
    mutator.changeItem.mockReturnValueOnce(firstMutation)
    sync.sync.mockImplementation(async (options) => options?.onPresyncSave?.())
    const originalText = item.text
    const updated = { ...item, text: 'edited', dirty: true } as SNNote
    const firstSave = controller.saveAndAwaitLocalPropagation({ text: updated.text, isUserModified: true })
    await jest.runOnlyPendingTimersAsync()

    if (!revert) {
      items.findItem.mockReturnValue(updated)
    }
    const replay = controller.saveAndAwaitLocalPropagation({
      text: revert ? originalText : updated.text,
      isUserModified: true,
    })
    await jest.runOnlyPendingTimersAsync()
    expect(mutator.changeItem).toHaveBeenCalledTimes(1)

    items.findItem.mockReturnValue(updated)
    finishFirstMutation()
    await Promise.all([firstSave, replay])
    expect(mutator.changeItem).toHaveBeenCalledTimes(revert ? 2 : 1)
  })

  it('preserves a waiting body revert when a title edit arrives separately', async () => {
    let finishFirstMutation!: () => void
    const updated = { ...item, text: 'edited', dirty: true } as SNNote
    mutator.changeItem.mockReturnValueOnce(
      new Promise<SNNote>((resolve) => {
        finishFirstMutation = () => resolve(updated)
      }),
    )
    sync.sync.mockImplementation(async (options) => options?.onPresyncSave?.())
    const firstSave = controller.saveAndAwaitLocalPropagation({ text: updated.text, isUserModified: true })
    await jest.runOnlyPendingTimersAsync()
    const revert = controller.saveAndAwaitLocalPropagation({ text: item.text, isUserModified: true })
    await jest.runOnlyPendingTimersAsync()

    const rename = controller.saveAndAwaitLocalPropagation({ title: 'Renamed', isUserModified: true })
    await jest.runOnlyPendingTimersAsync()
    items.findItem.mockReturnValue({ ...updated, title: 'Renamed' } as SNNote)
    finishFirstMutation()
    await Promise.all([firstSave, revert, rename])

    expect(mutator.changeItem).toHaveBeenCalledTimes(3)
  })

  it('continues saving a requested metadata mutation even with an unchanged title', async () => {
    const completion = controller.saveAndAwaitLocalPropagation({
      title: 'Same title',
      isUserModified: true,
      customMutate: (note) => {
        note.trashed = true
      },
    })
    items.findItem.mockReturnValue({ ...item, title: 'Same title' } as SNNote)
    await jest.runAllTimersAsync()
    await completion

    expect(mutator.changeItem).toHaveBeenCalledTimes(1)
  })

  it('keeps the saved note when a complete wipe is cancelled', async () => {
    const completion = controller.saveAndAwaitLocalPropagation({ text: '', isUserModified: true })
    await jest.runAllTimersAsync()
    await completion
    expect(alerts.confirm).toHaveBeenCalledTimes(1)
    expect(mutator.changeItem).not.toHaveBeenCalled()
  })

  it('saves a cleared note when the user confirms', async () => {
    alerts.confirm.mockResolvedValue(true)
    const completion = controller.saveAndAwaitLocalPropagation({ text: '', isUserModified: true })
    await jest.runAllTimersAsync()
    await completion
    expect(alerts.confirm).toHaveBeenCalledTimes(1)
    expect(mutator.changeItem).toHaveBeenCalledTimes(1)
  })

  it('only confirms the device save after the durable pre-sync callback', async () => {
    let acknowledge: (() => void) | undefined
    let release: (() => void) | undefined
    sync.sync.mockImplementation(async (options) => {
      acknowledge = options?.onPresyncSave
      await new Promise<void>((done) => {
        release = done
      })
    })
    const completion = controller.saveAndAwaitLocalPropagation({
      text: 'Updated retained plaintext',
      isUserModified: true,
    })
    await jest.runAllTimersAsync()
    await completion
    expect(controller.receiptDevicePending).toBe(true)
    acknowledge?.()
    expect(controller.receiptDevicePending).toBe(false)
    expect(controller.receiptDeviceFailure).toBe(false)
    release?.()
  })

  it('settles the actual queued save promise on security teardown without mutation or propagation callback', async () => {
    const onLocalPropagationComplete = jest.fn()
    const save = controller.saveAndAwaitLocalPropagation({
      text: 'must not persist after vault lock',
      onLocalPropagationComplete,
    })

    controller.deinit()

    await expect(save).resolves.toBeUndefined()
    jest.runOnlyPendingTimers()
    await Promise.resolve()

    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(sync.sync).not.toHaveBeenCalled()
    expect(onLocalPropagationComplete).not.toHaveBeenCalled()
    expect(controller.savingLocallyPromise).toBeNull()
    expect((controller as unknown as { item?: SNNote }).item).toBeUndefined()
  })

  it('cancels a queued body save when saver leadership changes during its debounce', async () => {
    let elected = true
    const save = controller.saveAndAwaitLocalPropagation({ text: 'old saver body', canSave: () => elected })
    elected = false
    await jest.runOnlyPendingTimersAsync()
    await expect(save).resolves.toBeUndefined()
    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(sync.sync).not.toHaveBeenCalled()
  })

  it('settles a superseded debounce without persisting or reporting the stale value', async () => {
    const firstPropagation = jest.fn()
    const secondPropagation = jest.fn()
    const firstSave = controller.saveAndAwaitLocalPropagation({
      text: 'superseded plaintext',
      onLocalPropagationComplete: firstPropagation,
    })
    const secondSave = controller.saveAndAwaitLocalPropagation({
      text: 'current plaintext',
      onLocalPropagationComplete: secondPropagation,
    })

    await expect(firstSave).resolves.toBeUndefined()
    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(firstPropagation).not.toHaveBeenCalled()

    jest.runOnlyPendingTimers()
    await expect(secondSave).resolves.toBeUndefined()

    expect(mutator.changeItem).toHaveBeenCalledTimes(1)
    expect(secondPropagation).toHaveBeenCalledTimes(1)
    expect(firstPropagation).not.toHaveBeenCalled()
  })

  it('settles an already-started save on teardown and blocks its deferred mutation callback', async () => {
    let deferredMutation: ((mutator: { text: string }) => void) | undefined
    let finishMutation: (() => void) | undefined
    const mutation = new Promise<void>((resolve) => {
      finishMutation = resolve
    })
    ;(mutator.changeItem as jest.Mock).mockImplementation(
      (_item: SNNote, mutate: (noteMutator: { text: string }) => void) => {
        deferredMutation = mutate
        return mutation
      },
    )
    const propagation = jest.fn()
    const save = controller.saveAndAwaitLocalPropagation({
      text: 'must not cross the lock boundary',
      bypassDebouncer: true,
      onLocalPropagationComplete: propagation,
    })

    jest.runOnlyPendingTimers()
    await Promise.resolve()
    expect(mutator.changeItem).toHaveBeenCalledTimes(1)

    controller.deinit()
    await expect(save).resolves.toBeUndefined()

    const lateMutator = { text: 'unchanged' }
    deferredMutation?.(lateMutator)
    finishMutation?.()
    await mutation
    await Promise.resolve()

    expect(lateMutator.text).toBe('unchanged')
    expect(sync.sync).not.toHaveBeenCalled()
    expect(propagation).not.toHaveBeenCalled()
  })

  it('keeps the lifecycle drain pending until every overlapping in-flight save settles', async () => {
    let finishFirstMutation: (() => void) | undefined
    const firstMutation = new Promise<void>((resolve) => {
      finishFirstMutation = resolve
    })
    ;(mutator.changeItem as jest.Mock)
      .mockImplementationOnce((_item: SNNote, mutate: (noteMutator: Record<string, unknown>) => void) => {
        mutate({})
        return firstMutation
      })
      .mockImplementationOnce((_item: SNNote, mutate: (noteMutator: Record<string, unknown>) => void) => {
        mutate({})
        return Promise.resolve(item)
      })

    const firstSave = controller.saveAndAwaitLocalPropagation({ text: 'first', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await Promise.resolve()

    const secondSave = controller.saveAndAwaitLocalPropagation({ text: 'second', bypassDebouncer: true })
    const lifecycleDrain = controller.savingLocallyPromise?.promise
    jest.runOnlyPendingTimers()
    await secondSave

    let drained = false
    void lifecycleDrain?.then(() => {
      drained = true
    })
    await Promise.resolve()
    expect(drained).toBe(false)
    expect(controller.savingLocallyPromise).not.toBeNull()

    finishFirstMutation?.()
    await firstMutation
    await firstSave
    await lifecycleDrain

    expect(drained).toBe(true)
    expect(controller.savingLocallyPromise).toBeNull()
  })

  it('preserves legacy save resolution while exposing the real rejected mutation to strict durability', async () => {
    const failure = new Error('disk mutation failed')
    mutator.changeItem.mockRejectedValueOnce(failure)
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    const save = controller.saveAndAwaitLocalPropagation({ text: 'must remain retryable', bypassDebouncer: true })
    jest.runOnlyPendingTimers()

    await expect(save).resolves.toBeUndefined()
    await expect(controller.awaitCurrentLocalPropagationStrict()).rejects.toBe(failure)
    consoleError.mockRestore()
  })
})

describe('NoteSyncController work-preservation on a discovered-gone note (t97)', () => {
  let item: SNNote
  let items: jest.Mocked<ItemManagerInterface>
  let mutator: jest.Mocked<MutatorClientInterface>
  let sessions: jest.Mocked<SessionsClientInterface>
  let sync: jest.Mocked<SyncServiceInterface>
  let alerts: jest.Mocked<Pick<WebAlertService, 'alert' | 'confirm'>>
  const alertCopy = () => alerts.alert.mock.calls[0].map((copy) => (typeof copy === 'function' ? copy() : copy))
  let isNativeMobileWeb: jest.Mocked<IsNativeMobileWeb>
  let controller: NoteSyncController

  beforeEach(() => {
    jest.useFakeTimers()
    item = {
      uuid: 'deleted-note-uuid',
      text: 'text the user was still typing',
      title: 'My Note',
    } as SNNote
    items = {
      // The note has already been discarded from the item store by the time the debounced
      // save fires -- this is the exact condition the guard in undebouncedMutateAndSync checks.
      findItem: jest.fn().mockReturnValue(undefined),
      getItems: jest.fn().mockReturnValue([]),
    } as unknown as jest.Mocked<ItemManagerInterface>
    mutator = {
      changeItem: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MutatorClientInterface>
    sessions = {
      isSignedOut: jest.fn().mockReturnValue(false),
      isSignedIn: jest.fn().mockReturnValue(true),
    } as unknown as jest.Mocked<SessionsClientInterface>
    sync = {
      sync: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SyncServiceInterface>
    alerts = {
      alert: jest.fn().mockResolvedValue(undefined),
      confirm: jest.fn().mockResolvedValue(false),
    }
    isNativeMobileWeb = {
      execute: jest.fn().mockReturnValue(Result.ok(false)),
    } as unknown as jest.Mocked<IsNativeMobileWeb>

    controller = new NoteSyncController(item, items, mutator, sessions, sync, alerts, isNativeMobileWeb)
  })

  afterEach(() => {
    controller.deinit()
    jest.useRealTimers()
  })

  it('tells the user the note was deleted (not the old "can not be found or has been deleted" hedge) when no unsynced text was preserved', async () => {
    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    expect(items.getItems).toHaveBeenCalledWith(ContentType.TYPES.Note)
    expect(alerts.alert).toHaveBeenCalledTimes(1)
    const [message, title] = alertCopy()
    expect(title).toBe('Note deleted')
    expect(message).toContain('This note was deleted')
    expect(message).not.toContain('kept as a new note')
    expect(mutator.changeItem).not.toHaveBeenCalled()
  })

  it('points the user at the automatic conflict-copy instead of the old copy-it-out-by-hand instruction when one exists', async () => {
    const rescueCopy = {
      uuid: 'rescue-uuid',
      title: 'My Note (recovered)',
      conflictOf: item.uuid,
      updated_at: new Date('2026-09-24T00:00:00Z'),
    } as unknown as SNNote
    items.getItems.mockReturnValue([rescueCopy])

    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    expect(alerts.alert).toHaveBeenCalledTimes(1)
    const [message] = alertCopy()
    expect(message).toContain('kept as a new note titled "My Note (recovered)"')
  })

  it('uses the active language and treats the recovered title as text in the alert', async () => {
    const title = '<Orçamento> & revisão'
    items.getItems.mockReturnValue([{ uuid: 'rescue-uuid', title, conflictOf: item.uuid } as SNNote])
    try {
      const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
      jest.runOnlyPendingTimers()
      await save

      expect(alertCopy()).toEqual([expect.stringContaining('&lt;Orçamento&gt; &amp; revisão'), 'Note deleted'])
      await changeLanguage('pt-PT')
      expect(alertCopy()).toEqual([expect.stringContaining('«&lt;Orçamento&gt; &amp; revisão»'), 'Nota eliminada'])
      expect(alerts.alert).toHaveBeenCalledTimes(1)
      expect(controller.status?.translation?.noteTitle).toBe(title)
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('reports a uuid alternation (re-identification) as NOT a deletion, distinct from a conflict rescue', async () => {
    // PayloadsByAlternatingUuid: the successor carries duplicate_of but never conflict_of --
    // nothing was deleted, the note is intact under a new uuid.
    const successor = {
      uuid: 'successor-uuid',
      title: 'My Note',
      duplicateOf: item.uuid,
      updated_at: new Date('2026-09-24T00:00:00Z'),
    } as unknown as SNNote
    items.getItems.mockReturnValue([successor])

    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    expect(alerts.alert).toHaveBeenCalledTimes(1)
    const [message, title] = alertCopy()
    expect(title).toBe('Note re-identified')
    expect(message).toContain('This note was not deleted')
    expect(message).toContain('now titled "My Note"')
    expect(message).not.toContain('was deleted')
    expect(message).not.toContain('kept as a new note')
    expect(controller.status?.translation?.message).toBe('noteSaveReidentified')
  })

  it('prefers the conflict-copy explanation over the alternation explanation when a candidate carries both fields', async () => {
    // handleDuplicateBaseKeepApply's rescue copy carries BOTH duplicate_of and conflict_of --
    // the deletion+rescue wording must win, since it is the more specific, more urgent case.
    const rescueCopy = {
      uuid: 'rescue-uuid',
      title: 'My Note (recovered)',
      conflictOf: item.uuid,
      duplicateOf: item.uuid,
      updated_at: new Date('2026-09-24T00:00:00Z'),
    } as unknown as SNNote
    items.getItems.mockReturnValue([rescueCopy])

    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    const [message, title] = alertCopy()
    expect(title).toBe('Note deleted')
    expect(message).toContain('kept as a new note titled "My Note (recovered)"')
    expect(message).not.toContain('re-identified')
  })

  it('picks the most recently updated conflict-copy when more than one exists', async () => {
    const older = {
      uuid: 'older-rescue',
      title: 'Older copy',
      conflictOf: item.uuid,
      updated_at: new Date('2026-09-01T00:00:00Z'),
    } as unknown as SNNote
    const newer = {
      uuid: 'newer-rescue',
      title: 'Newer copy',
      conflictOf: item.uuid,
      updated_at: new Date('2026-09-24T00:00:00Z'),
    } as unknown as SNNote
    items.getItems.mockReturnValue([older, newer])

    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    const [message] = alertCopy()
    expect(message).toContain('Newer copy')
    expect(message).not.toContain('Older copy')
  })

  it('pins the status at the deletion error instead of letting later showSavingStatus/showAllChangesSavedStatus calls pretend the editor is still live', async () => {
    const save = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await save

    expect(controller.status?.type).toBe('error')
    expect(controller.status?.translation?.message).toBe('noteSaveDeleted')

    controller.showSavingStatus()
    expect(controller.status?.type).toBe('error')

    controller.showAllChangesSavedStatus()
    expect(controller.status?.type).toBe('error')
  })

  it('never attempts to save again and never re-alerts once the note has been reported gone', async () => {
    const firstSave = controller.saveAndAwaitLocalPropagation({ text: 'stale edit', bypassDebouncer: true })
    jest.runOnlyPendingTimers()
    await firstSave

    expect(alerts.alert).toHaveBeenCalledTimes(1)

    const secondSave = controller.saveAndAwaitLocalPropagation({
      text: 'more typing into a dead editor',
      bypassDebouncer: true,
    })
    jest.runOnlyPendingTimers()
    await secondSave

    expect(mutator.changeItem).not.toHaveBeenCalled()
    expect(alerts.alert).toHaveBeenCalledTimes(1)
  })
})
