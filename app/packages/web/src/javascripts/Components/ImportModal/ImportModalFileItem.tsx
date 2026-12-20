import { ImportModalController, ImportModalFile } from '@/Components/ImportModal/ImportModalController'
import { classNames, ContentType } from '@standardrednotes/snjs'
import { ConversionResult, Importer, ImportFileReadError } from '@standardrednotes/ui-services'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useState } from 'react'
import Icon from '../Icon/Icon'
import { Disclosure, DisclosureContent, DisclosureProvider } from '@ariakit/react'
import { useTranslation } from 'react-i18next'
import { describeImportFailure, describeImportFailureName } from './importFailureCopy'

const NoteImportTypeColors: Record<string, string> = {
  evernote: 'bg-[#14cc45] text-[#000]',
  simplenote: 'bg-[#3360cc] text-default',
  'google-keep': 'bg-[#fbbd00] text-[#000]',
  onenote: 'bg-[#7719aa] text-default',
  'zoho-notebook': 'bg-[#f9b21d] text-[#000]',
  aegis: 'bg-[#0d47a1] text-default',
  plaintext: 'bg-default border border-border',
  html: 'bg-accessory-tint-2',
  super: 'bg-accessory-tint-1 text-accessory-tint-1',
  'standard-notes-backup': 'bg-info text-info-contrast',
  'csv-markdown': 'bg-default border border-border',
  'csv-spreadsheet': 'bg-accessory-tint-3 text-accessory-tint-3',
}

const NoteImportTypeIcons: Record<string, string> = {
  evernote: 'evernote',
  simplenote: 'simplenote',
  'google-keep': 'gkeep',
  onenote: 'rich-text',
  'zoho-notebook': 'rich-text',
  aegis: 'aegis',
  plaintext: 'plain-text',
  html: 'rich-text',
  super: 'file-doc',
  'standard-notes-backup': 'archive',
  'csv-markdown': 'toc',
  'csv-spreadsheet': 'spreadsheets',
}

const countSuccessfulItemsByGroup = (successful: ConversionResult['successful']) => {
  let notes = 0
  let tags = 0
  let files = 0

  for (const item of successful) {
    if (item.content_type === ContentType.TYPES.Note) {
      notes++
    } else if (item.content_type === ContentType.TYPES.Tag) {
      tags++
    } else if (item.content_type === ContentType.TYPES.File) {
      files++
    }
  }

  return {
    notes,
    tags,
    files,
  }
}

const ImportErroredAccordion = ({ errored }: { errored: ConversionResult['errored'] }) => {
  const { t, i18n } = useTranslation('settings')
  const indexFormat = new Intl.NumberFormat(i18n.resolvedLanguage)
  return (
    <DisclosureProvider>
      <Disclosure>
        <div className="flex items-center gap-1">
          <Icon type="warning" className="text-danger flex-shrink-0" size="small" />
          {t('importUiErrorItems', { count: errored.length })}
        </div>
      </Disclosure>
      <DisclosureContent className="w-full overflow-hidden ps-5">
        {errored.map((item, index) => (
          <div className="flex w-full items-center gap-1 overflow-hidden" key={index}>
            <span>{indexFormat.format(index + 1)}.</span>
            <bdi className="overflow-hidden font-semibold text-ellipsis whitespace-nowrap">
              {describeImportFailureName(item, t)}
            </bdi>
            <bdi className="overflow-hidden text-ellipsis whitespace-nowrap">
              {describeImportFailure(item.error, t)}
            </bdi>
          </div>
        ))}
      </DisclosureContent>
    </DisclosureProvider>
  )
}

const ImportFinishedStatus = ({ file }: { file: ImportModalFile }) => {
  const { t, i18n } = useTranslation(['settings', 'navigation', 'files'])
  if (file.status !== 'finished') {
    return null
  }

  const { notes, tags, files } = countSuccessfulItemsByGroup(file.successful)

  const groupedCounts = [
    { count: notes, type: t('navigation:notes') },
    { count: tags, type: t('navigation:tags') },
    { count: files, type: t('files:attachmentListTitle') },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, type }) => t('importUiCountDetails', { count, type }))
  const status = new Intl.ListFormat(i18n.resolvedLanguage, { type: 'unit', style: 'short' }).format(groupedCounts)

  return (
    <>
      {file.successful.length > 0 && (
        <div className="flex items-center gap-1">
          <Icon type="check-circle-filled" className="text-success flex-shrink-0" size="small" />
          <span>
            {t('importUiImported', { count: file.successful.length })}
            {status && ` · ${status}`}
          </span>
        </div>
      )}
      {file.errored.length > 0 && <ImportErroredAccordion errored={file.errored} />}
    </>
  )
}

