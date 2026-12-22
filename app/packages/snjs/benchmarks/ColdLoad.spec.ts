import { NotePreviews, type NotePreviewWrite } from '@Lib/Services/Sync/NotePreviews'
import { SNApplication } from '@Lib/Application/Application'
import { SNLog } from '@Lib/Log'
import { ApiVersion } from '@standardrednotes/api'
import { ContentType } from '@standardnotes/domain-core'
import type { KeyedDecryptionSplit } from '@standardrednotes/encryption'
import {
  ApplicationIdentifier,
  DecryptedPayloadInterface,
  Environment,
  FullyFormedTransferPayload,
  ItemContent,
  NamespacedRootKeyInKeychain,
  NoteContent,
  Platform,
  SNNote,
  isLitePayload,
  TransferPayload,
} from '@standardrednotes/models'
import {
  AlertService,
  DatabaseKeysLoadChunkResponse,
  DatabaseLoadOptions,
  DeinitMode,
  DeinitSource,
  DeviceInterface,
  GetSortedPayloadsByPriority,
  namespacedKey,
  RawStorageKey,
  StorageKey,
} from '@standardrednotes/services'
import type { SNWebCrypto } from '@standardrednotes/sncrypto-web'
import { webcrypto } from 'node:crypto'
import { dirname, join } from 'node:path'

// In-memory storage adapted from FirstLaunchPersistence.spec.ts. The cold path
// uses the keyed web device contract and clones only the rows requested.
type Row = TransferPayload & { enc_item_key?: string; srnPreviewV1?: Uint8Array }

class InMemoryDevice implements DeviceInterface {
  environment = Environment.Web

  readonly rows = new Map<string, Row>()
  private readonly rawValues = new Map<string, string>()
  private readonly keychain = new Map<string, NamespacedRootKeyInKeychain>()
  private databaseExists = false

  deinit(): void {}

  async getRawStorageValue(key: string): Promise<string | undefined> {
    return this.rawValues.get(key)
  }

  async getJsonParsedRawStorageValue(key: string): Promise<unknown | undefined> {
    const value = this.rawValues.get(key)
    if (value == undefined) {
      return undefined
    }
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }

  async setRawStorageValue(key: string, value: string): Promise<void> {
    this.rawValues.set(key, value)
  }

  async removeRawStorageValue(key: string): Promise<void> {
    this.rawValues.delete(key)
  }

  async removeAllRawStorageValues(): Promise<void> {
    this.rawValues.clear()
  }

  async removeRawStorageValuesForIdentifier(identifier: ApplicationIdentifier): Promise<void> {
    this.rawValues.delete(namespacedKey(identifier, RawStorageKey.SnjsVersion))
    this.rawValues.delete(namespacedKey(identifier, RawStorageKey.StorageObject))
  }

  async openDatabase(): Promise<{ isNewDatabase?: boolean } | undefined> {
    const isNewDatabase = !this.databaseExists
    this.databaseExists = true
    return { isNewDatabase }
  }

  async getDatabaseLoadChunks(options: DatabaseLoadOptions): Promise<DatabaseKeysLoadChunkResponse> {
    const metadata = Array.from(this.rows.values(), ({ uuid, content_type, updated_at }) => ({
      uuid,
      content_type,
      updated_at,
    }))
    const sorted = GetSortedPayloadsByPriority(metadata, options)
    const chunk = (rows: typeof metadata) => ({ keys: rows.map((row) => row.uuid) })
    const remainingChunks = [chunk(sorted.contentTypePriorityPayloads)]
    for (let i = 0; i < sorted.remainingPayloads.length; i += options.batchSize) {
      remainingChunks.push(chunk(sorted.remainingPayloads.slice(i, i + options.batchSize)))
    }
    return {
      keys: {
        itemsKeys: chunk(sorted.itemsKeyPayloads),
        keySystemRootKeys: chunk(sorted.keySystemRootKeyPayloads),
        keySystemItemsKeys: chunk(sorted.keySystemItemsKeyPayloads),
        remainingChunks,
      },
      remainingChunksItemCount: sorted.contentTypePriorityPayloads.length + sorted.remainingPayloads.length,
    }
  }

