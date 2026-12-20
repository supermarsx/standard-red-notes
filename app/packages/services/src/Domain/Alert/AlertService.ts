import { ClientDisplayableError } from '@standardrednotes/responses'
import { KeyRecoveryStrings } from '@standardrednotes/encryption'
import type { DeleteFileFailure } from '../Files/DeleteFileFailure'
import {
  CHANGING_PASSCODE,
  DO_NOT_CLOSE_APPLICATION,
  ErrorAlertStrings,
  ProtocolUpgradeStrings,
  REMOVING_PASSCODE,
  SessionStrings,
  SignInStrings,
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

const operationFailureMessages = {
  crossVaultLink: 'The items you are trying to link belong to different vaults and cannot be linked',
  revisionMissingKey: 'This revision is missing its key and cannot be recovered.',
  revisionMissingMetadata:
    'We were unable to decrypt this revision using your current keys, ' +
    'and this revision is missing metadata that would allow us to try different ' +
    'keys to decrypt it. This can likely be fixed with some manual intervention. ' +
    'Please email help@standardnotes.com for assistance.',
  extensionAction: 'An issue occurred while processing this action. Please try again.',
}

export type OperationFailure = keyof typeof operationFailureMessages

export const vaultMoveFailureMessages = {
  linkedItems:
    'This item is linked to other items that are not in the same vault. Please move those items to this vault first.',
  subtags:
    'One or more subtags are in other vaults. Please remove those subtags from the vaults or move them to this vault first.',
}

export type VaultMoveFailure = keyof typeof vaultMoveFailureMessages

const keyRecoveryNoticeMessages = {
  credentialsUpdated: KeyRecoveryStrings.KeyRecoveryRootKeyReplaced,
  incorrectCredentials: KeyRecoveryStrings.KeyRecoveryLoginFlowInvalidPassword,
  passcodeRequired: KeyRecoveryStrings.KeyRecoveryPasscodeRequiredText,
  unableToRecover: KeyRecoveryStrings.KeyRecoveryUnableToRecover,
  keyRecovered: KeyRecoveryStrings.KeyRecoveryKeyRecovered,
}

export type KeyRecoveryNotice = keyof typeof keyRecoveryNoticeMessages

export type ComponentNotice =
  | { kind: 'missing'; identifier: string }
  | { kind: 'unreachable' | 'readOnly'; name: string }
  | { kind: 'lockedItems'; count: number; allNotes: boolean }
  | { kind: 'bridgeUnavailable' | 'lockedNote' | 'deletionTargetMissing' }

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

  notifySessionRestored(): Promise<void> {
    return this.alert(SessionStrings.SessionRestored)
  }

  notifyIncorrectMfa(): Promise<void> {
    return this.alert(SignInStrings.IncorrectMfa)
  }

  notifyMagicLinkDeliveryFailed(detail: string): Promise<void> {
    return this.alert(detail)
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

  notifyOperationFailure(failure: OperationFailure): Promise<void> {
    return this.alert(operationFailureMessages[failure])
  }

  notifyVaultMoveFailure(failure: VaultMoveFailure): Promise<void> {
    return this.alertV2({ title: 'Cannot move item to vault', text: vaultMoveFailureMessages[failure] })
  }

  notifyKeyRecovery(notice: KeyRecoveryNotice): Promise<void> {
    const title = notice === 'passcodeRequired' ? KeyRecoveryStrings.KeyRecoveryPasscodeRequiredTitle : undefined
    return this.alert(keyRecoveryNoticeMessages[notice], title)
  }

  notifyFileCleanupPending(name: string, detail?: string): Promise<void> {
    return this.alert(
      `The file "${name}" was removed, but its stored data could not be deleted from the server (${detail || 'unknown error'}). ` +
        'It will be retried on your next sync.',
    )
  }

  confirmEditorChange(): Promise<boolean> {
    return this.confirm(
      'Doing so might result in minor formatting changes.',
      "Are you sure you want to change this note's type?",
      'Yes, change it',
    )
  }

  confirmComponentDeletion(count: number): Promise<boolean> {
    const noun = count === 1 ? 'item' : 'items'
    return this.confirm(`Are you sure you want to delete ${count} ${noun}?`)
  }

  notifyComponentIssue(notice: ComponentNotice): Promise<void> {
    switch (notice.kind) {
      case 'missing':
        return this.alert(
          `Unable to find component with ID ${notice.identifier}. Please restart the app and try again.`,
          'An unexpected error occurred',
        )
      case 'unreachable':
        return this.alert(
          `Standard Red Notes is trying to communicate with ${notice.name}, ` +
            'but an error is occurring. Please restart this extension and try again.',
        )
      case 'bridgeUnavailable':
        return this.alert(
          'A component is trying to communicate with Standard Red Notes, ' +
            'but there is an error establishing a bridge. Please restart the app and try again.',
        )
      case 'readOnly':
        return this.alert(`${notice.name} is trying to save, but it is in a locked state and cannot accept changes.`)
      case 'lockedNote':
        return this.alert('The note you are attempting to save has editing disabled', 'Note has Editing Disabled')
      case 'lockedItems': {
        const noun = notice.count === 1 ? 'item' : notice.allNotes ? 'notes' : 'items'
        const verb = notice.count === 1 ? 'has' : 'have'
        return this.alert(
          `${notice.count} ${noun} you are attempting to save ${verb} editing disabled.`,
          'Items have Editing Disabled',
        )
      }
      case 'deletionTargetMissing':
        return this.alert('The item you are trying to delete cannot be found.')
    }
  }

  /** Reports the failure and returns whether the user chose to remove the file entry. */
  async presentFileDeletionFailure(failure: DeleteFileFailure): Promise<boolean> {
    if (failure.offerLocalRemoval) {
      return this.confirm(failure.text, failure.title, 'Remove From Account', ButtonType.Danger)
    }
    await this.alert(failure.text, failure.title)
    return false
  }
}
