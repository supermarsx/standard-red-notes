import { WebAlertService } from '@standardnotes/ui-services'
import type { EncryptionUpgradeOutcome, ProtectionOperation } from '@standardnotes/services'
import i18n from '@/Internationalization/i18n'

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

export class LocalizedWebAlertService extends WebAlertService {
  override confirmUnsyncedSignOut(count: number): Promise<boolean> {
    return this.confirm(
      i18n.t('settings:workspaceRemovalUnsynced', { count }),
      i18n.t('account:signOut'),
      i18n.t('account:signOut'),
    )
  }

  override notifySessionRevoked(): Promise<void> {
    return this.alert(i18n.t('settings:sessionRevokedNotice'))
  }

  override notifyStorageDecryptionFailed(): Promise<void> {
    return this.alert(
      i18n.t('settings:storageDecryptionFailedDetail', { email: 'help@standardnotes.com' }),
      i18n.t('settings:storageDecryptionFailedTitle'),
    )
  }

  override notifyEncryptionUpgradeOutcome(outcome: EncryptionUpgradeOutcome): Promise<void> {
    return this.alert(i18n.t(encryptionUpgradeKeys[outcome]))
  }

  override showProtectionProgress(operation: ProtectionOperation): () => void {
    return this.blockingDialog(i18n.t('settings:protectionKeepAppOpen'), i18n.t(protectionProgressKeys[operation]))
  }
}
