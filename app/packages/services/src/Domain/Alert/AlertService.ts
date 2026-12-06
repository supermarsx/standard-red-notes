import { ClientDisplayableError } from '@standardnotes/responses'
import {
  CHANGING_PASSCODE,
  DO_NOT_CLOSE_APPLICATION,
  ErrorAlertStrings,
  ProtocolUpgradeStrings,
  REMOVING_PASSCODE,
  SessionStrings,
  SETTING_PASSCODE,
  UPGRADING_ENCRYPTION,
} from '../Strings/Messages'

/* istanbul ignore file */

export enum ButtonType {
  Info = 0,
  Danger = 1,
}

export type DismissBlockingDialog = () => void

const protectionProgressTitles = {
  addPasscode: SETTING_PASSCODE,
  changePasscode: CHANGING_PASSCODE,
  removePasscode: REMOVING_PASSCODE,
  upgradeAccountEncryption: UPGRADING_ENCRYPTION,
  upgradeLocalEncryption: ProtocolUpgradeStrings.UpgradingPasscode,
}

const encryptionUpgradeMessages = {
  accountUpgraded: ProtocolUpgradeStrings.SuccessAccount,
  localUpgraded: ProtocolUpgradeStrings.SuccessPasscodeOnly,
  failed: ProtocolUpgradeStrings.Fail,
}

export type ProtectionOperation = keyof typeof protectionProgressTitles
export type EncryptionUpgradeOutcome = keyof typeof encryptionUpgradeMessages

export abstract class AlertService {
  abstract confirm(
    text: string,
    title?: string,
    confirmButtonText?: string,
    confirmButtonType?: ButtonType,
    cancelButtonText?: string,
  ): Promise<boolean>

  abstract confirmV2(dto: {
    text: string
    title?: string
    confirmButtonText?: string
    confirmButtonType?: ButtonType
    cancelButtonText?: string
  }): Promise<boolean>

  abstract alert(text: string, title?: string, closeButtonText?: string): Promise<void>

  abstract alertV2(dto: { text: string; title?: string; closeButtonText?: string }): Promise<void>

  abstract blockingDialog(text: string, title?: string): DismissBlockingDialog | Promise<DismissBlockingDialog>

  confirmUnsyncedSignOut(count: number): Promise<boolean> {
    const items = count === 1 ? 'item' : 'items'
    return this.confirm(
      `Unsynced ${items}: ${count}. If you sign out, these changes will be lost forever. Are you sure you want to sign out?`,
    )
  }

  notifySessionRevoked(): Promise<void> {
    return this.alert(SessionStrings.CurrentSessionRevoked)
  }

  notifyStorageDecryptionFailed(): Promise<void> {
    return this.alert(ErrorAlertStrings.StorageDecryptErrorBody, ErrorAlertStrings.StorageDecryptErrorTitle)
  }

  notifyEncryptionUpgradeOutcome(outcome: EncryptionUpgradeOutcome): Promise<void> {
    return this.alert(encryptionUpgradeMessages[outcome])
  }

  showProtectionProgress(operation: ProtectionOperation): DismissBlockingDialog | Promise<DismissBlockingDialog> {
    return this.blockingDialog(DO_NOT_CLOSE_APPLICATION, protectionProgressTitles[operation])
  }

  showErrorAlert(error: ClientDisplayableError): Promise<void> {
    return this.alert(error.text, error.title)
  }
}
