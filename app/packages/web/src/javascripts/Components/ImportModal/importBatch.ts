import { AppDataField, DecryptedItemInterface, DefaultAppDomain } from '@standardrednotes/models'
import { ContentType } from '@standardrednotes/snjs'
import { sha256, utf8Bytes } from '@/DavSync/hash/sha256'

export type BatchItem = { uuid: string; fingerprint: string }

function stableJSON(value: unknown): string {
  return JSON.stringify(value, (_key, value: unknown) => {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
      return value
    }
    return Object.fromEntries(
      Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
    )
  })
}

function hash(value: unknown): string {
  return sha256(utf8Bytes(stableJSON(value))).join(',')
}

/** Ignore timestamps and relationship updates made by the importer itself. */
export function importCreationFingerprint(item: DecryptedItemInterface): string {
  const { references: _references, appData, ...content } = item.content
  const { [AppDataField.UserModifiedDate]: _modified, ...metadata } = appData?.[DefaultAppDomain] ?? {}
  return hash([item.content_type, item.key_system_identifier, item.shared_vault_uuid, content, metadata])
}

export function importBatchItem(item: DecryptedItemInterface): BatchItem {
  return {
    uuid: item.uuid,
    fingerprint: hash([item.content_type, item.key_system_identifier, item.shared_vault_uuid, item.content]),
  }
}

export function previewItemName(item: DecryptedItemInterface): string {
  const content = item.content as { title?: unknown; name?: unknown }
  const label = content.title ?? content.name
  return typeof label === 'string' ? label : ''
}

export function importNameKey(item: DecryptedItemInterface): string | undefined {
  const name = previewItemName(item).normalize('NFC').trim().toLowerCase()
  return name ? JSON.stringify([item.content_type, name]) : undefined
}

export function isReversibleImportItem(item: DecryptedItemInterface): boolean {
  return (
    item.content_type === ContentType.TYPES.Note ||
    item.content_type === ContentType.TYPES.File ||
    item.content_type === ContentType.TYPES.Tag
  )
}
