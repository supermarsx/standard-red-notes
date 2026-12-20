import { formatSizeToReadableString } from '@standardrednotes/filepicker'
import type { FileItem } from '@standardrednotes/snjs'
import { FunctionComponent } from 'react'
import Icon from '@/Components/Icon/Icon'
import { useTranslation } from 'react-i18next'

type Props = {
  file: FileItem
}

const FilePreviewInfoPanel: FunctionComponent<Props> = ({ file }) => {
  const { t, i18n } = useTranslation('files')
  const locale = i18n.resolvedLanguage ?? i18n.language
  return (
    <div className="flex min-w-70 flex-col p-4">
      <div className="mb-4 flex items-center">
        <Icon type="info" className="me-2" />
        <div className="font-semibold">{t('fileInformation')}</div>
      </div>
      <div className="mb-3">
        <span className="font-semibold">{t('type')}</span> <bdi dir="ltr">{file.mimeType}</bdi>
      </div>
      <div className="mb-3">
        <span className="font-semibold">{t('decryptedSize')}</span>{' '}
        {formatSizeToReadableString(file.decryptedSize, locale)}
      </div>
      <div className="mb-3">
        <span className="font-semibold">{t('encryptedSize')}</span>{' '}
        {formatSizeToReadableString(file.encryptedSize, locale)}
      </div>
      <div className="mb-3">
        <span className="font-semibold">{t('created')}</span> {file.created_at.toLocaleString(locale)}
      </div>
      <div className="mb-3">
        <span className="font-semibold">{t('lastModified')}</span> {file.userModifiedDate.toLocaleString(locale)}
      </div>
      {file.description && (
        <div className="mb-3">
          <div className="font-semibold">{t('fileDescription')}</div>
          <p className="mt-1 break-words whitespace-pre-wrap" dir="auto">
            {file.description}
          </p>
        </div>
      )}
      <div>
        <span className="font-semibold">{t('fileId')}</span> <bdi dir="ltr">{file.uuid}</bdi>
      </div>
    </div>
  )
}

export default FilePreviewInfoPanel