  async cacheNotePreviews(identifier: string, entries: NotePreviewWrite[]): Promise<void> {
    if (identifier !== IDENTIFIER) throw Error('Unexpected database')
    for (const entry of entries) {
      const row = this.rows.get(entry.uuid)
      if (row && row.content === entry.content && row.enc_item_key === entry.enc_item_key) {
        row.srnPreviewV1 = structuredClone(entry.preview)
      }
    }
  }

  async clearAllDataFromDevice(): Promise<{ killsApplication: boolean }> {
    this.rows.clear()
    this.rawValues.clear()
    this.keychain.clear()
    return { killsApplication: false }
  }

  async getAllDatabaseEntries<T extends FullyFormedTransferPayload = FullyFormedTransferPayload>(): Promise<T[]> {
    return Array.from(this.rows.values()).map((row) => {
      const copy = structuredClone(row)
      if (copy.srnPreviewV1) copy.srnPreviewV1 = new Uint8Array(copy.srnPreviewV1)
      return copy as T
    })
  }

  async getDatabaseEntries<T extends FullyFormedTransferPayload = FullyFormedTransferPayload>(
    _identifier: ApplicationIdentifier,
    keys: string[],
  ): Promise<T[]> {
    return keys
      .map((key) => this.rows.get(key))
      .filter((row): row is Row => row !== undefined)
      .map((row) => {
        const copy = structuredClone(row)
        // Node's structuredClone can return typed arrays from outside Jest's VM.
        // IndexedDB returns the receiving realm's Uint8Array.
        if (copy.srnPreviewV1) copy.srnPreviewV1 = new Uint8Array(copy.srnPreviewV1)
        return copy as T
      })
  }

  async saveDatabaseEntry(payload: TransferPayload): Promise<void> {
    return this.saveDatabaseEntries([payload])
  }

  async saveDatabaseEntries(payloads: TransferPayload[]): Promise<void> {
    for (const payload of payloads) {
      this.rows.set(payload.uuid, structuredClone(payload))
    }
  }

  async removeDatabaseEntry(id: string): Promise<void> {
    this.rows.delete(id)
  }

  async removeAllDatabaseEntries(): Promise<void> {
    this.rows.clear()
  }

  async getNamespacedKeychainValue(
    identifier: ApplicationIdentifier,
  ): Promise<NamespacedRootKeyInKeychain | undefined> {
    return this.keychain.get(identifier)
  }

  async setNamespacedKeychainValue(
    value: NamespacedRootKeyInKeychain,
    identifier: ApplicationIdentifier,
  ): Promise<void> {
    this.keychain.set(identifier, value)
  }

  async clearNamespacedKeychainValue(identifier: ApplicationIdentifier): Promise<void> {
    this.keychain.delete(identifier)
  }

  async clearRawKeychainValue(): Promise<void> {
    this.keychain.clear()
  }

  openUrl(): void {}

  async performSoftReset(): Promise<void> {}

  async performHardReset(): Promise<void> {}

  isDeviceDestroyed(): boolean {
    return false
  }
}

class SilentAlerts extends AlertService {
  async confirm(): Promise<boolean> {
    return true
  }

  async confirmV2(): Promise<boolean> {
    return true
  }

  async alert(): Promise<void> {}

  async alertV2(): Promise<void> {}

  blockingDialog(): () => void {
    return () => undefined
  }
}

/**
 * The real crypto, taken from the bundle the package ships: its ESM entry point cannot be required
 * here. The bundle is UMD and reaches for a browser's `self`, and needs SubtleCrypto, which jsdom
 * does not have and Node does not make a global in every jest environment - so both are installed
 * rather than letting a missing global turn these into tests that are skipped.
 */
