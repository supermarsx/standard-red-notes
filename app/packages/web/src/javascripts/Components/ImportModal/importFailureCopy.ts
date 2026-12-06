import { DocumentImportError } from '../SuperEditor/Lexical/Utils/DocImport/DocumentImportError'

const failureKeys = new Map([
  ['Could not import file', 'importUiErrorFile'],
  ['Note is too large to import', 'importUiTooLarge'],
  ['Import file is too large', 'importUiTooLarge'],
  ['Content is not a Standard Red Notes backup', 'importUiInvalidBackup'],
  ['Invalid backup file.', 'importUiInvalidBackup'],
  ['Unsupported backup file version', 'importBackupUnsupportedVersion'],
  [
    'This backup file was created using a newer version of the application and cannot be imported here. Please update your application and try again.',
    'importBackupUnsupportedVersion',
  ],
  [
    "This backup file was created using a newer encryption version than your account's. Please run the available encryption upgrade and try again.",
    'importBackupUpgradeEncryption',
  ],
  ['Import aborted', 'importBackupCancelled'],
  ['Import aborted due to canceled password prompt', 'importBackupCancelled'],
  ['Import session changed', 'importUiSessionChanged'],
  ['Standard Notes backup import is not available', 'importUiBackupUnavailable'],
  ['Importing Super notes requires a subscription', 'importUiRequiresEditor'],
  ['Importing a CSV as a spreadsheet requires the Super editor', 'importUiRequiresEditor'],
  ['Content is not valid', 'importUiInvalidFormat'],
  ['Content is not valid Super JSON', 'importUiInvalidFormat'],
  ['Not a valid Google Keep note', 'importUiInvalidFormat'],
  ['File does not appear to be valid CSV', 'importUiInvalidCsv'],
  ['Could not parse notes', 'importUiReadFailed'],
  ['Could not parse Google Keep backup file', 'importUiReadFailed'],
  ['Could not parse content. Content element not found.', 'importUiReadFailed'],
  ['Could not parse content', 'importUiReadFailed'],
  ['Could not parse entries', 'importUiReadFailed'],
])

/** Present first-party importer messages in the active language, preserving external details. */
export function describeImportFailure(
  error: Error | string,
  translate: (key: string) => string,
  fallback?: string,
): string {
  if (error instanceof DocumentImportError) {
    return translate(error.translationKey)
  }
  const message = typeof error === 'string' ? error : error.message
  const key = failureKeys.get(message)
  return key ? translate(key) : (fallback ?? message)
}
