import type { JsonObject } from './syncProtocol.js'

const escapedCharacter = /[\u0000-\u001f"\\\uD800-\uDFFF]/gu
const budgetExceeded = Symbol('sync result byte budget exceeded')

/** The result is a parsed JSON object. Bound native serialization before it can materialize oversized strings. */
export function stringifySyncResult(
  result: JsonObject,
  maxBytes: number,
): { json: string; byteLength: number } | undefined {
  let remaining = maxBytes
  let root = true
  const nonempty = new WeakSet<object>()

  function spend(bytes: number) {
    remaining -= bytes
    if (remaining < 0) {
      throw budgetExceeded
    }
  }

  function spendString(value: string) {
    if (value.length > remaining - 2) {
      throw budgetExceeded
    }
    spend(Buffer.byteLength(value, 'utf8') + 2)
    for (const [character] of value.matchAll(escapedCharacter)) {
      const codePoint = character.charCodeAt(0)
      if (codePoint >= 0xd800) {
        // A lone surrogate occupies three UTF-8 bytes before JSON escapes it.
        spend(3)
      } else {
        spend(codePoint < 0x20 && !'\b\t\n\f\r'.includes(character) ? 5 : 1)
      }
    }
  }

  try {
    const json = JSON.stringify(result, function (this: object, key, value: unknown) {
      const array = Array.isArray(this)
      const omitted = value === undefined || typeof value === 'function' || typeof value === 'symbol'
      if (omitted) {
        if (!array) {
          return value
        }
        value = null
      }
      if (root) {
        root = false
      } else {
        if (nonempty.has(this)) {
          spend(1)
        } else {
          nonempty.add(this)
        }
        if (!array) {
          spendString(key)
          spend(1)
        }
      }

      if (typeof value === 'string') {
        spendString(value)
      } else if (typeof value === 'number') {
        spend(Number.isFinite(value) ? String(value).length : 4)
      } else if (typeof value === 'boolean') {
        spend(value ? 4 : 5)
      } else if (value === null) {
        spend(4)
      } else if (typeof value === 'object') {
        spend(2)
        nonempty.delete(value)
      }
      return value
    })
    if (json === undefined) {
      return undefined
    }

    const byteLength = Buffer.byteLength(json, 'utf8')
    return byteLength <= maxBytes ? { json, byteLength } : undefined
  } catch (error) {
    if (error !== budgetExceeded) {
      throw error
    }
    return undefined
  }
}