const createRealCrypto = (): SNWebCrypto => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
  }
  Object.assign(globalThis, { self: globalThis })
  const bundle = join(
    dirname(require.resolve('@standardrednotes/sncrypto-web/package.json')),
    'dist',
    'sncrypto-web.js',
  )
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { SNWebCrypto: RealCrypto } = require(bundle) as { SNWebCrypto: new () => SNWebCrypto }
  return new RealCrypto()
}

const IDENTIFIER = 'cold-load-benchmark'
const count = Number(process.env.NOTES ?? 1000)
const bytes = Number(process.env.BODY_BYTES ?? 4096)
const runs = Number(process.env.RUNS ?? 3)
const body = (i: number) => ('body-' + i + ' ').padEnd(bytes, 'x')

function application(device: InMemoryDevice) {
  return new SNApplication({
    environment: Environment.Web,
    platform: Platform.LinuxWeb,
    deviceInterface: device,
    crypto: createRealCrypto(),
    alertService: new SilentAlerts(),
    identifier: IDENTIFIER,
    defaultHost: 'http://127.0.0.1:9',
    appVersion: '1.0.0',
    apiVersion: ApiVersion.v1,
    lazyDecryptEnabled: true,
    loadBatchSize: 5000,
  })
}

async function start(app: SNApplication) {
  await app.prepareForLaunch({ receiveChallenge: () => undefined })
  await app.launch(true)
}

async function seed(device: InMemoryDevice) {
  const app = application(device)
  try {
    await start(app)
    const notes = Array.from({ length: count }, (_, i) =>
      app.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
        title: 'Note ' + i,
        text: body(i),
        references: [],
      }),
    )
    await app.storage.savePayloads(notes.map((note) => note.payload))
    await app.sync.sync({ sourceDescription: 'benchmark seed' })
    if (process.env.BENCH_ACTIVE_SESSION === '1') {
      await app.storage.setValueAndAwaitPersist(StorageKey.ProtectionExpirey, Date.now() + 120_000)
    }
    return notes.map((n) => n.uuid)
  } finally {
    app.deinit(DeinitMode.Soft, DeinitSource.SignOut)
  }
}

type Phase = 'baseline' | 'populate' | 'reuse' | 'fallback'
async function measure(device: InMemoryDevice, ids: string[], phase: Phase, run: number) {
  let hits = 0
  const read = NotePreviews.prototype.read
  const app = application(device)
  let loadMs = 0,
    decryptMs = 0,
    decrypted = 0
  const decrypt = app.encryption.decryptSplit.bind(app.encryption)
  const load = app.sync.loadDatabasePayloads.bind(app.sync)
  app.sync.loadDatabasePayloads = async () => {
    NotePreviews.prototype.read = async function (payload) {
      const result = await read.call(this, payload)
      if (result && payload.content_type === ContentType.TYPES.Note) hits++
      return result
    }
    const begin = performance.now()
    app.encryption.decryptSplit = async <C extends ItemContent, P extends DecryptedPayloadInterface<C>>(
      split: KeyedDecryptionSplit,
    ) => {
      const start = performance.now()
      const result = await decrypt<C, P>(split)
      decryptMs += performance.now() - start
      decrypted += result.filter((item) => item.content_type === ContentType.TYPES.Note).length
      return result
    }
    try {
      await load()
    } finally {
      app.encryption.decryptSplit = decrypt
      NotePreviews.prototype.read = read
    }
    loadMs = performance.now() - begin
  }
  try {
    const previews = ids.filter((id) => device.rows.get(id)?.srnPreviewV1?.length).length
    const begin = performance.now()
    await start(app)
    const launchMs = performance.now() - begin
    // Warmup may overlap launch. Only the remaining wait belongs to this interval.
    const warmup = (app.sync as unknown as { previewWarmup?: { idle: Promise<void> } }).previewWarmup
    await warmup?.idle
    const readyMs = performance.now() - begin
    const warmupMs = readyMs - launchMs
    const cached = ids.filter((id) => device.rows.get(id)?.srnPreviewV1?.length).length
    const hitRate = hits / count
    console.log(
      JSON.stringify({
        phase,
        run,
        count,
        bytes,
        previews,
        cached,
        hits,
        hitRate,
        decrypted,
        loadMs,
        decryptMs,
        launchMs,
        activeSession: process.env.BENCH_ACTIVE_SESSION === '1',
        asyncWarmup: !!warmup,
        warmupMs,
        readyMs,
      }),
    )
    if (phase === 'baseline') expect(cached).toBe(0)
    expect(hits).toBe(phase === 'fallback' ? previews - 1 : previews)
    expect(decrypted).toBe(count - hits)
    expect(loadMs).toBeGreaterThan(0)
    expect(app.items.getItems(ContentType.TYPES.Note)).toHaveLength(count)
    for (const [i, id] of ids.entries()) {
      const note = app.items.findItem<SNNote>(id)
      if (!note || note.title !== 'Note ' + i || !isLitePayload(note.payload))
        throw Error('Missing or non-lite note ' + i)
    }
    for (const i of [0, Math.floor(count / 2), count - 1]) {
      const full = await app.sync.getFullContentPayload(ids[i])
      expect((full?.content as NoteContent).text).toBe(body(i))
    }
    return { loadMs, launchMs, warmupMs, readyMs, hits, cached }
  } finally {
    app.deinit(DeinitMode.Soft, DeinitSource.SignOut)
  }
}

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

