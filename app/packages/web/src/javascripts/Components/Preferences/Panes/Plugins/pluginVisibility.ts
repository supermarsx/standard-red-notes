import { GetFeatures } from '@standardrednotes/snjs'
import { builtInReplacement } from './builtInReplacement'

let nativeIdentifiers: Set<string> | undefined

/** Hide bundled features and their retired counterparts without touching stored items. */
export function isDefaultPlugin(plugin: { identifier?: string; content_type: string }): boolean {
  if (!plugin.identifier) {
    return false
  }
  nativeIdentifiers ??= new Set(GetFeatures().map(({ identifier }) => identifier))
  return nativeIdentifiers.has(plugin.identifier) || Boolean(builtInReplacement(plugin))
}
