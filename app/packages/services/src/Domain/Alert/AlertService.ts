import { ClientDisplayableError } from '@standardnotes/responses'
import { SessionStrings } from '../Strings/Messages'

/* istanbul ignore file */

export enum ButtonType {
  Info = 0,
  Danger = 1,
}

export type DismissBlockingDialog = () => void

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

  showErrorAlert(error: ClientDisplayableError): Promise<void> {
    return this.alert(error.text, error.title)
  }
}
