import { FilesController } from '@/Controllers/FilesController'
import { VideoRecorder } from '@/Controllers/Moments/VideoRecorder'
import { useTranslation } from 'react-i18next'
import { useCameraPreview, useCaptureUrl } from './useCameraPreview'
import { classNames } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useRef, useState } from 'react'
import Icon from '../Icon/Icon'
import DecoratedInput from '../Input/DecoratedInput'
import Modal from '../Modal/Modal'

type Props = {
  filesController: FilesController
  close: () => void
}

const VideoCaptureModal = ({ filesController, close }: Props) => {
  const { t, i18n } = useTranslation('files')
  const [fileName, setFileName] = useState(() =>
    new Date().toLocaleString(i18n.language, { dateStyle: 'long', timeStyle: 'short' }),
  )
  const fileNameInputRef = useRef<HTMLInputElement>(null)
  const [capturedVideo, setCapturedVideo] = useState<File>()
  const [captureFailed, setCaptureFailed] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const fileNameAtOpen = useRef(fileName)
  const makeRecorder = useCallback(() => new VideoRecorder(fileNameAtOpen.current), [])
  const { previewRef, recorder, error, retry } = useCameraPreview(
    makeRecorder,
    !capturedVideo,
    'captureVideoPermission',
  )
  const capturedUrl = useCaptureUrl(capturedVideo)

  const startRecording = useCallback(async () => {
    if (!recorder) {
      return
    }
    setCaptureFailed(false)
    try {
      await recorder.startRecording()
      setIsRecording(true)
    } catch {
      setCaptureFailed(true)
    }
  }, [recorder])

  const saveVideo = useCallback(() => {
    if (!fileName) {
      fileNameInputRef.current?.focus()
      return
    }
    if (!capturedVideo) {
      return
    }
    const namedFile = new File([capturedVideo], fileName, {
      type: capturedVideo.type,
    })
    void filesController.uploadNewFile(namedFile)
    close()
  }, [capturedVideo, close, fileName, filesController])

  const stopRecording = async () => {
    if (!recorder) {
      return
    }
    try {
      setCapturedVideo(await recorder.stop())
    } catch {
      setCaptureFailed(true)
    } finally {
      setIsRecording(false)
    }
  }

  const retryRecording = () => {
    setCapturedVideo(undefined)
    setCaptureFailed(false)
    retry()
  }

  return (
    <Modal
      title={t('notes:recordVideo')}
      close={close}
      actions={[
        {
          label: t('common:cancel'),
          onClick: close,
          type: 'cancel',
          mobileSlot: 'left',
        },
        {
          label: t('notes:audioRecorderRecord'),
          onClick: startRecording,
          disabled: !recorder,
          type: 'primary',
          mobileSlot: 'right',
          hidden: !!capturedVideo || isRecording,
        },
        {
          label: t('notes:audioRecorderStop'),
          onClick: stopRecording,
          type: 'primary',
          mobileSlot: 'right',
          hidden: !!capturedVideo || !isRecording,
        },
        {
          label: t('captureRetry'),
          onClick: retryRecording,
          type: 'secondary',
          hidden: !capturedVideo && !error && !captureFailed,
        },
        {
          label: t('common:upload'),
          onClick: saveVideo,
          type: 'primary',
          mobileSlot: 'right',
          hidden: !capturedVideo,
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
          {!recorder && !capturedVideo && !error && (
            <div role="status" className="mt-1 w-full">
              <div className="bg-contrast flex h-64 w-full items-center justify-center gap-2 rounded-md text-base">
                <Icon type="camera" className="text-neutral-300" />
                {t('sharing:cameraStarting')}
              </div>
            </div>
          )}
          {(error || captureFailed) && (
            <p role="alert" className="text-danger text-sm">
              {t(error ?? 'captureVideoFailed')}
            </p>
          )}
          {isRecording && <p role="status">{t('notes:audioRecorderRecording')}</p>}
          <div
            role="group"
            aria-label={t('captureLive')}
            className={classNames('mt-1 w-full', capturedVideo && 'hidden')}
            ref={previewRef}
          ></div>
          {capturedVideo && (
            <div className="mt-1 w-full">
              <video src={capturedUrl} aria-label={t('captureVideoAlt')} controls />
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default observer(VideoCaptureModal)
