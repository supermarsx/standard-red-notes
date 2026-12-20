import { FilesController } from '@/Controllers/FilesController'
import { PhotoRecorder } from '@/Controllers/Moments/PhotoRecorder'
import { useTranslation } from 'react-i18next'
import { useCameraPreview, useCaptureUrl } from './useCameraPreview'
import { classNames } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useRef, useState } from 'react'
import Dropdown from '../Dropdown/Dropdown'
import Icon from '../Icon/Icon'
import DecoratedInput from '../Input/DecoratedInput'
import Modal from '../Modal/Modal'

type Props = {
  filesController: FilesController
  close: () => void
}

const createPhotoRecorder = () => new PhotoRecorder()

const PhotoCaptureModal = ({ filesController, close }: Props) => {
  const { t, i18n } = useTranslation('files')
  const [fileName, setFileName] = useState(() =>
    new Date().toLocaleString(i18n.language, { dateStyle: 'long', timeStyle: 'short' }),
  )
  const fileNameInputRef = useRef<HTMLInputElement>(null)
  const [capturedPhoto, setCapturedPhoto] = useState<File>()
  const [captureFailed, setCaptureFailed] = useState(false)
  const [switchingDevice, setSwitchingDevice] = useState(false)
  const { previewRef, recorder, error, retry } = useCameraPreview(
    createPhotoRecorder,
    !capturedPhoto,
    'capturePhotoPermission',
  )
  const capturedUrl = useCaptureUrl(capturedPhoto)

  const takePhoto = useCallback(async () => {
    if (!recorder) {
      return
    }

    setCaptureFailed(false)
    try {
      const file = await recorder.takePhoto(fileName)
      if (file) {
        setCapturedPhoto(file)
      } else {
        setCaptureFailed(true)
      }
    } catch {
      setCaptureFailed(true)
    }
  }, [fileName, recorder])

  const devicesAsDropdownItems =
    recorder?.devices.map((device) => ({
      label: device.label || t('captureDevice', { id: device.deviceId.slice(0, 10) }),
      value: device.deviceId,
    })) ?? []

  const selectDevice = async (id: string) => {
    if (!recorder) {
      return
    }
    setSwitchingDevice(true)
    setCaptureFailed(false)
    try {
      await recorder.setDevice(id)
    } catch {
      setCaptureFailed(true)
    } finally {
      setSwitchingDevice(false)
    }
  }

  const savePhoto = useCallback(() => {
    if (!fileName) {
      fileNameInputRef.current?.focus()
      return
    }
    if (!capturedPhoto) {
      return
    }
    const file =
      capturedPhoto.name === fileName
        ? capturedPhoto
        : new File([capturedPhoto], fileName, { type: capturedPhoto.type })
    void filesController.uploadNewFile(file)
    close()
  }, [capturedPhoto, close, fileName, filesController])

  const retryPhoto = () => {
    setCapturedPhoto(undefined)
    setCaptureFailed(false)
    retry()
  }
  return (
    <Modal
      title={t('notes:takePhoto')}
      close={close}
      actions={[
        {
          label: t('capturePhoto'),
          onClick: takePhoto,
          disabled: !recorder || switchingDevice,
          type: 'primary',
          mobileSlot: 'right',
          hidden: !!capturedPhoto,
        },
        {
          label: t('common:upload'),
          onClick: savePhoto,
          type: 'primary',
          mobileSlot: 'right',
          hidden: !capturedPhoto,
        },
        {
          label: t('common:cancel'),
          onClick: close,
          type: 'cancel',
          mobileSlot: 'left',
        },
        {
          label: t('captureRetry'),
          onClick: retryPhoto,
          hidden: !recorder && !capturedPhoto && !error,
          type: 'secondary',
        },
      ]}
    >
      <div className="px-4 py-4">
        <div className="mb-4 flex flex-col">
          <label className="text-neutral text-sm font-medium">
            {t('captureFileName')}
            <DecoratedInput
              className={{
                container: 'mt-1',
              }}
              value={fileName}
              onChange={(fileName) => setFileName(fileName)}
              ref={fileNameInputRef}
            />
          </label>
        </div>
        <div className="mt-2">
          <div className="text-neutral text-sm font-medium">{t('capturePreview')}</div>
          {!recorder && !capturedPhoto && !error && (
            <div role="status" className="mt-1 w-full">
              <div className="bg-contrast flex h-64 w-full items-center justify-center gap-2 rounded-md text-base">
                <Icon type="camera" className="text-neutral-300" />
                {t('sharing:cameraStarting')}
              </div>
            </div>
          )}
          {(error || captureFailed) && (
            <p role="alert" className="text-danger text-sm">
              {t(error ?? 'captureFailed')}
            </p>
          )}
          <div
            role="group"
            aria-label={t('captureLive')}
            className={classNames('mt-1 w-full', capturedPhoto && 'hidden')}
            ref={previewRef}
          ></div>
          {capturedPhoto && (
            <div className="mt-1 w-full">
              <img src={capturedUrl} alt={t('capturePhotoAlt')} />
            </div>
          )}
        </div>
        {recorder && devicesAsDropdownItems.length > 1 && !capturedPhoto && (
          <div className="mt-4">
            <label className="text-neutral text-sm font-medium">
              {t('captureCamera')}
              <Dropdown
                label={t('captureCamera')}
                items={devicesAsDropdownItems}
                disabled={switchingDevice}
                value={recorder.selectedDevice.deviceId}
                onChange={(value: string) => {
                  void selectDevice(value)
                }}
                classNameOverride={{
                  wrapper: 'mt-1',
                }}
              />
            </label>
          </div>
        )}
      </div>
    </Modal>
  )
}

export default observer(PhotoCaptureModal)
