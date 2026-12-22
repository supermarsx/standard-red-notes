import {
  SNApplication,
  ApplicationIdentifier,
  Environment,
  RawKeychainValue,
  TransferPayload,
  NamespacedRootKeyInKeychain,
  WebOrDesktopDeviceInterface,
  Platform,
  FullyFormedTransferPayload,
  DatabaseLoadOptions,
  GetSortedPayloadsByPriority,
  DatabaseKeysLoadChunk,
  DatabaseKeysLoadChunkResponse,
  ApplicationInterface,
  namespacedKey,
  RawStorageKey,
} from '@standardrednotes/snjs'
import { Database, DatabaseCrossTabHooks, type DatabaseAlertFormatter, type DatabaseAlertPresenter } from '../Database'
import { ownStorageKeysIn } from './OwnedStorageKeys'
import { boundedPriorities } from '@/Services/WorkspaceStartup/launchPriority'

const KEYCHAIN_MUTATION_LOCK = 'standard-red-notes-keychain-mutation'
const KEYCHAIN_MUTATION_LOCK_UNAVAILABLE =
  'Secure keychain mutation requires the Web Locks API; refusing an unserialized keychain write.'

export abstract class WebOrDesktopDevice implements WebOrDesktopDeviceInterface {
  platform?: Platform

  constructor(public appVersion: string) {}

  private databases: Database[] = []
  private formatDatabaseAlert?: DatabaseAlertFormatter
  private presentDatabaseAlert?: DatabaseAlertPresenter

  abstract environment: Environment

  setDatabaseAlertPresentation(format: DatabaseAlertFormatter, present: DatabaseAlertPresenter): void {
    this.formatDatabaseAlert = format
    this.presentDatabaseAlert = present
  }

  setApplication(application: SNApplication): void {
    const present = this.presentDatabaseAlert ?? ((message) => application.alerts.alert(message()))
    const database = new Database(application.identifier, present, this.formatDatabaseAlert)

    this.databases.push(database)
  }

  /**
   * Standard Red Notes: wire cross-tab coordination hooks into the per-identifier
   * Database (save-broadcast + keychain-lock write veto). Called from the web bootstrap
   * (WebApplication) which holds the CrossTabCoordinator(s); the base device just forwards
   * the hooks to the matching Database so the low-level store stays snjs-free.
   */
  setDatabaseCrossTabHooks(identifier: ApplicationIdentifier, hooks: DatabaseCrossTabHooks): void {
    const database = this.databaseForIdentifier(identifier)
    if (database) {
      database.setCrossTabHooks(hooks)
    }
  }

  observeDatabaseReadIssues(identifier: ApplicationIdentifier, listener: Parameters<Database['observeReadIssues']>[0]) {
    this.databaseForIdentifier(identifier).observeReadIssues(listener)
  }

  removeApplication(application: ApplicationInterface): void {
    const database = this.databaseForIdentifier(application.identifier)

    if (database) {
      database.deinit()
      this.databases = this.databases.filter((db) => db !== database)
    }
  }

  deinit() {
    for (const database of this.databases) {
      database.deinit()
    }

    this.databases = []
  }

  public async getJsonParsedRawStorageValue(key: string): Promise<unknown | undefined> {
    const value = await this.getRawStorageValue(key)
    if (value == undefined) {
      return undefined
    }

    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }

  private databaseForIdentifier(identifier: ApplicationIdentifier) {
    return this.databases.find((database) => database.databaseName === identifier) as Database
  }

  async clearAllDataFromDevice(workspaceIdentifiers: ApplicationIdentifier[]): Promise<{ killsApplication: boolean }> {
    await this.withKeychainMutationLock(async () => {
      await this.clearRawKeychainValue()
      await this.removeAllRawStorageValues(workspaceIdentifiers)
    })

    await Database.deleteAll(workspaceIdentifiers, this.formatDatabaseAlert)

    return { killsApplication: false }
  }

  async getRawStorageValue(key: string): Promise<string | undefined> {
    const result = localStorage.getItem(key)

    if (result == undefined) {
      return undefined
    }

    return result
  }

  async setRawStorageValue(key: string, value: string) {
    localStorage.setItem(key, value)
  }

  async removeRawStorageValue(key: string) {
    localStorage.removeItem(key)
  }

