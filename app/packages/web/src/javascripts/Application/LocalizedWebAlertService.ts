import { WebAlertService } from '@standardrednotes/ui-services'
import {
  ButtonType,
  SignInStrings,
  type ComponentNotice,
  type DeleteFileFailure,
  type EncryptionUpgradeOutcome,
  type KeyRecoveryNotice,
  type OperationFailure,
  type ProtectionOperation,
  type VaultMoveFailure,
} from '@standardrednotes/services'
import { escapeHtmlString } from '@standardrednotes/utils'
import i18n from '@/Internationalization/i18n'
import { fileDeletionCopy } from '@/Utils/FileErrorMessage'

const protectionProgressKeys = {
  addPasscode: 'settings:protectionAddingPasscode',
  changePasscode: 'settings:protectionChangingPasscode',
  removePasscode: 'settings:protectionRemovingPasscode',
  upgradeAccountEncryption: 'settings:protectionUpgradingAccount',
  upgradeLocalEncryption: 'settings:protectionUpgradingLocal',
} as const satisfies Record<ProtectionOperation, string>

const encryptionUpgradeKeys = {
  accountUpgraded: 'settings:protectionAccountUpgraded',
  localUpgraded: 'settings:protectionLocalUpgraded',
  failed: 'settings:protectionUpgradeFailed',
} as const satisfies Record<EncryptionUpgradeOutcome, string>

const operationFailureKeys = {
  crossVaultLink: 'errors:crossVaultLink',
  revisionMissingKey: 'errors:revisionMissingKey',
  revisionMissingMetadata: 'errors:revisionMissingMetadata',
  extensionAction: 'errors:extensionActionFailed',
} as const satisfies Record<OperationFailure, string>

const keyRecoveryNoticeKeys = {
  credentialsUpdated: 'auth:keyRecoveryCredentialsUpdated',
  incorrectCredentials: 'auth:keyRecoveryIncorrectCredentials',
  passcodeRequired: 'auth:keyRecoveryPasscodeRequired',
  unableToRecover: 'auth:keyRecoveryUnableToRecover',
  keyRecovered: 'auth:keyRecoveryRecovered',
} as const satisfies Record<KeyRecoveryNotice, string>

const magicLinkFailureKeys = new Map([
  [SignInStrings.MagicLinkDeliveryFailed, 'auth:signInMagicLinkDeliveryFailed'],
  ['Could not deliver the magic-link verification code. Please try again.', 'auth:signInMagicLinkDeliveryFailed'],
  ['Could not generate magic link code.', 'auth:signInMagicLinkDeliveryFailed'],
  ['Email delivery is not configured. Magic-link sign-in is unavailable.', 'auth:signInMagicLinkUnavailable'],
  ['An email is required to request a verification code.', 'auth:signInMagicLinkAddressRequired'],
  ['Could not generate magic link code: missing user identifier.', 'auth:signInMagicLinkAddressRequired'],
  ['Too many requests. Please wait a moment and try again.', 'auth:signInRateLimited'],
])

export class LocalizedWebAlertService extends WebAlertService {
  override confirmEditorChange(): Promise<boolean> {
    return this.confirm(
      () => i18n.t('notes:noteTypePickerFormatWarning'),
      () => i18n.t('notes:noteTypePickerConfirmTitle'),
      () => i18n.t('notes:noteTypePickerConfirmAction'),
    )
  }

  override confirmComponentDeletion(count: number): Promise<boolean> {
    const key = count === 1 ? 'errors:componentDeleteOne' : 'errors:componentDeleteMany'
    return this.confirm(() => i18n.t(key, { count }))
  }

  override notifyComponentIssue(notice: ComponentNotice): Promise<void> {
    const editingDisabled = () => i18n.t('notes:editingDisabled')
    switch (notice.kind) {
      case 'missing':
        return this.alert(
          () => i18n.t('errors:componentMissing', { id: escapeHtmlString(notice.identifier) }),
          () => i18n.t('errors:componentMissingTitle'),
        )
      case 'unreachable':
        return this.alert(() => i18n.t('errors:componentUnreachable', { name: escapeHtmlString(notice.name) }))
      case 'bridgeUnavailable':
        return this.alert(() => i18n.t('errors:componentBridgeUnavailable'))
      case 'readOnly':
        return this.alert(() => i18n.t('errors:componentReadOnly', { name: escapeHtmlString(notice.name) }))
      case 'lockedNote':
        return this.alert(() => i18n.t('errors:componentLockedNote'), editingDisabled)
      case 'lockedItems': {
        const key = notice.allNotes ? 'errors:componentLockedNotes' : 'errors:componentLockedItems'
        return this.alert(() => i18n.t(key, { count: notice.count }), editingDisabled)
      }
      case 'deletionTargetMissing':
        return this.alert(() => i18n.t('errors:componentDeletionTargetMissing'))
    }
  }

