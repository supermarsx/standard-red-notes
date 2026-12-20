import { FilesController } from '@/Controllers/FilesController'
import { NoPreviewIllustration } from '@standardrednotes/icons'
import { FileItem } from '@standardrednotes/snjs'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import Button from '../Button/Button'
import { useTranslation } from 'react-i18next'

type Props = {
  file: FileItem
  filesController: FilesController
  isFilePreviewable: boolean
  tryAgainCallback: () => void
  errorMessage?: string
  errorDetail?: string
}

const FilePreviewError = ({
  file,
  filesController,
  isFilePreviewable,
  tryAgainCallback,
  errorMessage,
  errorDetail,
}: Props) => {
  const { t } = useTranslation('files')
  return (
    <div className="flex flex-grow flex-col items-center justify-center">
      <NoPreviewIllustration className="mb-4 h-30 w-30" />
      <div className="mb-2 text-base font-bold">{t('fileCannotBePreviewed')}</div>
      <div className="text-passive-0 mb-4 max-w-[45ch] text-center text-sm break-words">
        <div role={errorMessage ? 'alert' : undefined}>
          {errorMessage || t(isFilePreviewable ? 'errorLoadingFile' : 'downloadToView')}
        </div>
        {errorDetail && (
          <details className="mt-2">
            <summary className="cursor-pointer">{t('fileTechnicalDetails')}</summary>
            <bdi>{errorDetail}</bdi>
          </details>
        )}
      </div>
      {isFilePreviewable ? (
        <div className="flex items-center gap-3">
          <Button
            primary
            onClick={() => {
              tryAgainCallback()
            }}
          >
            {t('tryAgain')}
          </Button>
          <Button
            onClick={() => {
              filesController
                .handleFileAction({
                  type: FileItemActionType.DownloadFile,
                  payload: {
                    file,
                  },
                })
                .catch(console.error)
            }}
          >
            {t('common:download')}
          </Button>
        </div>
      ) : (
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
      )}
    </div>
  )
}

export default FilePreviewError
