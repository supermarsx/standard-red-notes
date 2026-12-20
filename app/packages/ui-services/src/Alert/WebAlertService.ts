import { AlertService, ButtonType } from '@standardrednotes/services'
import { alertDialog, blockingDialog, confirmDialog, type DialogText } from './Functions'

export class WebAlertService extends AlertService {
  override confirmV2(dto: {
    text: string
    title?: string | undefined
    confirmButtonText?: string | undefined
    confirmButtonType?: ButtonType | undefined
    cancelButtonText?: string | undefined
  }): Promise<boolean> {
    return confirmDialog({
      text: dto.text,
      title: dto.title,
      confirmButtonText: dto.confirmButtonText,
      cancelButtonText: dto.cancelButtonText,
      confirmButtonStyle: dto.confirmButtonType === ButtonType.Danger ? 'danger' : 'info',
    })
  }

  override alertV2(dto: {
    text: string
    title?: string | undefined
    closeButtonText?: string | undefined
  }): Promise<void> {
    return alertDialog({ text: dto.text, title: dto.title, closeButtonText: dto.closeButtonText })
  }

  alert(text: DialogText, title?: DialogText, closeButtonText?: DialogText) {
    return alertDialog({ text, title, closeButtonText })
  }

  confirm(
    text: DialogText,
    title?: DialogText,
    confirmButtonText?: DialogText,
    confirmButtonType?: ButtonType,
    cancelButtonText?: DialogText,
  ): Promise<boolean> {
    return confirmDialog({
      text,
      title,
      confirmButtonText,
      cancelButtonText,
      confirmButtonStyle: confirmButtonType === ButtonType.Danger ? 'danger' : 'info',
    })
  }

  blockingDialog(text: DialogText, title?: DialogText) {
    return blockingDialog({ text, title })
  }
}