  override notifyOperationFailure(failure: OperationFailure): Promise<void> {
    return this.alert(() => i18n.t(operationFailureKeys[failure], { email: 'help@standardnotes.com' }))
  }

  override notifyVaultMoveFailure(failure: VaultMoveFailure): Promise<void> {
    const key = failure === 'linkedItems' ? 'sharing:vaultMoveLinkedItems' : 'sharing:vaultMoveSubtags'
    return this.alert(
      () => i18n.t(key),
      () => i18n.t('sharing:vaultMoveBlockedTitle'),
    )
  }

  override notifyKeyRecovery(notice: KeyRecoveryNotice): Promise<void> {
    return this.alert(
      () => i18n.t(keyRecoveryNoticeKeys[notice]),
      notice === 'passcodeRequired' ? () => i18n.t('auth:keyRecoveryPasscodeRequiredTitle') : undefined,
    )
  }

  override notifyFileCleanupPending(name: string, detail?: string): Promise<void> {
    return this.alert(() => {
      const message = i18n.t('errors:fileCleanupPending', { name: escapeHtmlString(name) })
      return detail
        ? `${message} ${i18n.t('files:fileDeletionServerDetail', { detail: escapeHtmlString(detail) })}`
        : message
    })
  }

  override async presentFileDeletionFailure(failure: DeleteFileFailure): Promise<boolean> {
    const t = i18n.getFixedT(null, 'files')
    const title = () => t('fileDeletionTitle')
    const body = () => {
      const { message, detail } = fileDeletionCopy(failure, t)
      return detail ? `${message} ${t('fileDeletionServerDetail', { detail: escapeHtmlString(detail) })}` : message
    }
    if (failure.offerLocalRemoval) {
      const promptKey = failure.kind === 'not-found' ? 'fileDeletionRemoveMissing' : 'fileDeletionRemoveRefused'
      return this.confirm(
        () => `${body()} ${t(promptKey)}`,
        title,
        () => t('fileDeletionRemoveAction'),
        ButtonType.Danger,
      )
    }
    await this.alert(body, title)
    return false
  }

  override confirmUnsyncedSignOut(count: number): Promise<boolean> {
    return this.confirm(
      () => i18n.t('settings:workspaceRemovalUnsynced', { count }),
      () => i18n.t('account:signOut'),
      () => i18n.t('account:signOut'),
    )
  }

  override notifySessionRevoked(): Promise<void> {
    return this.alert(() => i18n.t('settings:sessionRevokedNotice'))
  }

  override notifySessionRestored(): Promise<void> {
    return this.alert(() => i18n.t('auth:signInSessionRestored'))
  }

  override notifyIncorrectMfa(): Promise<void> {
    return this.alert(() => i18n.t('auth:signInIncorrectMfa'))
  }

  override notifyMagicLinkDeliveryFailed(detail: string): Promise<void> {
    const key = magicLinkFailureKeys.get(detail)
    return this.alert(() =>
      key ? i18n.t(key) : `${i18n.t('auth:signInMagicLinkDeliveryFailed')} ${escapeHtmlString(detail)}`,
    )
  }

  override notifyStorageDecryptionFailed(): Promise<void> {
    return this.alert(
      () => i18n.t('settings:storageDecryptionFailedDetail', { email: 'help@standardnotes.com' }),
      () => i18n.t('settings:storageDecryptionFailedTitle'),
    )
  }

  override notifyEncryptionUpgradeOutcome(outcome: EncryptionUpgradeOutcome): Promise<void> {
    return this.alert(() => i18n.t(encryptionUpgradeKeys[outcome]))
  }

  override showProtectionProgress(operation: ProtectionOperation): () => void {
    return this.blockingDialog(
      () => i18n.t('settings:protectionKeepAppOpen'),
      () => i18n.t(protectionProgressKeys[operation]),
    )
  }
}
