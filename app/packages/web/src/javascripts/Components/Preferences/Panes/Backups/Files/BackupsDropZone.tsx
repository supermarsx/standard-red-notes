import { Title, Text, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { useCallback, useEffect, useMemo, useState, FunctionComponent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import Button from '@/Components/Button/Button'
import { FileBackupMetadataFile, FileBackupsConstantsV1, FileItem, FileHandleRead } from '@standardrednotes/snjs'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Icon from '@/Components/Icon/Icon'
import { ClassicFileReader, StreamingFileApi } from '@standardrednotes/filepicker'
import { alertDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import EncryptionStatusItem from '../../Security/EncryptionStatusItem'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'

type Props = {
  application: WebApplication
}

const BackupsDropZone: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation(['settings', 'common'])
  const [droppedFile, setDroppedFile] = useState<FileBackupMetadataFile | undefined>(undefined)
  const [decryptedFileItem, setDecryptedFileItem] = useState<FileItem | undefined>(undefined)
  const [binaryFile, setBinaryFile] = useState<FileHandleRead | undefined>(undefined)
  const [isSavingAsDecrypted, setIsSavingAsDecrypted] = useState(false)

  const fileSystem = useMemo(() => new StreamingFileApi(), [])

  useEffect(() => {
    if (!droppedFile) {
      return
    }
    let active = true
    void application.files
      .decryptBackupMetadataFile(droppedFile)
      .then((item) => {
        if (active) {
          setDecryptedFileItem(item)
          if (!item) {
            setDroppedFile(undefined)
          }
        }
      })
      .catch((error: unknown) => {
        console.error(error)
        if (active) {
          setDroppedFile(undefined)
          void alertDialog({ text: () => i18n.t('settings:localBackupMetadataFailed') })
        }
      })
    return () => {
      active = false
    }
  }, [droppedFile, application.files])

  const chooseRelatedBinaryFile = useCallback(async () => {
    const selection = await application.files.selectFile(fileSystem)

    if (selection === 'aborted' || selection === 'failed') {
      return
    }

    setBinaryFile(selection)
  }, [application, fileSystem])

  const downloadBinaryFileAsDecrypted = useCallback(async () => {
    if (!decryptedFileItem || !binaryFile) {
      return
    }

    setIsSavingAsDecrypted(true)

    try {
      const result = await application.files.readBackupFileAndSaveDecrypted(binaryFile, decryptedFileItem, fileSystem)
      if (result === 'success') {
        const name = decryptedFileItem.name
        void alertDialog({
          text: () => i18n.t('settings:localBackupFileRestored', { name, interpolation: { escapeValue: true } }),
        })
        setBinaryFile(undefined)
        setDecryptedFileItem(undefined)
        setDroppedFile(undefined)
      } else if (result === 'failed') {
        void alertDialog({ text: () => i18n.t('settings:localBackupRestoreFailed') })
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: () => i18n.t('settings:localBackupRestoreFailed') })
    } finally {
      setIsSavingAsDecrypted(false)
    }
  }, [decryptedFileItem, application, binaryFile, fileSystem])

  const handleFileSelection = useCallback(
    async (file: File) => {
      if (isSavingAsDecrypted) {
        return
      }
      const type = application.files.isFileNameFileBackupRelated(file.name)
      if (type === false) {
        return
      }

      if (type === 'binary') {
        void alertDialog({ text: () => i18n.t('settings:localBackupExpectedMetadata') })
        return
      }

      try {
        const metadata = JSON.parse(await file.text()) as FileBackupMetadataFile
        if (typeof metadata?.file?.uuid !== 'string' || typeof metadata?.itemsKey?.uuid !== 'string') {
          void alertDialog({ text: () => i18n.t('settings:localBackupMetadataFailed') })
          return
        }
        setDecryptedFileItem(undefined)
        setBinaryFile(undefined)
        setDroppedFile(metadata)
      } catch (error) {
        console.error(error)
        void alertDialog({ text: () => i18n.t('settings:localBackupMetadataFailed') })
      }
    },
    [application.files, isSavingAsDecrypted],
  )

  const handleDragOver = useCallback((event: DragEvent) => {
    event.stopPropagation()
  }, [])

  const handleDragIn = useCallback((event: DragEvent) => {
    event.stopPropagation()
  }, [])

  const handleDragOut = useCallback((event: DragEvent) => {
    event.stopPropagation()
  }, [])

  const handleDrop = useCallback(
    async (event: DragEvent) => {
      event.preventDefault()
      event.stopPropagation()

      const items = event.dataTransfer?.items
      if (!items || items.length === 0) {
        return
      }

      const item = items[0]
      const file = item.getAsFile()
      if (!file) {
        return
      }

      await handleFileSelection(file).catch(console.error)

      event.dataTransfer.clearData()
    },
    [handleFileSelection],
  )

  useEffect(() => {
    window.addEventListener('dragenter', handleDragIn)
    window.addEventListener('dragleave', handleDragOut)
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)

    return () => {
      window.removeEventListener('dragenter', handleDragIn)
      window.removeEventListener('dragleave', handleDragOut)
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [handleDragIn, handleDrop, handleDragOver, handleDragOut])

  if (!droppedFile) {
    return (
      <>
        <Text className="mb-2">
          <Trans
            t={t}
            i18nKey="localBackupSelectMetadataHelp"
            components={{ metadata: <code dir="ltr">{FileBackupsConstantsV1.MetadataFileName}</code> }}
          />
        </Text>
        <Button
          onClick={() => {
            ClassicFileReader.selectFiles()
              .then(async (files) => {
                if (files.length === 0) {
                  return
                }
                const file = files[0]
                handleFileSelection(file).catch(console.error)
              })
              .catch(console.error)
          }}
        >
          {t('localBackupSelectMetadata')}
        </Button>
      </>
    )
  }

  return (
    <>
      <PreferencesSegment>
        {!decryptedFileItem && <Text>{t('localBackupDecryptingMetadata')}</Text>}

        {decryptedFileItem && (
          <>
            <Title>{t('localBackupDecryptTitle')}</Title>

            <EncryptionStatusItem
              status={decryptedFileItem.name}
              icon={<Icon type="attachment-file" className="min-h-5 min-w-5" />}
              checkmark={true}
            />

            <HorizontalSeparator classes={'mt-3 mb-3'} />

            <div className="flex items-center justify-between">
              <div>
                <Subtitle>{t('localBackupChooseDataStep')}</Subtitle>
                <Text className={`em me-3 text-xs ${binaryFile ? 'success font-bold' : ''}`}>
                  <bdi dir="ltr">
                    {droppedFile.file.uuid}/{FileBackupsConstantsV1.BinaryFileName}
                  </bdi>
                </Text>
              </div>
              <div>
                <Button
                  label={t('localBackupChooseData')}
                  className={'min-w-40 px-1 text-xs'}
                  onClick={chooseRelatedBinaryFile}
                  disabled={!!binaryFile}
                />
              </div>
            </div>

            <HorizontalSeparator classes={'mt-3 mb-3'} />

            <div className="flex items-center justify-between">
              <Subtitle>{t('localBackupSaveDataStep')}</Subtitle>

              <div>
                <Button
                  label={isSavingAsDecrypted ? undefined : t('common:save')}
                  aria-label={isSavingAsDecrypted ? t('localBackupSavingDecrypted') : t('common:save')}
                  className={'min-w-40 px-1 text-xs'}
                  onClick={downloadBinaryFileAsDecrypted}
                  disabled={isSavingAsDecrypted || !binaryFile}
                >
                  {isSavingAsDecrypted && (
                    <div className="flex w-full justify-center">
                      <Spinner label={t('localBackupSavingDecrypted')} className="h-5 w-5" />
                    </div>
                  )}
                </Button>
              </div>
            </div>
          </>
        )}
      </PreferencesSegment>
    </>
  )
}

export default BackupsDropZone
