import i18n from '@/Internationalization/i18n'

export function describeBackupCreationFailure(error: unknown): string {
  if (error instanceof Error) {
    if (error.message === 'Unlock PIN-protected items before creating a decrypted backup.') {
      return i18n.t('settings:backupCreateUnlockPin')
    }
    if (error.message === 'The app passcode session expired before the backup finished.') {
      return i18n.t('settings:backupCreatePasscodeExpired')
    }
    const unavailable =
      /^(?:Decrypted backup|Backup) creation stopped because (\d+) items? (?:could not be read in full from local storage|(?:is|are) encrypted but unreadable with the keys currently available)\./.exec(
        error.message,
      )
    if (unavailable) {
      return i18n.t('settings:backupCreateItemsUnavailable', { count: Number(unavailable[1]) })
    }
  }
  return i18n.t('editor:exportAccountFailed')
}
