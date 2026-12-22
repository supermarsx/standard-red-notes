import { ContentType } from '@standardnotes/domain-core'
import {
  DecryptedPayload,
  DecryptedPayloadInterface,
  EncryptedPayloadInterface,
  FullyFormedTransferPayload,
  DeletedPayloadInterface,
  isDecryptedPayload,
  isLitePayload,
  LiteContentMarkerKey,
} from '@standardrednotes/models'
import type { EncryptionProviderInterface } from '@standardrednotes/services'

export type NotePreviewWrite = { uuid: string; content: string; enc_item_key: string; preview: Uint8Array }
export type PreviewDevice = {
  cacheNotePreviews?(identifier: string, entries: NotePreviewWrite[]): Promise<void>
}

const maxSize = 32 * 1024
const nonceBytes = 12

// Never trust the row's timestamps as a revision. Authenticate the exact on-disk
// ciphertext, wrapped key and workspace as associated data. A preview is local
// only, with a separate non-exportable key and no valid sync payload encoding.
async function derive(secret: string, encoder: TextEncoder) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('standard-red-notes'),
      info: encoder.encode('local-note-preview-v1'),
    },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

// One instance per cold-load batch. Never retain keys between batches.
export class NotePreviews {
  private keys = new Map<string, Promise<CryptoKey>>()
  private encoder = new TextEncoder()
  private rows = new Map<string, Uint8Array>()

  constructor(
    private identifier: string,
    private encryption: Pick<EncryptionProviderInterface, 'itemsKeyForEncryptedPayload'>,
    entries: FullyFormedTransferPayload[],
  ) {
    for (const entry of entries) {
      const bytes = (entry as { srnPreviewV1?: unknown }).srnPreviewV1
      if (bytes instanceof Uint8Array && bytes.length <= maxSize + nonceBytes + 16 && bytes.length > nonceBytes + 16) {
        this.rows.set(entry.uuid, bytes)
      }
    }
  }

  private key(p: EncryptedPayloadInterface) {
    const secret = this.encryption.itemsKeyForEncryptedPayload(p)?.itemsKey
    if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) {
      return
    }
    let key = this.keys.get(secret)
    if (!key) {
      key = derive(secret, this.encoder)
      this.keys.set(secret, key)
    }
    return key
  }

  private params(p: EncryptedPayloadInterface, iv: Uint8Array<ArrayBuffer>) {
    const context = JSON.stringify([
      this.identifier,
      p.uuid,
      p.content_type,
      p.user_uuid,
      p.items_key_id,
      p.created_at,
      p.updated_at,
      p.created_at_timestamp,
      p.updated_at_timestamp,
      p.enc_item_key,
    ])
    return { name: 'AES-GCM', iv, additionalData: this.encoder.encode(context + p.content) }
  }

  private eligible(p: EncryptedPayloadInterface) {
    return (
      p.content_type === ContentType.TYPES.Note &&
      p.version === '004' &&
      p.items_key_id &&
      p.enc_item_key &&
      !p.dirty &&
      !p.duplicate_of &&
      !p.errorDecrypting &&
      !p.waitingForKey &&
      !p.shared_vault_uuid &&
      !p.key_system_identifier
    )
  }

  async read(p: EncryptedPayloadInterface): Promise<DecryptedPayloadInterface | undefined> {
    const row = this.rows.get(p.uuid)
    if (!row || !this.eligible(p)) {
      return
    }
    try {
      const key = await this.key(p)
      if (!key) {
        return
      }
      const data = await crypto.subtle.decrypt(this.params(p, row.slice(0, nonceBytes)), key, row.slice(nonceBytes))
      const { content, signatureData } = JSON.parse(new TextDecoder().decode(data))
      if (
        content[LiteContentMarkerKey] !== true ||
        'text' in content ||
        content.conflict_of ||
        signatureData?.required ||
        signatureData?.result
      ) {
        return
      }
      return new DecryptedPayload({ ...p.ejected(), content, signatureData, dirty: false, dirtyIndex: undefined })
    } catch {
      // Corruption, key rotation or unsupported crypto always falls back to normal decryption.
      return
    }
  }

  async seal(p: EncryptedPayloadInterface, lite: DecryptedPayloadInterface): Promise<NotePreviewWrite | undefined> {
    if (
      !this.eligible(p) ||
      p.uuid !== lite.uuid ||
      !isLitePayload(lite) ||
      lite.dirty ||
      'text' in lite.content ||
      lite.content.protected ||
      lite.content.passcodeProtected ||
      lite.content.conflict_of ||
      lite.signatureData?.required ||
      lite.signatureData?.result
    ) {
      return
    }
    try {
      const bytes = this.encoder.encode(JSON.stringify({ content: lite.content, signatureData: lite.signatureData }))
      if (bytes.length > maxSize || bytes.length >= p.content.length) {
        return
      }
      const key = await this.key(p)
      if (!key) {
        return
      }
      const iv = crypto.getRandomValues(new Uint8Array(nonceBytes))
      const encrypted = await crypto.subtle.encrypt(this.params(p, iv), key, bytes)
      const preview = new Uint8Array(nonceBytes + encrypted.byteLength)
      preview.set(iv)
      preview.set(new Uint8Array(encrypted), nonceBytes)
      return { uuid: p.uuid, content: p.content, enc_item_key: p.enc_item_key, preview }
    } catch {
      return
    }
  }
}

