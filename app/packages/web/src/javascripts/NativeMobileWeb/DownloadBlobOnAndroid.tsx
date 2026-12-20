import { getBase64FromBlob } from '@/Utils'
import { parseFileName, sanitizeFileName } from '@standardrednotes/utils'
import { MobileDeviceInterface } from '@standardrednotes/snjs'
import { ToastType, dismissToast } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

export const downloadBlobOnAndroid = async (
  mobileDevice: MobileDeviceInterface,
  blob: Blob,
  filename: string,
  showToast = true,
) => {
  const loadingToastId = showToast
    ? addLocalizedToast({ type: ToastType.Loading }, () => ({
        message: i18n.t('files:attachmentListDownloading', { name: filename }),
      }))
    : undefined
  const { name, ext } = parseFileName(filename)
  const sanitizedName = sanitizeFileName(name)
  const downloadName = `${sanitizedName}.${ext}`
  let downloaded: string | undefined
  try {
    const base64 = await getBase64FromBlob(blob)
    downloaded = await mobileDevice.downloadBase64AsFile(base64, downloadName)
  } finally {
    if (loadingToastId) {
      dismissToast(loadingToastId)
    }
  }
  if (!showToast) {
    return
  }
  addLocalizedToast({ type: downloaded ? ToastType.Success : ToastType.Error }, () => ({
    message: i18n.t(downloaded ? 'files:attachmentListDownloadedNamed' : 'files:downloadFileFailedNamed', {
      name: downloadName,
    }),
  }))
}
