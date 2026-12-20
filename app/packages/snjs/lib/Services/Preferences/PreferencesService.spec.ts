import {
  CurrentUserAppearancePreferenceVersion,
  normalizeUserAppearancePreference,
  PrefKey,
  SNUserPrefs,
  UserAppearancePreference,
  UserPrefsMutator,
} from '@standardrednotes/models'
import { NativeFeatureIdentifier } from '@standardrednotes/features'
import {
  ApplicationEvent,
  ApplicationStage,
  CurrentColorSchemeModeVersion,
  InternalEventInterface,
  LocalPrefKey,
  LocalPrefValue,
  MutatorClientInterface,
  StorageKey,
  StorageServiceInterface,
  SyncEvent,
} from '@standardrednotes/services'
import { ItemManager } from '../Items/ItemManager'
import { SingletonManager } from '../Singleton/SingletonManager'
import { SyncService } from '../Sync/SyncService'
import { PreferencesService } from './PreferencesService'

type LocalPreferences = { [key in LocalPrefKey]?: LocalPrefValue[key] }

function appearance(colorSchemeMode: UserAppearancePreference['colorSchemeMode'], activeThemes: string[]) {
  return {
    version: CurrentUserAppearancePreferenceVersion,
    colorSchemeMode,
    activeThemes,
  } satisfies UserAppearancePreference
}

function stageEvent(stage: ApplicationStage): InternalEventInterface {
  return {
    type: ApplicationEvent.ApplicationStageChanged,
    payload: { stage },
  }
}

function signOutLifecycleEvent(phase: 'begin' | 'commit' | 'cancel'): InternalEventInterface {
  return {
    type: ApplicationEvent.PreparingForSignOut,
    payload: { phase },
  }
}

async function flushAsyncWork(): Promise<void> {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve()
  }
}

function createHarness(
  initialLocal: LocalPreferences,
  initialSynced: Map<PrefKey, unknown>,
  options: { changeItemGate?: Promise<void>; singletonGate?: Promise<void>; noStoredSingleton?: boolean } = {},
) {
  let storedLocal: LocalPreferences = { ...initialLocal }
  const synced = new Map(initialSynced)
  let modifiedAt = 1
  let preferenceUuid = 'user-preferences'
  let itemObserver: (() => void) | undefined
  let syncObserver: ((event: SyncEvent) => void) | undefined

  const createPreferences = () =>
    ({
      uuid: preferenceUuid,
      userModifiedDate: new Date(modifiedAt++),
      getPref: (key: PrefKey) => synced.get(key),
    }) as unknown as SNUserPrefs

  let preferences = createPreferences()

  const singletons = {
    findSingleton: jest.fn(() => (options.noStoredSingleton ? undefined : preferences)),
    findOrCreateContentTypeSingleton: jest.fn(async () => {
      await options.singletonGate
      return preferences
    }),
  } as unknown as SingletonManager

  const items = {
    addObserver: jest.fn((_contentType: string, observer: () => void) => {
      itemObserver = observer
      return () => undefined
    }),
    findItem: jest.fn((uuid: string) => (uuid === preferences.uuid ? preferences : undefined)),
  } as unknown as ItemManager

  const mutator = {
    changeItem: jest.fn(async (_item: SNUserPrefs, mutate: (mutator: UserPrefsMutator) => void) => {
      mutate({ setPref: (key: PrefKey, value: unknown) => synced.set(key, value) } as unknown as UserPrefsMutator)
      await options.changeItemGate
      preferences = createPreferences()
      return preferences
    }),
  } as unknown as MutatorClientInterface

  const sync = {
    addEventObserver: jest.fn((observer: (event: SyncEvent) => void) => {
      syncObserver = observer
      return () => undefined
    }),
    sync: jest.fn(async () => undefined),
  } as unknown as SyncService

  const storage = {
    getValue: jest.fn((key: StorageKey) => (key === StorageKey.LocalPreferences ? storedLocal : undefined)),
    setValue: jest.fn((key: StorageKey, value: unknown) => {
      if (key === StorageKey.LocalPreferences) {
        storedLocal = { ...(value as LocalPreferences) }
      }
    }),
  } as unknown as StorageServiceInterface

  const service = new PreferencesService(singletons, items, mutator, sync, storage, {
    publish: jest.fn(),
    publishSync: jest.fn(async () => undefined),
  } as never)

  return {
    service,
    synced,
    mutator: mutator as jest.Mocked<MutatorClientInterface>,
    sync: sync as jest.Mocked<SyncService>,
    getStoredLocal: () => storedLocal,
    emitSyncEvent: (event: SyncEvent) => syncObserver?.(event),
    replacePreferencesSingleton: (uuid: string) => {
      preferenceUuid = uuid
      preferences = createPreferences()
      itemObserver?.()
    },
    setSyncedValue: (key: PrefKey, value: unknown) => {
      synced.set(key, value)
      preferences = createPreferences()
      itemObserver?.()
    },
    receiveSyncedAppearance: async (nextAppearance: UserAppearancePreference) => {
      synced.set(PrefKey.UserAppearance, nextAppearance)
      preferences = createPreferences()
      itemObserver?.()
      syncObserver?.(SyncEvent.SyncCompletedWithAllItemsUploaded)
      await flushAsyncWork()
    },
  }
}

