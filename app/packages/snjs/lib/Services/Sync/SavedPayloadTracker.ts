import { ContentType } from '@standardnotes/domain-core'
import { DecryptedPayloadInterface } from '@standardrednotes/models'

export type SavedPayloadListener = (payload: DecryptedPayloadInterface, acknowledgedServerRevision?: number) => void

/** Correlates server acknowledgements with the exact plaintext submitted, not the newer local item. */
export class SavedPayloadTracker {
  private readonly listeners = new Map<string, Set<SavedPayloadListener>>()
  private pending = new WeakMap<object, DecryptedPayloadInterface>()

  public subscribe(uuid: string, listener: SavedPayloadListener): () => void {
    const listeners = this.listeners.get(uuid) ?? new Set()
    listeners.add(listener)
    this.listeners.set(uuid, listeners)
    return () => {
      listeners.delete(listener)
      if (this.listeners.get(uuid) === listeners && listeners.size === 0) {
        this.listeners.delete(uuid)
      }
    }
  }

  public prepare(payload: DecryptedPayloadInterface, upload: object): void {
    if (payload.content_type === ContentType.TYPES.Note || this.listeners.has(payload.uuid)) {
      this.pending.set(upload, payload)
    }
  }

  public acknowledge(
    uploads: readonly { uuid: string }[],
    saved: readonly { uuid: string; updated_at_timestamp: number }[],
    onListenerError: (error: unknown) => void,
    onSaved?: SavedPayloadListener,
  ): void {
    const savedRevisions = new Map(saved.map((payload) => [payload.uuid, payload.updated_at_timestamp]))
    for (const upload of uploads) {
      const original = this.pending.get(upload)
      if (!original || !savedRevisions.has(upload.uuid)) {
        continue
      }
      this.pending.delete(upload)
      onSaved?.(original, savedRevisions.get(upload.uuid))
      for (const listener of [...(this.listeners.get(upload.uuid) ?? [])]) {
        try {
          listener(original, savedRevisions.get(upload.uuid))
        } catch (error) {
          // An observer must never turn an acknowledged save into a failed sync.
          onListenerError(error)
        }
      }
    }
  }

  public clear(): void {
    this.pending = new WeakMap()
    this.listeners.clear()
  }
}
