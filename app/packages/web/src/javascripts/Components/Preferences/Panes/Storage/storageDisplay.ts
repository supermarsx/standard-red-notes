// Pure, React-free helpers for the Storage pane: friendly content-type labels and
// the localStorage snapshot cache that lets the pane render the last result
// instantly on reopen while a fresh background scan runs.

import {
  CACHE_SOURCE_ID,
  ITEMS_SOURCE_ID,
  LOCAL_STORAGE_SOURCE_ID,
  OTHER_DB_SOURCE_ID,
  StorageSource,
  StorageUsageSnapshot,
  UNACCOUNTED_SOURCE_ID,
} from '@/Utils/Storage/storageUsageWorkerProtocol'
import { TFunction } from 'i18next'

const sourceLabelKeys = {
  [ITEMS_SOURCE_ID]: 'deviceStorageSourceItems',
  [CACHE_SOURCE_ID]: 'deviceStorageSourceCache',
  [LOCAL_STORAGE_SOURCE_ID]: 'deviceStorageSourceSettings',
  [OTHER_DB_SOURCE_ID]: 'deviceStorageSourceOtherDatabases',
  [UNACCOUNTED_SOURCE_ID]: 'deviceStorageSourceOverhead',
  'Cache — app shell (offline)': 'deviceStorageSourceShell',
  'Cache — fonts': 'deviceStorageSourceFonts',
  'Cache — images': 'deviceStorageSourceImages',
  'Cache — runtime assets': 'deviceStorageSourceRuntime',
  'Cached files (downloaded)': 'deviceStorageSourceDownloaded',
  'Encryption keychain': 'deviceStorageSourceKeychain',
  'Search index': 'deviceStorageSourceSearch',
} as const

export function localizeStorageSource(source: StorageSource, t: TFunction<'settings'>) {
  // Old cached snapshots already carry the worker's English label and stable
  // source ID. Classify them at display time without changing the protocol.
  const key = [source.id, source.label].find((candidate) => Object.hasOwn(sourceLabelKeys, candidate))
  const label = key
    ? t(sourceLabelKeys[key as keyof typeof sourceLabelKeys])
    : source.id.startsWith('cache:')
      ? t('deviceStorageNamedCache', { name: source.id.slice('cache:'.length) })
      : source.id.startsWith('db:')
        ? t('deviceStorageNamedDatabase', { name: source.id.slice('db:'.length) })
        : source.label

  const description = source.id === UNACCOUNTED_SOURCE_ID ? t('deviceStorageSourceOverheadHelp') : source.description
  return { label, description }
}

export const storageNamespaces = ['settings', 'common', 'editor', 'navigation'] as const
export type StorageTranslation = TFunction<typeof storageNamespaces>

