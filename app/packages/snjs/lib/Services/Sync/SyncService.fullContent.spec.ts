import { ContentType } from '@standardnotes/domain-core'
import {
  DecryptedPayload,
  FillItemContent,
  FullyFormedPayloadInterface,
  NoteContent,
  PayloadTimestampDefaults,
  createLitePayloadFromDecrypted,
} from '@standardrednotes/models'
import {
  AccountEvent,
  ApplicationEvent,
  InternalEventBus,
  ProtectionEvent,
  VaultLockServiceEvent,
} from '@standardrednotes/services'
import { SyncService } from './SyncService'
import { FullContentCache } from './FullContentCache'

function note(uuid = 'a', text = 'original') {
  return new DecryptedPayload<NoteContent>({
    uuid,
    content_type: ContentType.TYPES.Note,
    ...PayloadTimestampDefaults(),
    updated_at_timestamp: 42,
    dirty: false,
    content: FillItemContent<NoteContent>({ title: 'Title', text }),
  })
}

function setup(lazy = true, coordinator?: { isLocked(): boolean }) {
  const live = new Map<string, FullyFormedPayloadInterface>()
  const disk = new Map<string, ReturnType<typeof note>>()
  const events = new InternalEventBus()
  const unsubscribe = jest.fn()
  let changed:
    ((data: { changed: FullyFormedPayloadInterface[]; inserted: never[]; discarded: never[] }) => void) | undefined
  const manager = {
    findOne: (uuid: string) => live.get(uuid),
    addObserver: jest.fn((_type, callback) => {
      changed = callback
      return unsubscribe
    }),
  }
  const install = (full: ReturnType<typeof note>) => {
    const lite = createLitePayloadFromDecrypted(full)
    live.set(full.uuid, lite)
    disk.set(full.uuid, full)
    changed?.({ changed: [lite], inserted: [], discarded: [] })
  }
  install(note())
  const getDatabaseEntries = jest.fn(async (_id: string, [uuid]: string[]) => {
    const full = disk.get(uuid)
    return full ? [{ ...full.ejected(), content: '004:ciphertext', items_key_id: 'key', enc_item_key: 'k' }] : []
  })
  const decryptSplit = jest.fn(async (split) => [disk.get(split.usesItemsKeyWithKeyLookup.items[0].uuid)])
  const unused = {} as never
  const service = new SyncService(
    unused,
    unused,
    { decryptSplit } as never,
    unused,
    manager as never,
    unused,
    unused,
    { getDatabaseEntries, getCrossTabCoordinator: coordinator ? () => coordinator : undefined } as never,
    'workspace',
    { lazyDecryptEnabled: lazy } as never,
    { error: jest.fn() } as never,
    unused,
    unused,
    unused,
    events,
  )
  const read = (uuid = 'a') => service.getFullContentPayload(uuid)
  return { service, events, read, install, live, disk, getDatabaseEntries, decryptSplit, unsubscribe }
}

it('revalidates ciphertext even if a cross-tab notification is missed and the timestamp is unchanged', async () => {
  const { read, getDatabaseEntries, disk, decryptSplit } = setup(true, { isLocked: () => false })
  const initial = disk.get('a')!
  expect(await read()).toBe(initial)
  expect(await Promise.all([read(), read()])).toEqual([initial, initial])
  expect(getDatabaseEntries).toHaveBeenCalledTimes(2)
  expect(decryptSplit).toHaveBeenCalledTimes(1)
  const peer = initial.copy({ content: { ...initial.content, text: 'peer body' } })
  disk.set('a', peer)
  getDatabaseEntries.mockResolvedValueOnce([
    { ...peer.ejected(), content: '004:different', items_key_id: 'key', enc_item_key: 'k' },
  ])
  expect(await read()).toBe(peer)
  expect(decryptSplit).toHaveBeenCalledTimes(2)
  disk.clear()
  expect(await read()).toBeUndefined()
})

it('discards a warm result if a peer clears the keychain during the disk check', async () => {
  let locked = false
  const { read, decryptSplit } = setup(true, { isLocked: () => locked })
  expect(await read()).toBeDefined()
  const checking = read()
  locked = true
  expect(await checking).toBeUndefined()
  expect(await read()).toBeUndefined()
  expect(decryptSplit).toHaveBeenCalledTimes(1)
})

it('cannot repopulate from an old decrypt after sign-out cancellation or read after final logout', async () => {
  const { read, events, disk, decryptSplit, getDatabaseEntries } = setup()
  let finish!: () => void
  decryptSplit.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve([disk.get('a')])
      }),
  )
  const stale = read()
  await Promise.resolve()
  events.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'begin' } })
  events.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'cancel' } })
  finish()
  expect(await stale).toBeUndefined()
  expect(await read()).toBeDefined()
  events.publish({ type: AccountEvent.SignedOut, payload: {} })
  expect(await read()).toBeUndefined()
  expect(getDatabaseEntries).toHaveBeenCalledTimes(2)
})

it('cancels preview warmup when a lifecycle event clears the cache', () => {
  const bus = new InternalEventBus()
  const cancel = jest.fn()
  const cache = new FullContentCache(bus, cancel)
  bus.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'begin' } })
  expect(cancel).toHaveBeenCalledTimes(1)
  cache.clear()
  expect(cancel).toHaveBeenCalledTimes(2)
})

