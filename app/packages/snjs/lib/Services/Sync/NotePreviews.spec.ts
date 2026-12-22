/** @jest-environment node */
import {
  DecryptedPayload,
  EncryptedPayload,
  createLitePayloadFromDecrypted,
  isLitePayload,
} from '@standardrednotes/models'
import { NotePreviews } from './NotePreviews'
import { SyncService } from './SyncService'

const encrypted = (id = 'first') =>
  new EncryptedPayload({
    uuid: id,
    content_type: 'Note',
    content: '004:' + 'c'.repeat(2048),
    enc_item_key: 'wrapped',
    items_key_id: 'key',
    dirty: false,
    created_at: new Date(1),
    updated_at: new Date(2),
    deleted: false,
    errorDecrypting: false,
    waitingForKey: false,
  } as never)
const full = (id = 'first') =>
  new DecryptedPayload({
    ...encrypted(id).ejected(),
    content: { title: 'private title', text: 'private body', references: [] },
    signatureData: { required: false, contentHash: 'hash' },
  })
const key = (secret = 'a') => ({ itemsKeyForEncryptedPayload: () => ({ itemsKey: secret.repeat(64) }) as never })
const p = encrypted()
const lite = createLitePayloadFromDecrypted(full())
const create = () => new NotePreviews('workspace', key(), [])
const withPreview = (preview: Uint8Array, workspace = 'workspace', secret = 'a') =>
  new NotePreviews(workspace, key(secret), [Object.assign(p.ejected(), { srnPreviewV1: preview })])

it('restores a marked projection only for the same note, key, workspace and exact ciphertext', async () => {
  const entry = await create().seal(p, lite)
  expect(entry).toBeDefined()
  const bytes = entry!.preview
  expect(new TextDecoder().decode(bytes)).not.toContain('private')
  const cache = withPreview(bytes)
  const restored = await cache.read(p)
  expect(isLitePayload(restored)).toBe(true)
  expect(restored?.content).toEqual(lite.content)
  expect(restored?.signatureData).toEqual(lite.signatureData)
  expect(restored?.content).not.toHaveProperty('text')
  expect(await withPreview(bytes, 'other').read(p)).toBeUndefined()
  expect(await withPreview(bytes, 'workspace', 'b').read(p)).toBeUndefined()
  for (const override of [
    { content: p.content + 'x' },
    { enc_item_key: 'replacement' },
    { updated_at: new Date(3) },
    { items_key_id: 'other' },
    { user_uuid: 'different' },
  ]) {
    expect(await cache.read(p.copy(override))).toBeUndefined()
  }
  bytes[bytes.length - 1] ^= 1
  expect(await cache.read(p)).toBeUndefined()
})

it('excludes pending edits, protected scopes, conflicts and unverifiable records', async () => {
  const cache = create()
  for (const override of [
    { dirty: true },
    { duplicate_of: 'x' },
    { shared_vault_uuid: 'v' },
    { key_system_identifier: 'k' },
    { errorDecrypting: true },
    { waitingForKey: true },
  ]) {
    expect(await cache.seal(p.copy(override), lite)).toBeUndefined()
  }
  expect(await cache.seal(p, full())).toBeUndefined()
  expect(await cache.seal(p, lite.copy({ content: { ...lite.content, conflict_of: 'uuid' } }))).toBeUndefined()
})

it('keeps mixed batches ordered and emits full dirty notes even if optional cache persistence fails', async () => {
  const entry = await create().seal(p, lite)
  const second = encrypted('second')
  const third = encrypted('third').copy({ dirty: true })
  const decryptSplit = jest.fn(async (split) =>
    split.usesItemsKeyWithKeyLookup.items.map((row: EncryptedPayload) => full(row.uuid).copy({ dirty: row.dirty })),
  )
  const device = { cacheNotePreviews: jest.fn().mockRejectedValue(new Error('quota')) }
  const service = Object.assign(Object.create(SyncService.prototype), {
    device,
    identifier: 'workspace',
    options: { lazyDecryptEnabled: true },
    encryptionService: { ...key(), decryptSplit },
  })
  const results = await service.loadEncryptedBatch(
    [second, p, third],
    [second.ejected(), { ...p.ejected(), srnPreviewV1: entry!.preview }, third.ejected()],
  )
  expect(decryptSplit.mock.calls[0][0].usesItemsKeyWithKeyLookup.items).toEqual([second, third])
  expect(results.map((row: EncryptedPayload) => row.uuid)).toEqual(['second', 'first', 'third'])
  expect(results.map(isLitePayload)).toEqual([true, true, false])
  expect(results[2].content.text).toBe('private body')
  await service.previewWarmup.idle
  expect(device.cacheNotePreviews).toHaveBeenCalledTimes(1)
})

it('keeps peer updates and deletions delivered while decrypting a prefetched batch', async () => {
  const remove = jest.fn()
  const emitPayloads = jest.fn()
  let changed: (event: unknown) => void
  const service = Object.assign(Object.create(SyncService.prototype), {
    logger: { debug: jest.fn() },
    storageService: { isStorageContextCurrent: async () => true },
    payloadManager: {
      addObserver: (_: string, fn: typeof changed) => {
        changed = fn
        return remove
      },
      emitPayloads,
    },
    notifyEvent: jest.fn(),
    loadEncryptedBatch: async () => {
      changed({ changed: [full('edited')], inserted: [], discarded: [{ uuid: 'gone' }] })
      return [full('edited'), full('gone'), full('other')]
    },
  })
  service.drainDatabasePayloads = () => service.processPayloadBatch([])
  await service.loadDatabasePayloads()
  expect(emitPayloads.mock.calls[0][0].map((row: EncryptedPayload) => row.uuid)).toEqual(['other'])
  expect(remove).toHaveBeenCalledTimes(1)
})

it('cancels queued preview writes on lock', async () => {
  const device = { cacheNotePreviews: jest.fn() }
  const service = Object.assign(Object.create(SyncService.prototype), {
    device,
    identifier: 'workspace',
    options: { lazyDecryptEnabled: true },
    encryptionService: { ...key(), decryptSplit: async () => [full()] },
  })
  await service.loadEncryptedBatch([p], [p.ejected()])
  service.previewWarmup.cancel()
  await service.previewWarmup.idle
  expect(device.cacheNotePreviews).not.toHaveBeenCalled()
})
