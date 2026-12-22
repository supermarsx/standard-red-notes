/* eslint-disable @typescript-eslint/no-explicit-any */
import { isString, uniqueArray } from '@standardrednotes/snjs'
import englishErrors from '../Internationalization/Resources/en/errors'
import { reportLocalStorageHealth } from '../Utils/LocalStorageHealthEvents'

export type ItemDatabaseStallOperation =
  'open' | 'getAllPayloads' | 'getAllMetadata' | 'getPayloadsForKeys' | 'getAllKeys'
export type ItemDatabaseReadRetryCode = 'AbortError' | 'InvalidStateError' | 'UnknownError'
export type DatabaseAlertFormatter = (
  key: keyof typeof englishErrors,
  values: Record<string, string>,
) => string | undefined
export type DatabaseAlertPresenter = (message: () => string) => Promise<void>

const STORE_NAME = 'items'
const LOAD_METADATA = 'loadMetadata'
type LoadMetadata = { uuid: string; content_type: string; updated_at: Date }

function projectMetadata({ uuid, content_type, updated_at }: LoadMetadata): LoadMetadata {
  return { uuid, content_type, updated_at }
}

function itemStores(db: IDBDatabase): string | string[] {
  return db.objectStoreNames?.contains(LOAD_METADATA) ? [STORE_NAME, LOAD_METADATA] : STORE_NAME
}

function metadataStore(tx: IDBTransaction): IDBObjectStore | undefined {
  return tx.objectStoreNames?.contains(LOAD_METADATA) ? tx.objectStore(LOAD_METADATA) : undefined
}
const READ_WRITE = 'readwrite'

const QUOTE_EXCEEDED_ERROR = 'QuotaExceededError'
const ITEM_DATABASE_STALL_MS = 15_000

class ItemDatabaseStalledError extends Error {
  constructor(operation: ItemDatabaseStallOperation) {
    super(`IndexedDB items ${operation} stopped responding`)
    this.name = 'ItemDatabaseStalledError'
  }
}

function retryableReadError(error: unknown): ItemDatabaseReadRetryCode | undefined {
  if (!error || typeof error !== 'object' || !('name' in error)) {
    return undefined
  }
  const { name } = error
  return name === 'AbortError' || name === 'InvalidStateError' || name === 'UnknownError' ? name : undefined
}

/**
 * Standard Red Notes: cross-tab hooks injected into the Database so the low-level store
 * participates in coordination WITHOUT depending on snjs services. `emitSaved` broadcasts
 * the uuids just written (so peers invalidate+reload them), and `isWriteBlocked` lets the
 * keychain-lock veto writes — once another tab rotated/cleared the keychain, persisting
 * ciphertext encrypted under our stale in-memory key would be permanently undecryptable,
 * so we refuse the write entirely.
 */
export interface DatabaseCrossTabHooks {
  emitSaved?: (uuids: string[]) => void
  isWriteBlocked?: () => boolean
}

export class Database {
  private locked = true
  private previewCapacity?: Promise<boolean>
  private db?: IDBDatabase
  private newDatabasePending = false
  private crossTabHooks?: DatabaseCrossTabHooks
  private onReadIssue?: (operation: ItemDatabaseStallOperation, retryCode?: ItemDatabaseReadRetryCode) => void

  constructor(
    public databaseName: string,
    private presentAlert?: DatabaseAlertPresenter,
    private formatAlert?: DatabaseAlertFormatter,
  ) {}

  /**
   * Standard Red Notes: wire cross-tab coordination. Called from
   * WebOrDesktopDevice.setApplication so each per-identifier Database can broadcast its
   * saves and consult the keychain lock.
   */
  public setCrossTabHooks(hooks: DatabaseCrossTabHooks): void {
    this.crossTabHooks = hooks
  }

  public observeReadIssues(listener: NonNullable<Database['onReadIssue']>): void {
    this.onReadIssue = listener
  }

  public deinit(): void {
    this.presentAlert = undefined
    this.db = undefined
    this.crossTabHooks = undefined
    this.onReadIssue = undefined
  }

  /**
   * Relinquishes the lock and allows db operations to proceed
   */
  public unlock(): void {
    this.locked = false
  }