  /**
   * Remove every raw storage value THIS APPLICATION owns.
   *
   * This was `localStorage.clear()`. localStorage is per-ORIGIN, not per-application, so on
   * a shared origin a last-workspace sign-out erased every other application's localStorage
   * too — the same defect `Database.deleteAll` had for IndexedDB, in a different storage
   * area. The sweep is now scoped to this app's own naming schemes (see OwnedStorageKeys).
   *
   * MULTI-WORKSPACE RULE. `workspaceIdentifiers` is the caller's authoritative list and is
   * ADDITIVE, never restrictive: its namespaced raw keys go whatever the identifier's shape,
   * on top of everything the naming schemes match. Taking "every key this app owns" is the
   * right scope here because the only caller is clearAllDataFromDevice, which
   * ApplicationGroup.onApplicationDeinit invokes ONLY when no workspace survives — either
   * the last descriptor was just removed (`descriptors.length === 0`, which is also why the
   * list it passes is then EMPTY and the naming-scheme sweep is the only thing doing any
   * work) or DeinitSource.SignOutAll is destroying all of them. Signing out of ONE workspace
   * while siblings remain never reaches here: that path is
   * DiskStorageService.setPersistencePolicy -> removeRawStorageValuesForIdentifier, which
   * touches only that one identifier's namespaced keys. A surviving sibling's keys are
   * therefore unreachable from either path.
   */
  async removeAllRawStorageValues(workspaceIdentifiers: ApplicationIdentifier[] = []) {
    for (const key of ownStorageKeysIn(localStorage, workspaceIdentifiers)) {
      localStorage.removeItem(key)
    }
  }

  async removeRawStorageValuesForIdentifier(identifier: ApplicationIdentifier) {
    await this.removeRawStorageValue(namespacedKey(identifier, RawStorageKey.SnjsVersion))
    await this.removeRawStorageValue(namespacedKey(identifier, RawStorageKey.StorageObject))
  }

  async openDatabase(identifier: ApplicationIdentifier) {
    this.databaseForIdentifier(identifier).unlock()
    return new Promise((resolve, reject) => {
      this.databaseForIdentifier(identifier)
        .openDatabase(() => {
          resolve({ isNewDatabase: true })
        })
        .then(() => {
          resolve({ isNewDatabase: false })
        })
        .catch((error) => {
          reject(error)
        })
    }) as Promise<{ isNewDatabase?: boolean } | undefined>
  }

  async getDatabaseLoadChunks(
    options: DatabaseLoadOptions,
    identifier: string,
  ): Promise<DatabaseKeysLoadChunkResponse> {
    /**
     * COLD-LOAD STREAMING (large-vault OOM fix): previously this read the ENTIRE
     * IndexedDB into one in-memory array (getAllDatabaseEntries -> getAllPayloads)
     * before chunking, so a 50GB vault OOM'd the tab before any decrypt ran. We now
     * read only lightweight metadata (uuid/content_type/updated_at) to sort+chunk by
     * priority, and return KEYS (uuids) per chunk. SyncService then fetches each
     * chunk's actual ciphertext on demand via getDatabaseEntries right before it
     * decrypts+strips+discards that batch, so peak raw-ciphertext memory is ~one
     * batch instead of the whole corpus. The IndexedDB store keyPath is 'uuid', so
     * the entry key is simply the uuid.
     */
    const metadata = await this.databaseForIdentifier(identifier).getAllMetadata()
    const uuidPriority = boundedPriorities(Array.isArray(options.uuidPriority) ? options.uuidPriority : [])

    const {
      itemsKeyPayloads,
      keySystemRootKeyPayloads,
      keySystemItemsKeyPayloads,
      contentTypePriorityPayloads,
      remainingPayloads,
    } = GetSortedPayloadsByPriority(metadata, { ...options, uuidPriority })

    const itemsKeysChunk: DatabaseKeysLoadChunk = {
      keys: itemsKeyPayloads.map((item) => item.uuid),
    }

    const keySystemRootKeysChunk: DatabaseKeysLoadChunk = {
      keys: keySystemRootKeyPayloads.map((item) => item.uuid),
    }

    const keySystemItemsKeysChunk: DatabaseKeysLoadChunk = {
      keys: keySystemItemsKeyPayloads.map((item) => item.uuid),
    }

    const contentTypePriorityChunk: DatabaseKeysLoadChunk = {
      keys: contentTypePriorityPayloads.map((item) => item.uuid),
    }

    const remainingKeys = remainingPayloads.map((item) => item.uuid)

    const remainingKeysChunks: DatabaseKeysLoadChunk[] = []
    // The sorter puts matching UUIDs first. Emit them after required metadata
    // without waiting for the rest of a full web decryption batch.
    const priority = new Set(uuidPriority)
    let firstRegular = 0
    while (firstRegular < remainingKeys.length && priority.has(remainingKeys[firstRegular])) {
      firstRegular++
    }
    for (let i = 0; i < firstRegular; i += options.batchSize) {
      remainingKeysChunks.push({ keys: remainingKeys.slice(i, Math.min(firstRegular, i + options.batchSize)) })
    }
    for (let i = firstRegular; i < remainingKeys.length; i += options.batchSize) {
      remainingKeysChunks.push({
        keys: remainingKeys.slice(i, i + options.batchSize),
      })
    }

    const result: DatabaseKeysLoadChunkResponse = {
      keys: {
        itemsKeys: itemsKeysChunk,
        keySystemRootKeys: keySystemRootKeysChunk,
        keySystemItemsKeys: keySystemItemsKeysChunk,
        remainingChunks: [contentTypePriorityChunk, ...remainingKeysChunks],
      },
      remainingChunksItemCount: contentTypePriorityPayloads.length + remainingPayloads.length,
    }

    return result
  }