describe('PreferencesService concurrent immutable item writes', () => {
  async function ready() {
    const harness = createHarness({}, new Map())
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    await flushAsyncWork()
    return harness
  }

  it('keeps the selected tool mode when its legacy preference is written concurrently', async () => {
    const harness = await ready()
    let snapshot = new Map<PrefKey, unknown>()
    harness.mutator.changeItem.mockImplementation(async (_item, mutate) => {
      // Match MutatorService: capture an immutable snapshot, then await hydration.
      const next = new Map(snapshot)
      await Promise.resolve()
      mutate?.({ setPref: (key: PrefKey, value: unknown) => next.set(key, value) } as never)
      snapshot = next
      return { uuid: 'user-preferences', getPref: (key: PrefKey) => snapshot.get(key) } as never
    })
    await Promise.all([
      harness.service.setValue(PrefKey.AssistantToolPermissionMode, 'allow-safe'),
      harness.service.setValue(PrefKey.AssistantConfirmBeforeWrite, true),
    ])
    expect(snapshot.get(PrefKey.AssistantToolPermissionMode)).toBe('allow-safe')
    expect(snapshot.get(PrefKey.AssistantConfirmBeforeWrite)).toBe(true)
  })

  it('does not poison subsequent preferences after one mutation fails', async () => {
    const harness = await ready()
    harness.mutator.changeItem.mockRejectedValueOnce(new Error('write failed'))
    const failed = harness.service.setValue(PrefKey.AssistantToolPermissionMode, 'allow-safe')
    const next = harness.service.setValue(PrefKey.AssistantToolPermissionMode, 'ask')
    await expect(failed).rejects.toThrow('write failed')
    await next
    expect(harness.synced.get(PrefKey.AssistantToolPermissionMode)).toBe('ask')
  })

  it('does not start queued mutations after teardown', async () => {
    const harness = await ready()
    const write = harness.service.setValue(PrefKey.AssistantToolPermissionMode, 'allow-safe')
    harness.service.deinit()
    await write
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('does not replay a queued recent-note write when first sync replaces guest preferences', async () => {
    const harness = await ready()
    const history = [{ uuid: 'local-recent-note', openedAt: 123 }]
    const pending = harness.service.setValue(PrefKey.RecentNotesHistory, history)
    harness.replacePreferencesSingleton('account-preferences')

    await pending
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
    expect(harness.synced.has(PrefKey.RecentNotesHistory)).toBe(false)

    harness.emitSyncEvent(SyncEvent.SyncCompletedWithAllItemsUploaded)
    await flushAsyncWork()
    await harness.service.setValue(PrefKey.RecentNotesHistory, [{ uuid: 'account-note', openedAt: 456 }])

    expect(harness.mutator.changeItem).toHaveBeenCalledWith(
      expect.objectContaining({ uuid: 'account-preferences' }),
      expect.any(Function),
    )
    expect(harness.synced.get(PrefKey.RecentNotesHistory)).toEqual([{ uuid: 'account-note', openedAt: 456 }])
  })
})

describe('PreferencesService with no preferences item yet', () => {
  /**
   * A signed-out app, a new account, the first sign-in on a device: nothing is in
   * storage, so the item has to be found or created, and that lookup waits for
   * the first sync. SyncService delivers the full-sync stage from inside that
   * sync and releases the callers queued behind it only after every observer
   * has returned. `singletonGate` is that release.
   */
  function createHarnessWaitingForTheFirstSync() {
    let releaseCallersQueuedBehindTheSync: () => void = () => undefined
    const singletonGate = new Promise<void>((resolve) => {
      releaseCallersQueuedBehindTheSync = resolve
    })
    const harness = createHarness({}, new Map(), { singletonGate, noStoredSingleton: true })

    return { harness, releaseCallersQueuedBehindTheSync: () => releaseCallersQueuedBehindTheSync() }
  }

  it('does not make the full-sync stage wait for a reload that is itself waiting for that sync to finish', async () => {
    const { harness, releaseCallersQueuedBehindTheSync } = createHarnessWaitingForTheFirstSync()

    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    harness.emitSyncEvent(SyncEvent.LocalDataIncrementalLoad)
    await flushAsyncWork()

    let stageHandled = false
    const stage = harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13)).then(() => {
      stageHandled = true
    })
    await flushAsyncWork()

    expect(stageHandled).toBe(true)

    releaseCallersQueuedBehindTheSync()
    await stage
  })

  it('lets a synced preference be written once that sync has released the reload', async () => {
    const { harness, releaseCallersQueuedBehindTheSync } = createHarnessWaitingForTheFirstSync()

    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    harness.emitSyncEvent(SyncEvent.LocalDataIncrementalLoad)
    await flushAsyncWork()

    /** Before the item exists a write has nowhere to go, and is dropped. */
    await harness.service.setValue(PrefKey.AlwaysShowSuperToolbar, false)
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()

    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))
    releaseCallersQueuedBehindTheSync()
    await flushAsyncWork()

    await harness.service.setValue(PrefKey.AlwaysShowSuperToolbar, false)

    expect(harness.mutator.changeItem).toHaveBeenCalledTimes(1)
    expect(harness.service.getValue(PrefKey.AlwaysShowSuperToolbar, true)).toBe(false)
  })

  it('still waits, at the full-sync stage, for a reload that the stage starts itself', async () => {
    const { harness, releaseCallersQueuedBehindTheSync } = createHarnessWaitingForTheFirstSync()

    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    let stageHandled = false
    const stage = harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13)).then(() => {
      stageHandled = true
    })
    await flushAsyncWork()

    expect(stageHandled).toBe(false)

    releaseCallersQueuedBehindTheSync()
    await stage

    expect(stageHandled).toBe(true)
    await harness.service.setValue(PrefKey.AlwaysShowSuperToolbar, false)
    expect(harness.mutator.changeItem).toHaveBeenCalledTimes(1)
  })
})

