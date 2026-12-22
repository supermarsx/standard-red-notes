import { ContentType } from '@standardnotes/domain-core'
import {
  type DecryptedPayloadInterface,
  type EncryptedPayloadInterface,
  type NoteContent,
  isDecryptedPayload,
  isLitePayload,
  stripContentToLiteProjection,
} from '@standardrednotes/models'
import {
  AccountEvent,
  ApplicationEvent,
  type DeviceInterface,
  EncryptionServiceEvent,
  type InternalEventBusInterface,
  type InternalEventInterface,
  type PreparingForSignOutEventPayload,
  ProtectionEvent,
  VaultLockServiceEvent,
} from '@standardrednotes/services'
import { deepFreeze, persistedJsonValuesEqual } from '@standardrednotes/utils'
import type { PayloadManager } from '../Payloads/PayloadManager'

type Full = DecryptedPayloadInterface
type Result = Full | undefined
type Load = (current: () => boolean, reuse?: (row: EncryptedPayloadInterface) => Result) => Promise<Result>
type Entry = { revision: Full; payload: Full; bytes: number; encryptedRow?: string }
type SharedDevice = DeviceInterface & { getCrossTabCoordinator?: () => { isLocked(): boolean } }

// Bound both tiny notes and large editor documents. The byte budget measures
// UTF-16 serialized content, not engine-dependent heap overhead.
const MaxEntries = 32
const MaxBytes = 4 * 1024 * 1024
const MaxEntryBytes = MaxBytes / 4

function matchesProjection(revision: Full, full: Full): boolean {
  return (
    full.uuid === revision.uuid &&
    full.content_type === revision.content_type &&
    !full.dirty &&
    !isLitePayload(full) &&
    typeof (full.content as NoteContent).text === 'string' &&
    full.updated_at_timestamp === revision.updated_at_timestamp &&
    full.created_at_timestamp === revision.created_at_timestamp &&
    full.updated_at.getTime() === revision.updated_at.getTime() &&
    full.created_at.getTime() === revision.created_at.getTime() &&
    full.user_uuid === revision.user_uuid &&
    full.shared_vault_uuid === revision.shared_vault_uuid &&
    full.key_system_identifier === revision.key_system_identifier &&
    persistedJsonValuesEqual(revision.content, stripContentToLiteProjection(full.content))
  )
}

/** Per SyncService. The exact immutable lite payload is the revision token,
 * including for local changes and replacements with identical server clocks. */
export class FullContentCache {
  private readonly entries = new Map<string, Entry>()
  private pending = new WeakMap<Full, Promise<Result>>()
  private bytes = 0
  private signingOut = false
  private softLocked = false
  private stopped = false
  private unsubscribe?: () => void

  constructor(
    bus: InternalEventBusInterface,
    private readonly onClear?: () => void,
  ) {
    for (const event of [
      AccountEvent.SignedOut,
      ApplicationEvent.PreparingForSignOut,
      ApplicationEvent.SignedOut,
      EncryptionServiceEvent.RootKeyStatusChanged,
      ProtectionEvent.BiometricsSoftLockEngaged,
      ProtectionEvent.BiometricsSoftLockDisengaged,
      ProtectionEvent.UnprotectedSessionExpired,
      VaultLockServiceEvent.VaultLocked,
    ]) {
      bus?.addEventHandler?.(this, event)
    }
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    if (event.type === ApplicationEvent.SignedOut || event.type === AccountEvent.SignedOut) {
      this.stop()
      return
    }
    // Startup expires the temporary access grant even on a locked vault.
    // Always evict bodies, but ordinary, unprotected preview work can continue.
    this.clear(event.type !== ProtectionEvent.UnprotectedSessionExpired)
    if (event.type === ApplicationEvent.PreparingForSignOut) {
      this.signingOut = (event.payload as PreparingForSignOutEventPayload)?.phase !== 'cancel'
    } else if (event.type === ProtectionEvent.BiometricsSoftLockEngaged) {
      this.softLocked = true
    } else if (event.type === ProtectionEvent.BiometricsSoftLockDisengaged) {
      this.softLocked = false
    }
  }

  clear(cancelPreviews = true): void {
    if (cancelPreviews) {
      this.onClear?.()
    }
    this.pending = new WeakMap()
    this.entries.clear()
    this.bytes = 0
  }

  stop(): void {
    this.stopped = true
    this.clear()
    this.unsubscribe?.()
    this.unsubscribe = undefined
  }