/** Translate known content types while retaining unknown codes for inspection. */
const CONTENT_TYPE_COPY = {
  Note: ['navigation:notes', 'deviceStorageTypeDescNotes'],
  Tag: ['navigation:tags', 'deviceStorageTypeDescTags'],
  Folder: ['navigation:folders', 'deviceStorageTypeDescFolders'],
  'SN|File': ['navigation:files', 'deviceStorageTypeDescFiles'],
  'SN|UserPreferences': ['common:preferences', 'deviceStorageTypeDescPreferences'],
  'SN|FileSafe|FileMetadata': ['deviceStorageTypeFileMetadata', 'deviceStorageTypeDescFileMetadata'],
  'SN|Component': ['deviceStorageTypeComponents', 'deviceStorageTypeDescComponents'],
  'SN|Theme': ['deviceStorageTypeThemes', 'deviceStorageTypeDescThemes'],
  'SN|ItemsKey': ['deviceStorageTypeItemKeys', 'deviceStorageTypeDescItemKeys'],
  'SN|SmartTag': ['deviceStorageTypeSmartViews', 'deviceStorageTypeDescSmartViews'],
  SmartView: ['deviceStorageTypeSmartViews', 'deviceStorageTypeDescSmartViews'],
  'SN|Privileges': ['deviceStorageTypePrivileges', 'deviceStorageTypeDescPrivileges'],
  'SN|ExtensionRepo': ['deviceStorageTypePluginRepos', 'deviceStorageTypeDescPluginRepos'],
  Unknown: ['deviceStorageTypeOther', 'deviceStorageTypeDescOther'],
  'SN|AssistantChat': ['deviceStorageTypeAssistant', 'deviceStorageTypeDescAssistant'],
  'SN|PrivateComment': ['deviceStorageTypePrivateComments', 'deviceStorageTypeDescPrivateComments'],
  'SN|TrustedContact': ['deviceStorageTypeTrustedContacts', 'deviceStorageTypeDescTrustedContacts'],
  'SN|KeySystemRootKey': ['deviceStorageTypeVaultRootKeys', 'deviceStorageTypeDescVaultRootKeys'],
  'SN|KeySystemItemsKey': ['deviceStorageTypeVaultItemKeys', 'deviceStorageTypeDescVaultItemKeys'],
  'SN|VaultListing': ['deviceStorageTypeVaultInfo', 'deviceStorageTypeDescVaultInfo'],
  'SN|RootKey|NoSync': ['deviceStorageTypeLocalRootKey', 'deviceStorageTypeDescLocalRootKey'],
  'SN|EncryptedStorage': ['deviceStorageTypeEncryptedAppData', 'deviceStorageTypeDescEncryptedAppData'],
  'SN|Editor': ['deviceStorageTypeEditors', 'deviceStorageTypeDescEditors'],
  Extension: ['deviceStorageTypeActions', 'deviceStorageTypeDescActions'],
  'SN|HistorySession': ['deviceStorageTypeHistorySessions', 'deviceStorageTypeDescHistorySessions'],
  'SN|FileSafe|Credentials': ['deviceStorageTypeFileSafeCredentials', 'deviceStorageTypeDescFileSafeCredentials'],
  'SN|FileSafe|Integration': ['deviceStorageTypeFileSafeIntegrations', 'deviceStorageTypeDescFileSafeIntegrations'],
  'SF|Item': ['deviceStorageTypePluginData', 'deviceStorageTypeDescPluginData'],
} as const

function contentTypeCopy(contentType: string | undefined) {
  return contentType && Object.hasOwn(CONTENT_TYPE_COPY, contentType)
    ? CONTENT_TYPE_COPY[contentType as keyof typeof CONTENT_TYPE_COPY]
    : undefined
}

export function translatedContentTypeLabel(contentType: string | undefined, t: StorageTranslation): string | undefined {
  const copy = contentTypeCopy(contentType)
  return copy ? t(copy[0]) : undefined
}

export function contentTypeDescription(contentType: string, t: StorageTranslation): string {
  return t(contentTypeCopy(contentType)?.[1] ?? 'deviceStorageTypeDescUnknown')
}

/** Raw content_type strings, so the pane can match without importing snjs enums. */
export const NOTE_CONTENT_TYPE = 'Note'
export const FILE_CONTENT_TYPE = 'SN|File'

/** Percent (0–100) of `bytes` out of `total`, 0 when total is 0. */
export function percentOf(bytes: number, total: number): number {
  if (total <= 0) {
    return 0
  }
  return (bytes / total) * 100
}

// Cache key is namespaced by the workspace identifier so multiple workspaces on the
// same origin don't clobber each other's last snapshot.
const CACHE_PREFIX = 'srn-storage-usage-snapshot-'

export function cacheKeyFor(databaseName: string): string {
  return `${CACHE_PREFIX}${databaseName}`
}

/** Persist the last completed snapshot so reopening the pane is instant. */
export function saveCachedSnapshot(databaseName: string, snapshot: StorageUsageSnapshot): void {
  try {
    localStorage.setItem(cacheKeyFor(databaseName), JSON.stringify(snapshot))
  } catch {
    /* storage full / unavailable — caching is best-effort */
  }
}

/** Read the last cached snapshot, or undefined if none / unreadable. */
export function loadCachedSnapshot(databaseName: string): StorageUsageSnapshot | undefined {
  try {
    const raw = localStorage.getItem(cacheKeyFor(databaseName))
    if (!raw) {
      return undefined
    }
    const parsed = JSON.parse(raw) as StorageUsageSnapshot
    if (parsed && typeof parsed.totalBytes === 'number' && Array.isArray(parsed.buckets)) {
      // Backfill `sources` for snapshots cached by an older pane version so the
      // breakdown still renders something rather than throwing.
      if (!Array.isArray(parsed.sources)) {
        parsed.sources = []
      }
      return parsed
    }
    return undefined
  } catch {
    return undefined
  }
}