  cacheNotePreviews(identifier: string, entries: Parameters<Database['cacheNotePreviews']>[0]) {
    return this.databaseForIdentifier(identifier).cacheNotePreviews(entries)
  }

  async getAllDatabaseEntries(identifier: ApplicationIdentifier) {
    return this.databaseForIdentifier(identifier).getAllPayloads()
  }

  getDatabaseEntries<T extends FullyFormedTransferPayload = FullyFormedTransferPayload>(
    identifier: string,
    keys: string[],
  ): Promise<T[]> {
    return this.databaseForIdentifier(identifier).getPayloadsForKeys(keys)
  }

  async saveDatabaseEntry(payload: TransferPayload, identifier: ApplicationIdentifier) {
    return this.databaseForIdentifier(identifier).savePayload(payload)
  }

  async saveDatabaseEntries(payloads: TransferPayload[], identifier: ApplicationIdentifier) {
    return this.databaseForIdentifier(identifier).savePayloads(payloads)
  }

  async removeDatabaseEntry(id: string, identifier: ApplicationIdentifier) {
    return this.databaseForIdentifier(identifier).deletePayload(id)
  }

  async removeAllDatabaseEntries(identifier: ApplicationIdentifier) {
    return this.databaseForIdentifier(identifier).clearAllPayloads()
  }

  async getNamespacedKeychainValue(identifier: ApplicationIdentifier) {
    const keychain = await this.getKeychainValue()

    if (!keychain) {
      return
    }

    return keychain[identifier]
  }

  async setNamespacedKeychainValue(value: NamespacedRootKeyInKeychain, identifier: ApplicationIdentifier) {
    return this.withKeychainMutationLock(async () => {
      let keychain = await this.getKeychainValue()

      if (!keychain) {
        keychain = {}
      }

      return this.setKeychainValue({
        ...keychain,
        [identifier]: value,
      })
    })
  }

  async clearNamespacedKeychainValue(identifier: ApplicationIdentifier) {
    return this.withKeychainMutationLock(async () => {
      const keychain = await this.getKeychainValue()
      if (!keychain) {
        return
      }

      delete keychain[identifier]

      return this.setKeychainValue(keychain)
    })
  }

  setRawKeychainValue(value: unknown): Promise<void> {
    return this.withKeychainMutationLock(() => this.setKeychainValue(value))
  }

  /**
   * Serialize keychain read-modify-write sequences across windows/tabs. Without
   * this, two workspaces can both read the same blob and each replace it with a
   * different update, silently discarding whichever write lands first.
   *
   * Web Locks is shared by same-origin browsing contexts (including desktop
   * renderer windows). Runtimes without that guarantee must refuse the
   * mutation: proceeding would silently reintroduce the lost-update race this
   * lock exists to prevent.
   */
  protected async withKeychainMutationLock<T>(operation: () => Promise<T>): Promise<T> {
    const lockManager = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!lockManager || typeof lockManager.request !== 'function') {
      throw new Error(KEYCHAIN_MUTATION_LOCK_UNAVAILABLE)
    }

    return lockManager.request(KEYCHAIN_MUTATION_LOCK, { mode: 'exclusive' }, operation)
  }

  openUrl(url: string) {
    const win = window.open(url, '_blank')
    if (win) {
      win.focus()
    }
  }

  abstract getKeychainValue(): Promise<RawKeychainValue>

  abstract setKeychainValue(value: unknown): Promise<void>

  abstract clearRawKeychainValue(): Promise<void>

  abstract isDeviceDestroyed(): boolean

  abstract performHardReset(): Promise<void>

  async performSoftReset(): Promise<void> {
    window.location.reload()
  }
}