// Bound native crypto work and temporary UTF-8 allocations even for huge notes.
export async function previewBatches<T>(
  items: EncryptedPayloadInterface[],
  work: (p: EncryptedPayloadInterface) => Promise<T>,
) {
  const results: T[] = []
  for (let start = 0; start < items.length;) {
    let end = start,
      bytes = 0
    while (end < items.length && end - start < 64 && bytes < 2 * 1024 * 1024) {
      bytes += items[end++].content.length
    }
    results.push(...(await Promise.all(items.slice(start, end).map(work))))
    start = end
  }
  return results
}

// Keep warmup off the launch path. Bound retained ciphertext even when
// IndexedDB is slower than the decrypt workers. Skipped notes are ordinary
// cache misses on the next launch.
export class PreviewWarmup {
  idle = Promise.resolve()
  private generation = 0
  private queued = 0
  private remaining = 16 * 1024 * 1024

  cancel() {
    this.generation++
  }

  schedule(
    identifier: string,
    device: Required<PreviewDevice>,
    encryption: Pick<EncryptionProviderInterface, 'itemsKeyForEncryptedPayload'>,
    items: EncryptedPayloadInterface[],
    projected: (DecryptedPayloadInterface | EncryptedPayloadInterface | DeletedPayloadInterface)[],
  ) {
    const generation = this.generation
    const queue: { row: EncryptedPayloadInterface; lite: DecryptedPayloadInterface }[] = []
    let retained = 0
    for (let i = 0; i < items.length; i++) {
      const row = items[i],
        lite = projected[i]
      if (
        !lite ||
        !isDecryptedPayload(lite) ||
        !isLitePayload(lite) ||
        lite.content.protected ||
        lite.content.passcodeProtected ||
        row.content.length > 4 * 1024 * 1024
      ) {
        continue
      }
      const cost = row.content.length * 2 + 1024
      if (this.queued + retained + cost > 48 * 1024 * 1024 || this.remaining <= 0) {
        break
      }
      queue.push({ row, lite })
      retained += cost
    }
    if (!queue.length) {
      return
    }
    this.queued += retained
    this.idle = this.idle
      .then(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (generation !== this.generation) {
          return
        }
        const previews = new NotePreviews(identifier, encryption, [])
        for (let start = 0; start < queue.length && generation === this.generation && this.remaining > 0;) {
          let size = 0,
            end = start
          while (end < queue.length && end - start < 64 && size < 2 * 1024 * 1024) {
            size += queue[end++].row.content.length
          }
          const batch = queue.slice(start, end)
          start = end
          const writes = await Promise.all(batch.map(({ row, lite }) => previews.seal(row, lite)))
          if (generation !== this.generation) {
            return
          }
          const valid: NotePreviewWrite[] = []
          for (const write of writes) {
            if (write && write.preview.byteLength <= this.remaining) {
              this.remaining -= write.preview.byteLength
              valid.push(write)
            }
          }
          if (valid.length) {
            await device.cacheNotePreviews(identifier, valid)
          }
        }
      })
      .catch(() => {
        this.remaining = 0
      })
      .finally(() => {
        this.queued -= retained
      })
  }
}
