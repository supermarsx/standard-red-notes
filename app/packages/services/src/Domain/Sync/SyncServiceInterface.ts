/* istanbul ignore file */

import {
  DecryptedItemInterface,
  DecryptedPayloadInterface,
  DeletedItemInterface,
  FullyFormedPayloadInterface,
  SyncConflictPolicy,
} from '@standardrednotes/models'
import { SyncOptions } from './SyncOptions'
import { AbstractService } from '../Service/AbstractService'
import { SyncEvent } from '../Event/SyncEvent'
import { SyncOpStatus } from './SyncOpStatus'
import { HttpRequest, HttpResponse, RawSyncResponse } from '@standardrednotes/responses'
import { AccountSyncTransportInterface } from './AccountSyncTransport'

export interface SyncServiceInterface extends AbstractService<SyncEvent> {
  sync(options?: Partial<SyncOptions>): Promise<unknown>
  /** Observes the exact submitted plaintext only after an online save acknowledgement is persisted. */
  subscribeSavedPayloads(
    uuid: string,
    listener: (payload: DecryptedPayloadInterface, acknowledgedServerRevision?: number) => void,
  ): () => void
  setConflictPolicy(policy: SyncConflictPolicy | undefined): void
  setOnlineUploadPolicy(policy: ((uuid: string) => boolean) | undefined): void
  getRawSyncRequestForExternalUse(
    items: (DecryptedItemInterface | DeletedItemInterface)[],
  ): Promise<HttpRequest | undefined>

  /** Installs the web-only worker transport; undefined restores plain HTTP. */
  setAccountSyncTransport(transport: AccountSyncTransportInterface<HttpResponse<RawSyncResponse>> | undefined): void

  isDatabaseLoaded(): boolean

  /**
   * LAZY-DECRYPT re-hydration entry point. Reads the raw encrypted payload for `uuid` from the
   * local database and decrypts it, returning the FULL decrypted payload (with body/`text`).
   * Returns undefined if not found or undecryptable. Used by the four consumer points to obtain
   * full content on demand when lazy-decrypt is enabled.
   */
  getFullContentPayload(uuid: string): Promise<DecryptedPayloadInterface | undefined>

  onNewDatabaseCreated(): Promise<void>
  loadDatabasePayloads(): Promise<void>
  beginAutoSyncTimer(): void
  resetSyncState(): void
  markAllItemsAsNeedingSyncAndPersist(): Promise<void>
  downloadFirstSync(waitTimeOnFailureMs: number, otherSyncOptions?: Partial<SyncOptions>): Promise<void>
  persistPayloads(payloads: FullyFormedPayloadInterface[]): Promise<void>
  lockSyncing(): void
  unlockSyncing(): void
  syncSharedVaultsFromScratch(sharedVaultUuids: string[]): Promise<void>

  setLaunchPriorityUuids(launchPriorityUuids: string[]): void

  isOutOfSync(): boolean
  getLastSyncDate(): Date | undefined
  getSyncStatus(): SyncOpStatus

  /**
   * Enable/disable Manual Sync mode. When ON, automatic syncs (item-change-triggered,
   * the periodic interval, network-return, backoff retries, and websocket-notification
   * pulls/pushes) are suppressed; only an explicit user-initiated sync runs. Local
   * persistence and offline behavior are unaffected. Default is OFF (automatic syncing).
   */
  setManualSyncMode(enabled: boolean): void
  isManualSyncModeEnabled(): boolean

  completedOnlineDownloadFirstSync: boolean
}