describe('PreferencesService synced appearance', () => {
  it('restores the signed-in user appearance after device-local storage was cleared', async () => {
    const harness = createHarness(
      {},
      new Map([[PrefKey.UserAppearance, appearance('manual', ['org.standardnotes.theme-focus'])]]),
    )

    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('manual')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([
      'org.standardnotes.theme-focus',
    ])
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
    expect(harness.sync.sync).not.toHaveBeenCalled()
  })

  it('hydrates the encrypted local cache from the synced user preference', async () => {
    const harness = createHarness(
      {
        [LocalPrefKey.ColorSchemeMode]: 'light',
        [LocalPrefKey.ColorSchemeModeVersion]: CurrentColorSchemeModeVersion,
        [LocalPrefKey.ActiveThemes]: ['org.standardnotes.theme-standard-notes-blue'],
        [LocalPrefKey.UseSystemColorScheme]: true,
      },
      new Map([[PrefKey.UserAppearance, appearance('manual', ['org.standardnotes.theme-focus'])]]),
    )

    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('manual')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([
      'org.standardnotes.theme-focus',
    ])
    expect(harness.service.getLocalValue(LocalPrefKey.UseSystemColorScheme, undefined)).toBe(false)
    expect(harness.getStoredLocal()[LocalPrefKey.ColorSchemeModeVersion]).toBe(CurrentColorSchemeModeVersion)
  })

  it('coalesces an explicit manual base-theme selection into the synced preference', async () => {
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, [
      'org.standardnotes.theme-focus',
      'org.standardnotes.theme-focus',
    ])
    await flushAsyncWork()

    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('manual', ['org.standardnotes.theme-focus']))
    expect(harness.sync.sync).toHaveBeenCalledWith({ sourceDescription: 'PreferencesService.setValue' })
  })

  it('does not let stale hydration overwrite a newer explicit local choice from the same launch', async () => {
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, ['org.standardnotes.theme-focus'])
    await flushAsyncWork()

    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('manual')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([
      'org.standardnotes.theme-focus',
    ])
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('manual', ['org.standardnotes.theme-focus']))

    await harness.receiveSyncedAppearance(appearance('dark', []))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('manual')
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('manual', ['org.standardnotes.theme-focus']))
  })

  it('lets a valid remote appearance outrank implicit launch normalization on a fresh device', async () => {
    const harness = createHarness({ [LocalPrefKey.ColorSchemeMode]: 'auto' }, new Map())
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'dark', { source: 'implicit' })
    harness.setSyncedValue(PrefKey.UserAppearance, appearance('light', []))
    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('light')
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('light', []))
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('keeps an explicit pre-sync user choice over a racing remote appearance', async () => {
    const harness = createHarness({ [LocalPrefKey.ColorSchemeMode]: 'auto' }, new Map())
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'dark')
    harness.setSyncedValue(PrefKey.UserAppearance, appearance('light', []))
    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('dark')
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('dark', []))
  })

  it('bootstraps upgraded local appearance after first sync when the account has no synced value', async () => {
    const harness = createHarness(
      {
        [LocalPrefKey.ColorSchemeMode]: 'manual',
        [LocalPrefKey.ColorSchemeModeVersion]: CurrentColorSchemeModeVersion,
        [LocalPrefKey.ActiveThemes]: ['org.standardnotes.theme-focus'],
      },
      new Map(),
    )
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    expect(harness.synced.has(PrefKey.UserAppearance)).toBe(false)

    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('manual', ['org.standardnotes.theme-focus']))
  })

  it('does not manufacture a synced value for an untouched first-sync client', async () => {
    const harness = createHarness({}, new Map())
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(harness.synced.has(PrefKey.UserAppearance)).toBe(false)
  })

  it('imports deprecated synced appearance at runtime even when the old migration is no longer reachable', async () => {
    const harness = createHarness({ [LocalPrefKey.ColorSchemeMode]: 'auto' }, new Map())
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'dark', { source: 'implicit' })
    harness.setSyncedValue(PrefKey.DEPRECATED_ActiveThemes, [NativeFeatureIdentifier.TYPES.DarkTheme])
    harness.setSyncedValue(PrefKey.DEPRECATED_UseSystemColorScheme, false)

    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('manual')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([
      NativeFeatureIdentifier.TYPES.DarkTheme,
    ])
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(
      appearance('manual', [NativeFeatureIdentifier.TYPES.DarkTheme]),
    )
  })

  it('does not downgrade an unknown future appearance schema', async () => {
    const futureAppearance = {
      version: CurrentUserAppearancePreferenceVersion + 1,
      colorSchemeMode: 'light',
      activeThemes: ['future-theme'],
    }
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, futureAppearance]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, ['org.standardnotes.theme-focus'])
    await flushAsyncWork()

    expect(harness.synced.get(PrefKey.UserAppearance)).toBe(futureAppearance)
    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
  })

  it('repairs malformed current-v1 appearance without retaining unbounded or invalid identifiers', async () => {
    const malformed = {
      version: CurrentUserAppearancePreferenceVersion,
      colorSchemeMode: 'neon',
      activeThemes: [' custom-overlay ', '', 42, 'custom-overlay', 'x'.repeat(257)],
    }
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, malformed]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))
    await harness.service.handleEvent(stageEvent(ApplicationStage.FullSyncCompleted_13))

    expect(normalizeUserAppearancePreference(malformed)).toEqual(appearance('dark', ['custom-overlay']))
    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(appearance('dark', ['custom-overlay']))
    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('dark')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual(['custom-overlay'])
  })

  it('canonicalizes the ComponentManager old-plus-new transition to one non-layerable base', async () => {
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, [
      NativeFeatureIdentifier.TYPES.DarkTheme,
      NativeFeatureIdentifier.TYPES.StandardRedTheme,
      NativeFeatureIdentifier.TYPES.DynamicTheme,
    ])
    await flushAsyncWork()

    expect(harness.synced.get(PrefKey.UserAppearance)).toEqual(
      appearance('manual', [
        NativeFeatureIdentifier.TYPES.StandardRedTheme,
        NativeFeatureIdentifier.TYPES.DynamicTheme,
      ]),
    )
  })

  it('cancels a scheduled appearance write when deinitialized before it starts', async () => {
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    harness.service.deinit()
    await flushAsyncWork()

    expect(harness.mutator.changeItem).not.toHaveBeenCalled()
    expect(harness.sync.sync).not.toHaveBeenCalled()
  })

  it('blocks deinit until an in-flight appearance mutation is safely finished', async () => {
    let releaseMutation!: () => void
    const changeItemGate = new Promise<void>((resolve) => {
      releaseMutation = resolve
    })
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]), { changeItemGate })
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    await Promise.resolve()
    await Promise.resolve()

    let didFinishBlocking = false
    const blocking = harness.service.blockDeinit().then(() => {
      didFinishBlocking = true
    })
    await flushAsyncWork()
    expect(didFinishBlocking).toBe(false)

    releaseMutation()
    await blocking
    expect(harness.mutator.changeItem).toHaveBeenCalledTimes(1)
    expect(harness.sync.sync).toHaveBeenCalledTimes(1)
  })

  it('drains and fences appearance writes at the final pre-clear sign-out barrier', async () => {
    let releaseMutation!: () => void
    const changeItemGate = new Promise<void>((resolve) => {
      releaseMutation = resolve
    })
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]), { changeItemGate })
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    harness.service.setLocalValue(LocalPrefKey.ColorSchemeMode, 'manual')
    let barrierFinished = false
    const barrier = harness.service.handleEvent(signOutLifecycleEvent('commit')).then(() => {
      barrierFinished = true
    })
    await flushAsyncWork()
    expect(barrierFinished).toBe(false)

    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, [NativeFeatureIdentifier.TYPES.StandardRedTheme])
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([])

    releaseMutation()
    await barrier
    expect(harness.mutator.changeItem).toHaveBeenCalledTimes(1)

    await harness.service.handleEvent(signOutLifecycleEvent('cancel'))
    harness.service.setLocalValue(LocalPrefKey.ActiveThemes, [NativeFeatureIdentifier.TYPES.StandardRedTheme])
    await flushAsyncWork()
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([
      NativeFeatureIdentifier.TYPES.StandardRedTheme,
    ])
  })

  it('keeps draining when a reconcile write replaces the queue during the sign-out barrier', async () => {
    let releaseFirstQueue!: () => void
    let releaseSecondQueue!: () => void
    const firstQueue = new Promise<void>((resolve) => {
      releaseFirstQueue = resolve
    })
    const secondQueue = new Promise<void>((resolve) => {
      releaseSecondQueue = resolve
    })
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    const internals = harness.service as unknown as { appearanceWriteQueue: Promise<void> }
    internals.appearanceWriteQueue = firstQueue

    let barrierFinished = false
    const barrier = harness.service.handleEvent(signOutLifecycleEvent('commit')).then(() => {
      barrierFinished = true
    })
    await Promise.resolve()

    internals.appearanceWriteQueue = secondQueue
    releaseFirstQueue()
    await flushAsyncWork()
    expect(barrierFinished).toBe(false)

    releaseSecondQueue()
    await barrier
    expect(barrierFinished).toBe(true)
  })

  it('applies a newer appearance received by sync on another device', async () => {
    const harness = createHarness({}, new Map([[PrefKey.UserAppearance, appearance('dark', [])]]))
    await harness.service.handleEvent(stageEvent(ApplicationStage.StorageDecrypted_09))
    await harness.service.handleEvent(stageEvent(ApplicationStage.LoadedDatabase_12))

    await harness.receiveSyncedAppearance(appearance('light', []))

    expect(harness.service.getLocalValue(LocalPrefKey.ColorSchemeMode, undefined)).toBe('light')
    expect(harness.service.getLocalValue(LocalPrefKey.ActiveThemes, undefined)).toEqual([])
  })
})