const ImportModalFileItem = ({
  file,
  updateFile,
  removeFile,
  importer,
}: {
  file: ImportModalFile
  updateFile: ImportModalController['updateFile']
  removeFile: ImportModalController['removeFile']
  importer: Importer
}) => {
  const { t } = useTranslation('settings')
  const [isDetectingService, setIsDetectingService] = useState(false)
  const [changingService, setChangingService] = useState(false)
  const [detectionError, setDetectionError] = useState<ImportFileReadError>()

  const setFileService = useCallback(
    async (service: string | null) => {
      if (!service) {
        setChangingService(true)
      } else {
        setDetectionError(undefined)
      }
      updateFile({
        ...file,
        service,
        status: 'pending',
      })
    },
    [file, updateFile],
  )

  useEffect(() => {
    const detect = async () => {
      setIsDetectingService(true)
      try {
        const detectedService = await importer.detectService(file.file)
        void setFileService(detectedService)
      } catch (error) {
        if (error instanceof ImportFileReadError) {
          setDetectionError(error)
        }
        void setFileService(null)
      } finally {
        setIsDetectingService(false)
      }
    }
    if (file.service === undefined) {
      void detect()
    }
  }, [file, importer, setFileService])

  return (
    <div
      className={classNames(
        'flex gap-2 overflow-hidden px-2 py-2.5',
        file.service == null ? 'flex-col items-start md:flex-row md:items-center' : 'items-center',
      )}
    >
      <div className="me-auto flex w-full items-center">
        {file.service && (
          <div className={classNames('me-4 rounded p-2', NoteImportTypeColors[file.service])}>
            <Icon type={NoteImportTypeIcons[file.service]} size="medium" />
          </div>
        )}
        <div className="flex w-full flex-col overflow-hidden">
          <div>
            <bdi>{file.file.name}</bdi>
          </div>
          {isDetectingService ? (
            <div className="text-xs opacity-75" role="status">
              {t('importUiDetect')}
            </div>
          ) : (
            <div className={classNames(file.status !== 'finished' && 'line-clamp-3', 'w-full text-xs opacity-75')}>
              {file.status === 'pending' &&
                (detectionError ? (
                  <span role="alert">{describeImportFailure(detectionError, t)}</span>
                ) : (
                  t(file.service ? 'importUiReady' : 'importUiDetectFailed')
                ))}
              {file.status === 'parsing' && t('importUiParsing')}
              {file.status === 'importing' && t('importPlanApplying')}
              {file.status === 'uploading-files' && t('importUiUploading')}
              {file.status === 'error' && <bdi>{describeImportFailure(file.error, t)}</bdi>}
              <ImportFinishedStatus file={file} />
            </div>
          )}
        </div>
      </div>
      {file.status === 'pending' && (
        <div className="flex items-center">
          {changingService ? (
            <>
              <form
                className="flex items-center"
                onSubmit={(event) => {
                  event.preventDefault()
                  const form = event.target as HTMLFormElement
                  const service = form.elements[0] as HTMLSelectElement
                  void setFileService(service.value)
                  setChangingService(false)
                }}
              >
                <select
                  aria-label={t('importUiChoose')}
                  className="border-border bg-default me-2 rounded border px-2 py-1 text-sm"
                  defaultValue={file.service ? file.service : undefined}
                >
                  <option value="evernote">Evernote</option>
                  <option value="simplenote">Simplenote</option>
                  <option value="google-keep">Google Keep</option>
                  <option value="onenote">{t('importUiOneNote')}</option>
                  <option value="zoho-notebook">{t('importUiZoho')}</option>
                  <option value="aegis">Aegis</option>
                  <option value="plaintext">{t('importUiPlain')}</option>
                  <option value="html">HTML</option>
                  <option value="super">{t('importUiSuperNote')}</option>
                  <option value="csv-markdown">{t('importUiMarkdownCsv')}</option>
                  <option value="csv-spreadsheet">{t('importUiSpreadsheetCsv')}</option>
                  <option value="standard-notes-backup">{t('importUiSourceBackup')}</option>
                </select>
                <button
                  aria-label={t('importUiChoose')}
                  type="submit"
                  className="border-border bg-default hover:bg-contrast rounded border p-1.5"
                >
                  <Icon type="check" size="medium" />
                </button>
              </form>
              <button
                aria-label={t('common:cancel')}
                className="border-border bg-default hover:bg-contrast ms-2 rounded border p-1.5"
                onClick={() => {
                  setChangingService(false)
                }}
              >
                <Icon type="close" size="medium" />
              </button>
            </>
          ) : (
            <button
              aria-label={t('importUiChange')}
              className="border-border bg-default hover:bg-contrast rounded border p-1.5"
              onClick={() => {
                setChangingService(true)
              }}
            >
              <Icon type="settings" size="medium" />
            </button>
          )}
          <button
            aria-label={t('common:remove')}
            className="border-border bg-default hover:bg-contrast ms-2 rounded border p-1.5"
            onClick={() => {
              removeFile(file.id)
            }}
          >
            <Icon type="trash" size="medium" />
          </button>
        </div>
      )}
      {file.status === 'finished' && file.successful.length > 0 && file.errored.length === 0 && (
        <Icon type="check-circle-filled" className="text-success flex-shrink-0" />
      )}
      {file.status === 'error' && <Icon type="warning" className="text-danger flex-shrink-0" />}
    </div>
  )
}

export default observer(ImportModalFileItem)
