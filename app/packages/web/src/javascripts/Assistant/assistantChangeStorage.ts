import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'

// Compression is inside the existing encrypted item or wrapped account store.
// Never write an undo snapshot to a plaintext side cache.
const INLINE_BYTES = 64 * 1024
const MAX_EXPANDED_BYTES = 2 * 1024 * 1024
const MAX_ENCODED_BYTES = 384 * 1024

type PackedChange = { codec: 'deflate-v1'; bytes: number; data: string }
const cache = new WeakMap<object, { json: string; packed: PackedChange }>()

export function packChange<T extends object>(change: T): T | PackedChange {
  const json = JSON.stringify(change)
  const hit = cache.get(change)
  if (hit?.json === json) {
    return hit.packed
  }
  if (json.length * 3 <= INLINE_BYTES || typeof TextEncoder === 'undefined' || typeof TextDecoder === 'undefined') {
    return change
  }
  const input = new TextEncoder().encode(json)
  if (input.length <= INLINE_BYTES || input.length > MAX_EXPANDED_BYTES) {
    return change
  }
  const compressed = deflateSync(input, { level: 3 })
  if ((compressed.length * 4) / 3 + 80 >= input.length) {
    return change
  }
  const packed: PackedChange = { codec: 'deflate-v1', bytes: input.length, data: btoa(strFromU8(compressed, true)) }
  cache.set(change, { json, packed })
  return packed
}

// Treat synced bytes as untrusted. Never allocate from an unchecked length.
// One extra byte detects a stream truncated by the fixed output buffer.
// Callers still apply the normal closed-schema validation after decoding.
export function unpackChange(value: unknown): unknown {
  if (!value || typeof value !== 'object' || !('codec' in value)) {
    return value
  }
  const { codec, bytes, data } = value as Partial<PackedChange>
  if (
    codec !== 'deflate-v1' ||
    typeof bytes !== 'number' ||
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    bytes > MAX_EXPANDED_BYTES ||
    typeof data !== 'string' ||
    data.length > MAX_ENCODED_BYTES
  ) {
    return undefined
  }
  try {
    const decoded = inflateSync(strToU8(atob(data), true), { out: new Uint8Array(bytes + 1) })
    if (decoded.length !== bytes) {
      return undefined
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decoded)) as unknown
  } catch {
    return undefined
  }
}