  private evict(uuid: string): void {
    const entry = this.entries.get(uuid)
    if (entry) {
      this.bytes -= entry.bytes
      this.entries.delete(uuid)
    }
  }

  private remember(revision: Full, payload: Full, encryptedRow?: string): void {
    if (
      payload.content.protected ||
      payload.content.passcodeProtected ||
      (payload.content as NoteContent).text.length * 2 > MaxEntryBytes
    ) {
      return
    }
    const bytes = (JSON.stringify(payload.content).length + (encryptedRow?.length ?? 0)) * 2
    if (bytes > MaxEntryBytes) {
      return
    }
    this.retain({ revision, payload, bytes, encryptedRow })
  }

  private retain(entry: Entry): void {
    this.evict(entry.revision.uuid)
    while (this.entries.size >= MaxEntries || this.bytes + entry.bytes > MaxBytes) {
      this.evict(this.entries.keys().next().value!)
    }
    this.entries.set(entry.revision.uuid, entry)
    this.bytes += entry.bytes
  }

  async read(uuid: string, manager: PayloadManager | undefined, device: SharedDevice, load: Load): Promise<Result> {
    if (this.stopped || this.signingOut || this.softLocked) {
      return undefined
    }
    const coordinator = device.getCrossTabCoordinator?.()
    const pending = this.pending
    const revision = manager?.findOne?.(uuid)
    const current = () => {
      if (this.pending !== pending) {
        return false
      }
      if (coordinator?.isLocked()) {
        this.stop()
        return false
      }
      return manager?.findOne?.(uuid) === revision
    }
    if (coordinator && !current()) {
      return undefined
    }
    const hit = this.entries.get(uuid)
    if (!coordinator && hit && hit.revision === revision) {
      this.entries.delete(uuid)
      this.entries.set(uuid, hit)
      return hit.payload
    }
    this.evict(uuid)
    // Full notes include durable-write verification. Dirty lite recovery
    // intentionally reads an older body to merge with changed metadata.
    if (
      !manager ||
      !revision ||
      revision.dirty ||
      revision.content_type !== ContentType.TYPES.Note ||
      !isDecryptedPayload(revision) ||
      !isLitePayload(revision)
    ) {
      const result = await load(current)
      return current() ? result : undefined
    }

    // Install only on first demand, keeping ordinary startup batches free
    // of an extra observer. Direct removals are also caught by findOne above.
    this.unsubscribe ??= manager.addObserver(ContentType.TYPES.Any, ({ changed, inserted, discarded }) => {
      if (this.entries.size === 0) {
        return
      }
      for (const rows of [changed, inserted, discarded]) {
        for (const row of rows) {
          const entry = this.entries.get(row.uuid)
          if (entry && entry.revision !== row) {
            this.evict(row.uuid)
          }
        }
      }
    })
    let flight = pending.get(revision)
    if (!flight) {
      flight = this.hydrate(revision, current, load, !!coordinator, hit?.revision === revision ? hit : undefined)
      pending.set(revision, flight)
    }
    try {
      const result = await flight
      return current() ? result : undefined
    } finally {
      if (pending.get(revision) === flight) {
        pending.delete(revision)
      }
    }
  }

  private async hydrate(
    revision: Full,
    current: () => boolean,
    load: Load,
    shared: boolean,
    hit?: Entry,
  ): Promise<Result> {
    // A peer can commit before its broadcast arrives (or without a broadcast).
    // On shared IndexedDB re-read the keyed row, comparing the entire encrypted
    // envelope before skipping decryption. Never rely on a timestamp alone.
    let encryptedRow: string | undefined
    const reuse = (row: EncryptedPayloadInterface) => {
      if (row.content.length * 2 <= MaxEntryBytes) {
        encryptedRow = JSON.stringify(row.ejected())
        if (hit && hit.encryptedRow === encryptedRow) {
          return hit.payload
        }
      }
      return undefined
    }
    const payload = await load(current, shared ? reuse : undefined)
    if (!payload || !current()) {
      return undefined
    }
    if (hit && hit.payload === payload && hit.encryptedRow === encryptedRow) {
      this.retain(hit)
      return payload
    }
    if (!matchesProjection(revision, payload)) {
      return undefined
    }
    // Models normally freeze on the next timer. Shared readers need the
    // immutable content immediately, before the first consumer can change it.
    if (!Object.isFrozen(payload)) {
      deepFreeze(payload)
    }
    if (!shared || encryptedRow !== undefined) {
      this.remember(revision, payload, encryptedRow)
    }
    return payload
  }
}
