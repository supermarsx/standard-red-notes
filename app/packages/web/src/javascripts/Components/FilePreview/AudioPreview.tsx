import { FilesController } from '@/Controllers/FilesController'
import { NoPreviewIllustration } from '@standardrednotes/icons'
import { FileItem } from '@standardrednotes/snjs'
import { useState } from 'react'
import Button from '../Button/Button'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import { useTranslation } from 'react-i18next'

type Props = {
  file: FileItem
  filesController: FilesController
  objectUrl: string
}

/**
 * In-app player for audio file attachments (audio/* mime types: mp3, ogg, wav,
 * m4a, webm, etc.). Renders an HTML5 <audio controls> element fed by the object
 * URL the viewer already created from the decrypted file bytes (cleanup of that
 * URL is handled by the parent PreviewComponent on unmount).
 *
 * Mirroring VideoPreview: some formats only play when the mime type is provided
 * via a <source type> tag (object URLs carry no extension), while others only
 * play with a bare src. We try <source type> first and fall back to src, then to
 * a download prompt if the browser can't decode the audio at all.
 */
const AudioPreview = ({ file, filesController, objectUrl }: Props) => {
  const { t } = useTranslation('files')
  const [showError, setShowError] = useState(false)
  const [shouldTryFallback, setShouldTryFallback] = useState(false)

  if (showError) {
    return (
      <div className="flex flex-grow flex-col items-center justify-center" data-super-widget-layout="compact">
        <NoPreviewIllustration className="mb-4 h-30 w-30" />
        <div className="mb-2 text-base font-bold">{t('audioCannotBePlayed')}</div>
        <div className="text-passive-0 mb-4 max-w-[35ch] text-center text-sm">{t('downloadToListen')}</div>
        <Button
          primary
          onClick={() => {
            filesController
              .handleFileAction({
                type: FileItemActionType.DownloadFile,
                payload: { file },
              })
              .catch(console.error)
          }}
        >
          {t('common:download')}
        </Button>
      </div>
    )
  }

  if (shouldTryFallback) {
    return (
      <div className="flex h-full w-full items-center justify-center p-4" data-super-widget-layout="compact">
        <audio
          className="w-full max-w-2xl"
          controls
          src={objectUrl}
          onError={() => {
            setShowError(true)
            setShouldTryFallback(false)
          }}
        />
      </div>
    )
  }

  return (
    <div className="flex h-full w-full items-center justify-center p-4" data-super-widget-layout="compact">
      <audio
        className="w-full max-w-2xl"
        controls
        onError={() => {
          setShouldTryFallback(true)
        }}
      >
        <source src={objectUrl} type={file.mimeType} />
      </audio>
    </div>
  )
}

export default AudioPreview