it('loads real V004 notes in fresh applications', async () => {
  for (const value of [count, bytes, runs]) {
    if (!Number.isSafeInteger(value) || value < 1) throw Error('NOTES, BODY_BYTES and RUNS must be positive integers')
  }
  if (bytes < 1024) throw Error('Use BODY_BYTES >= 1024 so previews are smaller than note ciphertext')
  const device = new InMemoryDevice()
  const { onLog, onError } = SNLog
  const fetch = globalThis.fetch
  try {
    SNLog.onLog = () => undefined
    SNLog.onError = () => undefined
    globalThis.fetch = async () => {
      throw new TypeError('Offline benchmark')
    }
    const ids = await seed(device)
    for (const id of ids) {
      const row = device.rows.get(id)
      if (
        typeof row?.content !== 'string' ||
        !row.content.startsWith('004:') ||
        row.dirty ||
        row.shared_vault_uuid ||
        row.key_system_identifier
      )
        throw Error('Expected clean unshared protocol 004 note')
    }
    // Hide the optional device capability to run the unchanged full-decrypt branch.
    Object.defineProperty(device, 'cacheNotePreviews', { value: undefined, configurable: true })
    const series = async (phase: Exclude<Phase, 'fallback'>) => {
      const samples = []
      for (let run = 1; run <= runs; run++) {
        if (phase === 'populate') {
          for (const row of device.rows.values()) {
            delete row.srnPreviewV1
          }
        }
        samples.push(await measure(device, ids, phase, run))
      }
      return {
        loadMs: median(samples.map((s) => s.loadMs)),
        launchMs: median(samples.map((s) => s.launchMs)),
        warmupMs: median(samples.map((s) => s.warmupMs)),
        readyMs: median(samples.map((s) => s.readyMs)),
        hits: samples.map((s) => s.hits),
        cached: samples.map((s) => s.cached),
      }
    }
    const baseline = await series('baseline')
    Reflect.deleteProperty(device, 'cacheNotePreviews')
    const populate = await series('populate')
    const reuse = await series('reuse')
    console.log(JSON.stringify({ baseline, populate, reuse, speedup: baseline.loadMs / reuse.loadMs }))
    // Print every sample before failing if startup cancelled background work.
    expect(populate.cached).toEqual(Array(runs).fill(count))
    expect(reuse.hits).toEqual(Array(runs).fill(count))
    // Damage one sidecar and require one full decryption with all other hits intact.
    const preview = device.rows.get(ids[0])?.srnPreviewV1
    if (!preview) throw Error('No preview to corrupt')
    preview[preview.length - 1] ^= 1
    await measure(device, ids, 'fallback', 1)
  } finally {
    SNLog.onLog = onLog
    SNLog.onError = onError
    globalThis.fetch = fetch
  }
}, 300000)
