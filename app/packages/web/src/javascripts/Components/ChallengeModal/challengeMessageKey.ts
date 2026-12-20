import { ChallengeReason, ChallengeStrings, SessionStrings, type Challenge } from '@standardrednotes/snjs'
import { KeyParamsOrigination } from '@standardnotes/common'
import { KeyRecoveryStrings } from '@standardrednotes/encryption'
import type { KeyRecoveryPrompt } from '@standardrednotes/services'
import type { TFunction } from 'i18next'

// Shared clients provide these default English descriptions. Localize recognized messages
// at the web boundary so challenge identity, credential handling, and custom labels stay intact.
const messageKeys = new Map<string, string>([
  [ChallengeStrings.UnlockApplication, 'challengeUnlock'],
  [ChallengeStrings.NoteAccess, 'authenticateToViewNote'],
  ['Folder access', 'challengeFolderAccess'],
  [ChallengeStrings.FileAccess, 'challengeFileAccess'],
  [ChallengeStrings.ImportFile, 'challengeImport'],
  [ChallengeStrings.AddPasscode, 'challengeAddPasscode'],
  [ChallengeStrings.RemovePasscode, 'challengeRemovePasscode'],
  [ChallengeStrings.ChangePasscode, 'challengeChangePasscode'],
  [ChallengeStrings.ChangeAutolockInterval, 'challengeAutoLock'],
  [ChallengeStrings.RevokeSession, 'challengeRevokeSession'],
  [ChallengeStrings.EnterAccountPassword, 'challengeAccountPassword'],
  [ChallengeStrings.EnterLocalPasscode, 'challengeEnterPasscode'],
  [ChallengeStrings.EnterPasscodeForRootResave, 'challengeEnterPasscode'],
  [ChallengeStrings.EnterPasscodeForMigration, 'challengeMigrationHelp'],
  [ChallengeStrings.EnterCredentialsForProtocolUpgrade, 'challengeUpgradeEncryption'],
  [ChallengeStrings.EnterCredentialsForDecryptedBackupDownload, 'challengeDecryptedBackup'],
  [ChallengeStrings.DecryptEncryptedFile, 'challengeDecryptBackup'],
  [ChallengeStrings.ExportBackup, 'challengeExport'],
  [ChallengeStrings.DisableBiometrics, 'challengeDisableBiometrics'],
  [ChallengeStrings.UnprotectNote, 'challengeUnprotectNote'],
  [ChallengeStrings.UnprotectFile, 'challengeUnprotectFile'],
  [ChallengeStrings.SearchProtectedNotesText, 'challengeSearchProtected'],
  [ChallengeStrings.SelectProtectedNote, 'challengeSelectProtected'],
  [ChallengeStrings.DisableMfa, 'challengeDisableMfa'],
  [ChallengeStrings.DeleteAccount, 'challengeDeleteAccount'],
  [ChallengeStrings.EnterVaultPassword, 'challengeVaultPassword'],
  [ChallengeStrings.AccountPasswordPlaceholder, 'challengeAccountPassword'],
  [ChallengeStrings.LocalPasscodePlaceholder, 'challengePasscode'],
  [SessionStrings.EnterEmailAndPassword, 'challengeSessionSignIn'],
  [SessionStrings.RecoverSession(), 'challengeSessionResume'],
  [SessionStrings.InputU2FDevice, 'challengeDevice'],
  [SessionStrings.EnterMfa, 'challengeEnterMfa'],
  [SessionStrings.MfaPushApprovalHint, 'challengeMfaWaiting'],
  [SessionStrings.MfaInputPlaceholder, 'challengeMfaCode'],
  [SessionStrings.EmailInputPlaceholder, 'account:email'],
  [SessionStrings.PasswordInputPlaceholder, 'account:password'],
  [KeyRecoveryStrings.KeyRecoveryLoginFlowReason, 'keyRecoveryRevalidateSession'],
  [KeyRecoveryStrings.KeyRecoveryPasswordRequired, 'keyRecoveryPasswordRequired'],
  [
    'Unable to find key for revision. Please enter the account password you may have used at the time of the revision.',
    'challengeLegacyRevision',
  ],
])

const keyRecoveryHeadings = {
  [KeyParamsOrigination.EmailChange]: 'keyRecoveryAfterEmailChange',
  [KeyParamsOrigination.PasswordChange]: 'keyRecoveryAfterPasswordChange',
  [KeyParamsOrigination.Registration]: 'keyRecoveryAtRegistration',
  [KeyParamsOrigination.ProtocolUpgrade]: 'keyRecoveryAtEncryptionUpgrade',
  [KeyParamsOrigination.PasscodeChange]: 'keyRecoveryAfterPasscodeChange',
  [KeyParamsOrigination.PasscodeCreate]: 'keyRecoveryAtPasscodeCreation',
} as const satisfies Record<KeyParamsOrigination, string>

export function keyRecoveryChallengeHeading(
  prompt: KeyRecoveryPrompt | undefined,
  t: TFunction<'auth'>,
  locale: string,
): string | undefined {
  if (!prompt) {
    return undefined
  }
  const { origination, createdAt } = prompt
  if (origination && createdAt && Number.isFinite(createdAt.getTime())) {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(createdAt)
    return t(keyRecoveryHeadings[origination], { date })
  }
  return t(
    origination === KeyParamsOrigination.PasscodeCreate || origination === KeyParamsOrigination.PasscodeChange
      ? 'challengeEnterPasscode'
      : 'challengeAccountPassword',
  )
}

export function challengeMessageKey(message: string | undefined): string | undefined {
  return message === undefined ? undefined : messageKeys.get(message)
}

const vaultHeadings = [
  { prefix: ChallengeStrings.UnlockVault(''), key: 'sharing:vaultCardUnlockNamed' },
  { prefix: ChallengeStrings.DeleteVault(''), key: 'sharing:vaultCardDeleteNamed' },
] as const

export function namedVaultChallengeHeading(challenge: Pick<Challenge, 'reason' | 'heading' | 'subheading'>) {
  const { reason, heading, subheading } = challenge
  if (reason !== ChallengeReason.Custom || !heading || subheading !== ChallengeStrings.EnterVaultPassword) {
    return undefined
  }

  const match = vaultHeadings.find(({ prefix }) => heading.startsWith(prefix))
  return match && { key: match.key, name: heading.slice(match.prefix.length) }
}
