/* eslint-disable @typescript-eslint/no-explicit-any */
import { isString, AlertService, uniqueArray } from '@standardnotes/snjs'
import { reportLocalStorageHealth } from '../Utils/LocalStorageHealthEvents'

export type ItemDatabaseStallOperation =
  'open' | 'getAllPayloads' | 'getAllMetadata' | 'getPayloadsForKeys' | 'getAllKeys'
export type ItemDatabaseReadRetryCode = 'AbortError' | 'InvalidStateError' | 'UnknownError'

const STORE_NAME = 'items'
const READ_WRITE = 'readwrite'

const DB_DELETION_BLOCKED =
  'Your browser is blocking Standard Red Notes from deleting the local database. ' +
  'Make sure there are no other open windows of this app and try again. ' +
  'If the issue persists, please manually delete app data to sign out.'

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
  private db?: IDBDatabase
  private newDatabasePending = false
  private crossTabHooks?: DatabaseCrossTabHooks
  private onReadIssue?: (operation: ItemDatabaseStallOperation, retryCode?: ItemDatabaseReadRetryCode) => void

  constructor(
    public databaseName: string,
    private alertService?: AlertService,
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
    ;(this.alertService as unknown) = undefined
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

  static async deleteAll(databaseNames: string[]): Promise<void> {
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
      const db = new Database(name)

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
    const request = window.indexedDB.open(this.databaseName, 1)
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
          this.showAlert('Offline database issue: ' + target.errorCode)
        } else {
          this.displayOfflineAlert()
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
        /* Create an objectStore for this database */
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
    ) => void,
  ): Promise<T> {
    const attempt = async (db: IDBDatabase) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const transaction = db.transaction(STORE_NAME)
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
          read(transaction.objectStore(STORE_NAME), resolve, reject, progress)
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

  /**
   * Streams the database via a cursor but retains ONLY lightweight per-item
   * metadata (uuid/content_type/updated_at), never the full ciphertext body.
   * This lets cold-load sort+chunk by priority without ever holding the entire
   * corpus resident — the per-chunk bodies are then fetched on demand via
   * getPayloadsForKeys. At 50GB the full-entry getAllPayloads() OOMs the tab
   * before decryption; this keeps peak metadata memory tiny (a few fields/item).
   */
  public async getAllMetadata(): Promise<{ uuid: string; content_type: string; updated_at: Date }[]> {
    return this.readItems('getAllMetadata', (objectStore, resolve, reject, progress) => {
      const metadata: { uuid: string; content_type: string; updated_at: Date }[] = []
      const skippedUuids: string[] = []
      const cursorRequest = objectStore.openCursor()
      cursorRequest.onerror = () => {
        reject(cursorRequest.error ?? new Error('IndexedDB getAllMetadata cursor failed'))
      }
      cursorRequest.onsuccess = (event) => {
        const target = event.target as any
        const cursor = target.result
        if (cursor) {
          progress()
          const value = cursor.value
          /**
           * An item with a missing/empty content_type would flow as an undefined type
           * into downstream priority-sort/chunk logic. Guard it here: skip the item and
           * record it rather than propagating an untyped entry into the typed map.
           */
          if (!isString(value.content_type) || value.content_type.length === 0) {
            skippedUuids.push(value.uuid)
          } else {
            metadata.push({
              uuid: value.uuid,
              content_type: value.content_type,
              updated_at: value.updated_at,
            })
          }
          cursor.continue()
        } else {
          if (skippedUuids.length > 0) {
            console.warn(
              `[Database] getAllMetadata: ${skippedUuids.length} item(s) skipped due to missing/empty content_type: ${skippedUuids.join(', ')}`,
            )
          }
          resolve(metadata)
        }
      }
    })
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
      transaction = db.transaction(STORE_NAME, READ_WRITE)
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
      void this.putItems(objectStore, payloads).catch((error) => {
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

  private async putItems(objectStore: IDBObjectStore, items: any[]): Promise<void> {
    await Promise.all(
      items.map((item) => {
        return new Promise<void>((resolve, reject) => {
          const request = objectStore.put(item)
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
      const transaction = db.transaction(STORE_NAME, READ_WRITE)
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
        this.showAlert(DB_DELETION_BLOCKED)
        reject(Error('Delete request blocked'))
      }
    })
  }

  private showAlert(message: string) {
    if (this.alertService) {
      this.alertService.alert(message).catch(console.error)
    } else {
      window.alert(message)
    }
  }

  private showGenericError(error: { code: number; name: string }) {
    const message =
      'Unable to save changes locally due to an unknown system issue. ' +
      `Issue Code: ${error.code} Issue Name: ${error.name}.`

    this.showAlert(message)
  }

  private displayOfflineAlert() {
    const message =
      'There was an issue loading your offline database. This could happen for two reasons:' +
      "\n\n1. You're in a private window in your browser. We can't save your data without " +
      'access to the local database. Please use a non-private window.' +
      '\n\n2. You have two windows of the app open at the same time. ' +
      'Please close any other app instances and reload the page.'

    this.showAlert(message)
  }
}