  static async getAllDatabaseNames(): Promise<string[] | undefined> {
    if (!window.indexedDB.databases) {
      return undefined
    }

    const rawDatabases = await window.indexedDB.databases()
    return rawDatabases.map((db) => db.name).filter((name) => name && name.length > 0) as string[]
  }

  /**
   * The database name of Standard Notes web/desktop before workspaces existed, still used by
   * the first workspace of every install (ApplicationGroup.createNewDescriptorRecord).
   */
  private static readonly LEGACY_DATABASE_NAME = 'standardnotes'

  /**
   * Every workspace created since then is named by its ApplicationIdentifier, which is a
   * canonical 8-4-4-4-12 uuid from ApplicationGroup.createNewApplicationDescriptor
   * (UuidGenerator.GenerateUuid). Version-agnostic on purpose: the installed generator emits
   * uuid v7 while the platform-crypto fallback and older installs emit v4.
   */
  private static readonly WORKSPACE_DATABASE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  /**
   * Whether an IndexedDB database on this origin belongs to THIS application, by its own
   * naming scheme. Used to scope the orphan sweep in deleteAll.
   */
  public static isOwnDatabaseName(name: string): boolean {
    return name === Database.LEGACY_DATABASE_NAME || Database.WORKSPACE_DATABASE_NAME.test(name)
  }

  static async deleteAll(databaseNames: string[], formatAlert?: DatabaseAlertFormatter): Promise<void> {
    /**
     * `databaseNames` is the caller's authoritative list (the workspace identifiers from
     * ApplicationGroup), so it is deleted as given. The union with indexedDB.databases() is
     * only an ORPHAN SWEEP, for workspace databases whose descriptor was already lost.
     *
     * It MUST be scoped to this application's own naming scheme. indexedDB.databases() is
     * per-ORIGIN, not per-app: on a shared origin (a reverse proxy serving this app under a
     * path alongside something else, or any other page on the same host) an unscoped union
     * reached every database the origin hosts and deleted them all — unrelated applications'
     * data destroyed by this app's "remove all local data". It also swept
     * 'srn-device-keychain-key', which is not an items database and is already handled
     * properly by clearRawKeychainValue -> deleteDeviceKey.
     */
    if (window.indexedDB.databases != undefined) {
      const idbNames = await this.getAllDatabaseNames()

      if (idbNames) {
        databaseNames = uniqueArray([...idbNames.filter((name) => Database.isOwnDatabaseName(name)), ...databaseNames])
      }
    }

    for (const name of databaseNames) {
      const db = new Database(name, undefined, formatAlert)

      await db.clearAllPayloads()

      db.deinit()
    }
  }

  /**
   * Opens the database natively, or returns the existing database object if already opened.
   * @param onNewDatabase - Callback to invoke when a database has been created
   * as part of the open process. This can happen on new application sessions, or if the
   * browser deleted the database without the user being aware.
   */
  public async openDatabase(onNewDatabase?: () => void): Promise<IDBDatabase | undefined> {
    if (this.locked) {
      throw Error('Attempting to open locked database')
    }
    let db = this.db
    if (!db) {
      try {
        db = await this.openDatabaseConnection()
      } catch (error) {
        if (!(error instanceof ItemDatabaseStalledError)) {
          throw error
        }
        db = this.db ?? (await this.openDatabaseConnection())
      }
    }
    if (this.newDatabasePending && onNewDatabase) {
      this.newDatabasePending = false
      onNewDatabase()
    }
    return db
  }