it('shares a single read and decrypt, then returns immutable cached content', async () => {
  const { read, getDatabaseEntries, decryptSplit } = setup()
  const results = await Promise.all(Array.from({ length: 20 }, () => read()))
  expect(results[0]?.content).toMatchObject({ text: 'original' })
  expect(Object.isFrozen(results[0]?.content)).toBe(true)
  expect(results.every((result) => result === results[0])).toBe(true)
  expect(await read()).toBe(results[0])
  expect(getDatabaseEntries).toHaveBeenCalledTimes(1)
  expect(decryptSplit).toHaveBeenCalledTimes(1)
})

it('rejects late decryptions across same-clock revisions and checks identity even without notifications', async () => {
  const { read, disk, install, live, decryptSplit } = setup()
  const before = disk.get('a')!
  let finish!: () => void
  decryptSplit.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve([before])
      }),
  )
  const pending = read()
  await Promise.resolve()
  const after = before.copy({ content: { ...before.content, text: 'edited' } })
  install(after)
  expect(await read()).toBe(after)
  finish()
  expect(await pending).toBeUndefined()
  expect(await read()).toBe(after)
  live.set('a', createLitePayloadFromDecrypted(before))
  disk.set('a', before)
  expect(await read()).toBe(before)
  expect(decryptSplit).toHaveBeenCalledTimes(3)
})

it('retries missing and failed reads and skips decryption after removal', async () => {
  const { read, live, install, decryptSplit, getDatabaseEntries } = setup()
  const pending = read()
  live.clear()
  expect(await pending).toBeUndefined()
  expect(decryptSplit).not.toHaveBeenCalled()
  install(note())
  getDatabaseEntries.mockResolvedValueOnce([])
  expect(await read()).toBeUndefined()
  decryptSplit.mockRejectedValueOnce(new Error('unavailable'))
  await expect(read()).rejects.toThrow('unavailable')
  expect(await read()).toBeDefined()
})

it('rejects a mismatched disk identity, scope, revision or projection', async () => {
  const { read, disk } = setup()
  const original = disk.get('a')!
  for (const mismatch of [
    original.copy({ uuid: 'b' }),
    original.copy({ updated_at_timestamp: 43 }),
    original.copy({ shared_vault_uuid: 'vault' }),
    original.copy({ key_system_identifier: 'key' }),
    original.copy({ content: { ...original.content, title: 'different' } }),
    original.copy({ dirty: true }),
  ]) {
    disk.set('a', mismatch)
    expect(await read()).toBeUndefined()
  }
  disk.set('a', original)
  expect(await read()).toBe(original)
})

it.each(['full', 'dirty', 'disabled', 'protected', 'oversize'])('keeps fresh disk reads for %s notes', async (kind) => {
  const { read, live, disk, install, getDatabaseEntries } = setup(kind !== 'disabled')
  const original = disk.get('a')!
  if (kind === 'full') live.set('a', original)
  if (kind === 'dirty') live.set('a', createLitePayloadFromDecrypted(original).copy({ dirty: true }))
  if (kind === 'protected') install(original.copy({ content: { ...original.content, protected: true } }))
  if (kind === 'oversize') install(note('a', 'x'.repeat(600_000)))
  expect(await read()).toBeDefined()
  expect(await read()).toBeDefined()
  expect(getDatabaseEntries).toHaveBeenCalledTimes(2)
})

it.each([
  [32, 1],
  [4, 500_000],
])('evicts the least recently used entry at capacity %i', async (count, size) => {
  const { read, install, getDatabaseEntries } = setup()
  for (let i = 0; i <= count; i++) {
    install(note(String(i), 'x'.repeat(size)))
    if (i === count) await read('0')
    await read(String(i))
  }
  await read('0')
  expect(getDatabaseEntries).toHaveBeenCalledTimes(count + 1)
  await read('1')
  expect(getDatabaseEntries).toHaveBeenCalledTimes(count + 2)
})

it('clears on vault lock, sync lock, and sign-out even if cancelled', async () => {
  const { read, events, service, getDatabaseEntries } = setup()
  await read()
  events.publish({ type: VaultLockServiceEvent.VaultLocked, payload: {} })
  await read()
  service.lockSyncing()
  service.unlockSyncing()
  await read()
  events.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'begin' } })
  expect(await read()).toBeUndefined()
  events.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'cancel' } })
  expect(await read()).toBeDefined()
  expect(getDatabaseEntries).toHaveBeenCalledTimes(4)
})

it.each(['lock', 'signout', 'deinit', 'prepare'])('fences in-flight reads at %s', async (reason) => {
  const { service, read, events, decryptSplit, unsubscribe } = setup()
  const pending = read()
  if (reason === 'lock') events.publish({ type: ProtectionEvent.BiometricsSoftLockEngaged, payload: {} })
  if (reason === 'signout') events.publish({ type: ApplicationEvent.PreparingForSignOut, payload: { phase: 'commit' } })
  if (reason === 'deinit') service.deinit()
  if (reason === 'prepare') await service.blockDeinit()
  expect(await pending).toBeUndefined()
  expect(await read()).toBeUndefined()
  expect(decryptSplit).not.toHaveBeenCalled()
  if (reason === 'deinit' || reason === 'prepare') expect(unsubscribe).toHaveBeenCalledTimes(1)
})