  private openDatabaseConnection(): Promise<IDBDatabase> {
    const request = window.indexedDB.open(this.databaseName, 2)
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = () => {
        settled = true
        clearTimeout(timeout)
      }
      const fail = (error: Error) => {
        finish()
        reject(error)
      }
      const timeout = setTimeout(() => {
        fail(new ItemDatabaseStalledError('open'))
        this.onReadIssue?.('open')
        try {
          request.transaction?.abort()
        } catch {
          // The upgrade may already have completed.
        }
      }, ITEM_DATABASE_STALL_MS)

      request.onerror = (event) => {
        if (settled) {
          return
        }
        const target = event.target as any
        if ((target.error ?? request.error)?.name === QUOTE_EXCEEDED_ERROR) {
          reportLocalStorageHealth('quota-exceeded', 'items')
        } else if (target.errorCode) {
          this.showAlert('databaseOpenIssue', { code: String(target.errorCode) })
        } else {
          this.showAlert('databaseOpenFailed')
        }
        fail(Object.assign(new Error('Unable to open db'), { name: request.error?.name ?? 'Error' }))
      }
      request.onblocked = (_event) => {
        if (!settled) {
          fail(Object.assign(new Error('IndexedDB open request blocked'), { name: 'IndexedDBBlocked' }))
        }
      }
      request.onsuccess = (event) => {
        const target = event.target as IDBOpenDBRequest
        const db = target.result
        if (settled) {
          db.close()
          return
        }
        finish()
        /**
         * MULTI-TAB: another tab deleting or upgrading this database closes our handle.
         * Forgetting the cached reference is the load-bearing half — without it
         * openDatabase() keeps returning a CLOSED handle and every later read and write
         * throws InvalidStateError for the rest of the page's life, which reads as "the
         * local database stopped working" rather than "re-open it".
         */
        const forget = () => {
          if (this.db === db) {
            this.db = undefined
          }
        }
        db.onversionchange = () => {
          db.close()
          forget()
        }
        db.onclose = forget
        db.onerror = (errorEvent) => {
          const target = errorEvent?.target as any
          throw Error('Database error: ' + target.errorCode)
        }
        this.db = db
        resolve(db)
      }
      request.onupgradeneeded = (event) => {
        const target = event.target as IDBOpenDBRequest
        if (settled) {
          target.transaction?.abort()
          return
        }
        const db = target.result
        db.onversionchange = () => {
          db.close()
        }
        // Never rebuild the items store or signal a new account during an upgrade.
        // Backfill outside the versionchange transaction, under the read watchdog.
        db.createObjectStore(LOAD_METADATA, { keyPath: 'uuid' })
        if (event.oldVersion !== 0) {
          return
        }
        const objectStore = db.createObjectStore(STORE_NAME, {
          keyPath: 'uuid',
        })
        objectStore.createIndex('uuid', 'uuid', { unique: true })
        objectStore.transaction.oncomplete = () => {
          this.newDatabasePending = true
        }
      }
    })
  }

  /**
   * Reject a read whose transaction failed or was aborted. Without this a read promise
   * NEVER settles when the transaction dies mid-cursor (the database deleted by a peer
   * tab, a storage error), and the awaiting caller — SyncService.loadDatabasePayloads —
   * hangs forever with an empty, still-"loading" item list. A rejection is handled: the
   * loader isolates the failed chunk and its completeness check reports the shortfall.
   */
  private async readItems<T>(
    label: ItemDatabaseStallOperation,
    read: (
      store: IDBObjectStore,
      resolve: (value: T) => void,
      reject: (error: unknown) => void,
      progress: () => void,
      metadata?: IDBObjectStore,
    ) => void,
    projection?: 'read' | 'populate',
  ): Promise<T> {
    const attempt = async (db: IDBDatabase) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const transaction = projection
          ? db.transaction(itemStores(db), projection === 'populate' ? READ_WRITE : 'readonly')
          : db.transaction(STORE_NAME)
        return await new Promise<T>((resolve, reject) => {
          let lastProgress = Date.now()
          const progress = () => {
            lastProgress = Date.now()
          }
          const checkForStall = () => {
            const remaining = ITEM_DATABASE_STALL_MS - (Date.now() - lastProgress)
            if (remaining > 0) {
              timer = setTimeout(checkForStall, remaining)
              return
            }
            reject(new ItemDatabaseStalledError(label))
            this.onReadIssue?.(label)
            try {
              transaction.abort()
            } catch {
              // A finished or disconnected transaction cannot be aborted.
            }
          }
          const fail = (event: Event) => {
            const target = event.target as IDBRequest | null
            reject(
              target?.error ??
                transaction.error ??
                (event.type === 'abort'
                  ? new DOMException('IndexedDB read aborted', 'AbortError')
                  : new Error(`IndexedDB ${label} transaction failed`)),
            )
          }
          transaction.onerror = fail
          transaction.onabort = fail
          timer = setTimeout(checkForStall, ITEM_DATABASE_STALL_MS)
          read(transaction.objectStore(STORE_NAME), resolve, reject, progress, projection && metadataStore(transaction))
        })
      } catch (error) {
        if ((error instanceof ItemDatabaseStalledError || retryableReadError(error)) && this.db === db) {
          this.db = undefined
          db.close()
        }
        throw error
      } finally {
        clearTimeout(timer)
      }
    }

    const db = (await this.openDatabase()) as IDBDatabase
    try {
      return await attempt(db)
    } catch (error) {
      const retryCode = retryableReadError(error)
      if ((!retryCode && !(error instanceof ItemDatabaseStalledError)) || this.crossTabHooks?.isWriteBlocked?.()) {
        throw error
      }
      if (retryCode) {
        this.onReadIssue?.(label, retryCode)
      }
      const reopened = (await this.openDatabase()) as IDBDatabase
      // If the original database vanished, a newly opened empty database is not a successful retry.
      if (this.newDatabasePending) {
        throw error
      }
      return attempt(reopened)
    }
  }

  public async getAllPayloads(): Promise<any[]> {
    return this.readItems('getAllPayloads', (objectStore, resolve, reject, progress) => {
      const payloads: any = []
      const cursorRequest = objectStore.openCursor()
      cursorRequest.onerror = () => {
        reject(cursorRequest.error ?? new Error('IndexedDB getAllPayloads cursor failed'))
      }
      cursorRequest.onsuccess = (event) => {
        const target = event.target as any
        const cursor = target.result
        if (cursor) {
          progress()
          payloads.push(cursor.value)
          cursor.continue()
        } else {
          resolve(payloads)
        }
      }
    })
  }

  public async getAllMetadata(): Promise<LoadMetadata[]> {
    const db = await this.openDatabase()
    if (!db?.objectStoreNames?.contains(LOAD_METADATA)) {
      return this.scanMetadata(false)
    }
    // Both stores change atomically. Before the first complete backfill the projection
    // can only be a subset of items. Check completeness in the same snapshot as getAll.
    const cached = await this.readItems<LoadMetadata[] | undefined>(
      'getAllMetadata',
      (items, resolve, _, progress, index) => {
        if (!index) {
          resolve(undefined)
          return
        }
        const count = items.count()
        const rows = index.getAll()
        rows.onsuccess = () => {
          progress()
          resolve(count.result === rows.result.length ? rows.result : undefined)
        }
      },
      'read',
    )
    if (cached) {
      return cached.filter((row) => isString(row.content_type) && row.content_type.length > 0)
    }
    if (!this.crossTabHooks?.isWriteBlocked?.()) {
      try {
        return await this.scanMetadata(true)
      } catch {
        // A failed optional backfill (e.g. low storage) must never prevent offline reads.
      }
    }
    return this.scanMetadata(false)
  }

  private scanMetadata(populate: boolean): Promise<LoadMetadata[]> {
    let useCursor = false
    return this.readItems(
      'getAllMetadata',
      (objectStore, resolve, reject, progress, index) => {
        const metadata: LoadMetadata[] = []
        index?.clear()
        const skippedUuids: string[] = []
        const collect = (value: any) => {
          const row = projectMetadata(value)
          index?.put(row)
          if (!isString(value.content_type) || value.content_type.length === 0) {
            skippedUuids.push(value.uuid)
          } else {
            metadata.push(row)
          }
        }
        const finish = () => {
          if (skippedUuids.length > 0) {
            console.warn(
              `[Database] getAllMetadata: ${skippedUuids.length} item(s) skipped due to missing/empty content_type: ${skippedUuids.join(', ')}`,
            )
          }
          if (index) {
            index.transaction.oncomplete = () => resolve(metadata)
          } else {
            resolve(metadata)
          }
        }

        if (
          !useCursor &&
          objectStore.keyPath === 'uuid' &&
          typeof objectStore.getAll === 'function' &&
          typeof IDBKeyRange !== 'undefined'
        ) {
          // A stalled or aborted page gets the existing single retry at cursor granularity.
          useCursor = true
          const readPage = (limit: number, range?: IDBKeyRange) => {
            const request = objectStore.getAll(range, limit)
            request.onerror = () => reject(request.error ?? new Error('IndexedDB getAllMetadata page failed'))
            request.onsuccess = () => {
              try {
                progress()
                const rows = request.result
                let largest = 0
                for (const row of rows) {
                  collect(row)
                  largest = Math.max(largest, typeof row.content === 'string' ? row.content.length : 0)
                }
                if (rows.length < limit) {
                  finish()
                  return
                }
                // Estimate from the last page. Cap rows even for tiny or non-string bodies.
                const nextLimit = Math.max(1, Math.min(64, Math.floor((1024 * 1024) / Math.max(1, largest))))
                readPage(nextLimit, IDBKeyRange.lowerBound(rows[rows.length - 1].uuid, true))
              } catch (error) {
                reject(error)
              }
            }
          }
          readPage(8)
          return
        }

        const cursorRequest = objectStore.openCursor()
        cursorRequest.onerror = () => reject(cursorRequest.error ?? new Error('IndexedDB getAllMetadata cursor failed'))
        cursorRequest.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
          if (cursor) {
            progress()
            collect(cursor.value)
            cursor.continue()
          } else {
            finish()
          }
        }
      },
      populate ? 'populate' : undefined,
    )
  }

  public async getPayloadsForKeys(keys: string[]): Promise<any[]> {
    if (keys.length === 0) {
      return []
    }
    return this.readItems('getPayloadsForKeys', (objectStore, resolve, _reject, progress) => {
      const payloads: any = []
      /**
       * A key snapshot can outlive rows deleted by sync or another tab. An
       * answered get with no row is absence, not a failed database read. Keep
       * actual request errors separate so legitimate deletion is not reported
       * as unreadable data; neither case may abort unrelated successful reads.
       */
      const skippedUuids: string[] = []
      let missingCount = 0
      let numComplete = 0
      const finishIfDone = () => {
        progress()
        if (numComplete === keys.length) {
          if (missingCount > 0) {
            // eslint-disable-next-line no-console -- A successful absent-row read is informational, not a database failure.
            console.info(
              `[Database] getPayloadsForKeys: ${missingCount} requested item(s) are no longer present locally.`,
            )
          }
          if (skippedUuids.length > 0) {
            console.warn(
              `[Database] getPayloadsForKeys: ${skippedUuids.length} item(s) could not be read and were skipped: ${skippedUuids.join(', ')}`,
            )
          }
          resolve(payloads)
        }
      }
      for (const key of keys) {
        const getRequest = objectStore.get(key)
        getRequest.onsuccess = (event) => {
          const target = event.target as any
          const result = target.result
          if (result) {
            payloads.push(result)
          } else {
            missingCount++
          }
          numComplete++
          finishIfDone()
        }
        getRequest.onerror = () => {
          skippedUuids.push(key)
          numComplete++
          finishIfDone()
        }
      }
    })
  }

  public async getAllKeys(): Promise<string[]> {
    return this.readItems('getAllKeys', (objectStore, resolve, reject) => {
      const getAllKeysRequest = objectStore.getAllKeys()
      getAllKeysRequest.onerror = () => {
        reject(getAllKeysRequest.error ?? new Error('IndexedDB getAllKeys request failed'))
      }
      getAllKeysRequest.onsuccess = function () {
        const result = getAllKeysRequest.result

        const strings = result.map((key) => {
          if (isString(key)) {
            return key
          } else {
            return JSON.stringify(key)
          }
        })

        resolve(strings)
      }
    })
  }

  // Attach only encrypted projections to the existing rows. There is no second
  // database to migrate or wipe. A normal edit replaces the row and implicitly
  // invalidates its preview. Never broadcast these cache writes as user edits.
  public async cacheNotePreviews(
    entries: { uuid: string; content: string; enc_item_key: string; preview: Uint8Array }[],
  ) {
    const db = this.db
    if (!db || this.locked || this.crossTabHooks?.isWriteBlocked?.()) {
      return
    }
    // Leave space for authoritative edits on nearly-full devices. Check once
    // per connection. The warmup itself is capped at 16 MiB per launch.
    if (navigator.storage?.estimate) {
      this.previewCapacity ??= navigator.storage
        .estimate()
        .then(({ quota, usage }) => quota !== undefined && usage !== undefined && quota - usage >= 64 * 1024 * 1024)
        .catch(() => false)
      if (!(await this.previewCapacity)) {
        return
      }
    }
    // Do not let cache maintenance starve a queued edit, or reopen a closed DB.
    for (let start = 0; start < entries.length;) {
      if (this.db !== db || this.crossTabHooks?.isWriteBlocked?.()) {
        return
      }
      let end = start,
        size = 0
      while (end < entries.length && end - start < 64 && size < 2 * 1024 * 1024) {
        size += entries[end++].content.length
      }
      const batch = entries.slice(start, end)
      start = end
      const ok = await new Promise<boolean>((resolve) => {
        const tx = db.transaction(STORE_NAME, READ_WRITE)
        const timer = setTimeout(() => {
          try {
            tx.abort()
          } catch {
            /* Already closed. */
          }
          resolve(false)
        }, 2000)
        const finish = (ok: boolean) => {
          clearTimeout(timer)
          resolve(ok)
        }
        tx.oncomplete = () => finish(true)
        tx.onabort = () => finish(false)
        tx.onerror = (event) => {
          event.stopPropagation()
          finish(false)
        }
        const store = tx.objectStore(STORE_NAME)
        for (const entry of batch) {
          const read = store.get(entry.uuid)
          read.onsuccess = () => {
            const current = read.result
            if (
              this.db !== db ||
              this.crossTabHooks?.isWriteBlocked?.() ||
              !current ||
              current.dirty ||
              current.deleted ||
              current.uuid !== entry.uuid ||
              current.content !== entry.content ||
              current.enc_item_key !== entry.enc_item_key
            ) {
              return
            }
            // Compare and update within the SAME transaction. Never reinsert a
            // deleted row or replace newer sync metadata with the startup copy.
            current.srnPreviewV1 = entry.preview
            store.put(current)
          }
        }
      })
      if (!ok) {
        throw new Error('Preview cache write unavailable')
      }
    }
  }

  public async savePayload(payload: any): Promise<void> {
    return this.savePayloads([payload])
  }

  public async savePayloads(payloads: any[]): Promise<void> {
    if (payloads.length === 0) {
      return
    }

    /**
     * KEYCHAIN SAFETY GATE: if another tab cleared/rotated the keychain, our in-memory
     * root key is stale. Anything in this batch was (or is about to be) encrypted under
     * that stale key, so writing it to the shared IndexedDB would produce permanently
     * undecryptable ciphertext and/or clobber the foreign rotation. Refuse the write; the
     * keychain-lock also triggers a reload, after which writes resume under a fresh key.
     */
    if (this.crossTabHooks?.isWriteBlocked?.()) {
      throw new Error(
        'Refusing to save: the keychain changed in another tab, so this data may be encrypted under a stale key.',
      )
    }

    const db = (await this.openDatabase()) as IDBDatabase
    let transaction: IDBTransaction
    try {
      transaction = db.transaction(itemStores(db), READ_WRITE)
    } catch (error) {
      if ((error as { name?: string })?.name === QUOTE_EXCEEDED_ERROR) {
        reportLocalStorageHealth('quota-exceeded', 'items')
      }
      throw error
    }
    return new Promise((resolve, reject) => {
      /**
       * The transaction may signal failure via onabort (the normal path: a failed
       * put bubbles up and aborts the txn) AND putItems may reject from an individual
       * put's onerror. Both lead here, so guard against double-settling the promise.
       */
      let settled = false
      const settleResolve = () => {
        if (settled) {
          return
        }
        settled = true
        reportLocalStorageHealth('write-ok', 'items')
        /**
         * SAVE INVALIDATION: broadcast the uuids we just durably wrote so peer tabs can
         * invalidate their in-memory copies and reload our newer disk version (instead of
         * later overwriting it with their stale copy — the silent lost-write case).
         */
        try {
          const uuids = payloads.map((p) => p?.uuid).filter((uuid): uuid is string => typeof uuid === 'string')
          this.crossTabHooks?.emitSaved?.(uuids)
        } catch (error) {
          // Broadcasting is best-effort; never fail a successful save because of it.
          console.error('[Database] cross-tab save emit failed', error)
        }
        resolve()
      }
      const settleReject = (error: any) => {
        if (settled) {
          return
        }
        settled = true
        reject(error)
      }
      transaction.oncomplete = settleResolve
      transaction.onerror = (event) => {
        const target = event.target as any
        const error = target.error ?? transaction.error ?? new Error('IndexedDB transaction failed')
        if (error?.name === QUOTE_EXCEEDED_ERROR) {
          reportLocalStorageHealth('quota-exceeded', 'items')
        } else {
          this.showGenericError(error)
        }
        settleReject(error)
      }
      transaction.onabort = (event) => {
        const target = event.target as any
        const error = target.error ?? transaction.error ?? new Error('IndexedDB transaction aborted')
        if (error && error.name === QUOTE_EXCEEDED_ERROR) {
          reportLocalStorageHealth('quota-exceeded', 'items')
        } else {
          this.showGenericError(error)
        }
        settleReject(error)
      }
      const objectStore = transaction.objectStore(STORE_NAME)
      void this.putItems(objectStore, payloads, metadataStore(transaction)).catch((error) => {
        /**
         * Request success only means IndexedDB accepted the operation into the
         * transaction. Durability is established exclusively by transaction.oncomplete.
         * Abort explicitly on a request failure so a mock or browser implementation
         * cannot commit the rest of a partially failed batch.
         */
        try {
          transaction.abort()
        } catch {
          // The transaction may already be aborting because the request error bubbled.
        }
        settleReject(error)
      })
    })
  }

  private async putItems(objectStore: IDBObjectStore, items: any[], index?: IDBObjectStore): Promise<void> {
    await Promise.all(
      items.map((item) => {
        return new Promise<void>((resolve, reject) => {
          const request = objectStore.put(item)
          index?.put(projectMetadata(item))
          request.onsuccess = () => resolve()
          request.onerror = () => {
            /**
             * A failed put() must fail the operation rather than resolve silently,
             * otherwise an item that errored WITHOUT aborting the transaction (e.g. a
             * per-item constraint/serialization failure) would vanish while the txn
             * still completes "ok" — the silent half-write case at scale.
             *
             * This per-request error event bubbles up to the transaction's onerror
             * and, unless preventDefault() is called, aborts the transaction — which
             * drives savePayloads' transaction.onabort handler (and its reject). So we
             * surface the error here and let savePayloads' own try/catch decide; we do
             * NOT also reject the outer savePayloads promise from here to avoid a
             * double-reject. The putItems promise rejection is caught in savePayloads
             * (see swallow note there).
             */
            reject(request.error)
          }
        })
      }),
    )
  }

  public async deletePayload(uuid: string): Promise<void> {
    const db = (await this.openDatabase()) as IDBDatabase
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(itemStores(db), READ_WRITE)
      let settled = false
      const settleResolve = () => {
        if (!settled) {
          settled = true
          resolve()
        }
      }
      const settleReject = (error: any) => {
        if (!settled) {
          settled = true
          reject(error)
        }
      }
      transaction.oncomplete = settleResolve
      transaction.onerror = (event) => {
        const target = event.target as any
        settleReject(target.error ?? transaction.error ?? new Error('IndexedDB delete transaction failed'))
      }
      transaction.onabort = (event) => {
        const target = event.target as any
        settleReject(target.error ?? transaction.error ?? new Error('IndexedDB delete transaction aborted'))
      }
      const request = transaction.objectStore(STORE_NAME).delete(uuid)
      metadataStore(transaction)?.delete(uuid)
      request.onerror = () => {
        const error = request.error ?? new Error('IndexedDB delete request failed')
        try {
          transaction.abort()
        } catch {
          // The request error may already have put the transaction into its abort path.
        }
        settleReject(error)
      }
    })
  }

  public async clearAllPayloads(): Promise<void> {
    const deleteRequest = window.indexedDB.deleteDatabase(this.databaseName)
    return new Promise((resolve, reject) => {
      deleteRequest.onerror = () => {
        reject(Error('Error deleting database.'))
      }
      deleteRequest.onsuccess = () => {
        this.db = undefined
        resolve()
      }
      deleteRequest.onblocked = (_event) => {
        this.showAlert('databaseDeletionBlocked')
        reject(Error('Delete request blocked'))
      }
    })
  }

  private showAlert(key: keyof typeof englishErrors, values: Record<string, string> = {}) {
    const message = () =>
      this.formatAlert?.(key, values) ??
      englishErrors[key].replace(/{{(\w+)}}/g, (placeholder, name: string) => values[name] ?? placeholder)
    if (this.presentAlert) {
      this.presentAlert(message).catch(console.error)
    } else {
      window.alert(message())
    }
  }

  private showGenericError(error: { code: number; name: string }) {
    this.showAlert('databaseSaveFailed', { code: String(error.code), name: error.name })
  }
}
