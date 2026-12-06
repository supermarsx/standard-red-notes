import { alertDialog } from '@standardnotes/ui-services'
import { STRING_E2E_ENABLED, STRING_LOCAL_ENC_ENABLED, STRING_ENC_NOT_ENABLED } from '@/Constants/Strings'
import { BackupFile } from '@standardnotes/snjs'
import { ChangeEventHandler, MouseEventHandler, useCallback, useEffect, useRef, useState } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { Title, Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Spinner from '@/Components/Spinner/Spinner'
import { downloadOrShareBlobBasedOnPlatform } from '@/Utils/DownloadOrShareBasedOnPlatform'
import { localizedArchiveFileName } from '@/Utils/localizedExportFileNames'
import { achievements, METRICS } from '@/Achievements'
import i18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'
import { describeImportFailure } from '@/Components/ImportModal/importFailureCopy'
import { describeBackupCreationFailure } from '@/Utils/describeBackupCreationFailure'

type Props = {
  application: WebApplication
}

const DataBackups = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isImportDataLoading, setIsImportDataLoading] = useState(false)
  const {
    isBackupEncrypted,
    isEncryptionEnabled,
    setIsBackupEncrypted,
    setIsEncryptionEnabled,
    setEncryptionStatusString,
  } = application.accountMenuController

  const refreshEncryptionStatus = useCallback(() => {
    const hasUser = application.hasAccount()
    const hasPasscode = application.hasPasscode()

    const encryptionEnabled = hasUser || hasPasscode

    const encryptionStatusString = hasUser
      ? STRING_E2E_ENABLED
      : hasPasscode
        ? STRING_LOCAL_ENC_ENABLED
        : STRING_ENC_NOT_ENABLED

    setEncryptionStatusString(encryptionStatusString)
    setIsEncryptionEnabled(encryptionEnabled)
    setIsBackupEncrypted(encryptionEnabled)
  }, [application, setEncryptionStatusString, setIsBackupEncrypted, setIsEncryptionEnabled])

  useEffect(() => {
    refreshEncryptionStatus()
  }, [refreshEncryptionStatus])

  const downloadDataArchive = async () => {
    try {
      const result = isBackupEncrypted
        ? await application.createEncryptedBackupFile.execute()
        : await application.createDecryptedBackupFile.execute()

      if (result.isFailed()) {
        throw new Error(result.getError())
      }

      const data = result.getValue()

      const blobData = new Blob([JSON.stringify(data, null, 2)], {
        type: 'text/json',
      })

      if (isBackupEncrypted) {
        const filename = localizedArchiveFileName(
          'exportEncryptedBackupName',
          application.archiveService.formattedDateForExports(),
        )
        await downloadOrShareBlobBasedOnPlatform({
          archiveService: application.archiveService,
          platform: application.platform,
          mobileDevice: application.mobileDevice,
          blob: blobData,
          filename,
          isNativeMobileWeb: application.isNativeMobileWeb(),
          showToastOnAndroid: undefined,
        })
        achievements.markEvent(METRICS.backupEncrypted)
      } else {
        const zippedDecryptedItemsBlob = await application.archiveService.getZippedDecryptedItemsBlob(data)
        const filename = localizedArchiveFileName(
          'exportDecryptedBackupName',
          application.archiveService.formattedDateForExports(),
        )
        await downloadOrShareBlobBasedOnPlatform({
          archiveService: application.archiveService,
          platform: application.platform,
          mobileDevice: application.mobileDevice,
          blob: zippedDecryptedItemsBlob,
          filename,
          isNativeMobileWeb: application.isNativeMobileWeb(),
          showToastOnAndroid: undefined,
        })
        achievements.markEvent(METRICS.backupUnencrypted)
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: describeBackupCreationFailure(error) })
    }
  }

  const importFileSelected: ChangeEventHandler<HTMLInputElement> = async (event) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) {
      return
    }
    if (file.type === 'application/zip' || /\.zip$/i.test(file.name)) {
      void alertDialog({ text: i18n.t('settings:importBackupExtractZip') })
      return
    }
    setIsImportDataLoading(true)
    try {
      let data: BackupFile
      try {
        data = JSON.parse(await file.text()) as BackupFile
      } catch {
        void alertDialog({ text: i18n.t('settings:importUiInvalidBackup') })
        return
      }
      if (!Array.isArray(data?.items)) {
        void alertDialog({ text: i18n.t('settings:importUiInvalidBackup') })
        return
      }
      const version = data.version || data.keyParams?.version || data.auth_params?.version
      if (version && !application.encryption.supportedVersions().includes(version)) {
        void alertDialog({ text: i18n.t('settings:importBackupUnsupportedVersion') })
        return
      }

      const result = await application.importData(data)
      if (result.isFailed()) {
        const detail = result.getError()
        const fallback = i18n.t('settings:importUiErrorFile')
        const text = describeImportFailure(detail, (key) => i18n.t(`settings:${key}`), fallback)
        if (text === fallback) {
          console.error(detail)
        }
        void alertDialog({ text })
        return
      }
      const { errorCount, encryptedItemUuids } = result.getValue()
      if (errorCount) {
        void alertDialog({ text: i18n.t('settings:importBackupPartial', { count: errorCount }) })
      } else {
        achievements.markEvent(METRICS.backupImported)
        const encryptedCount = encryptedItemUuids?.length ?? 0
        void alertDialog({
          text: encryptedCount
            ? i18n.t('settings:importBackupStillEncrypted', { count: encryptedCount })
            : i18n.t('settings:importBackupSuccess'),
        })
      }
    } catch (error) {
      console.error(error)
      void alertDialog({ text: i18n.t('settings:importUiErrorFile') })
    } finally {
      setIsImportDataLoading(false)
    }
  }

  // Whenever "Import Backup" is either clicked or key-pressed, proceed the import
  const handleImportFile: MouseEventHandler = (event) => {
    if (event instanceof KeyboardEvent) {
      const { code } = event

      // Process only when "Enter" or "Space" keys are pressed
      if (code !== 'Enter' && code !== 'Space') {
        return
      }
      // Don't proceed the event's default action
      // (like scrolling in case the "space" key is pressed)
      event.preventDefault()
    }

    ;(fileInputRef.current as HTMLInputElement).click()
  }

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('preferences:backups')}</Title>
          <Subtitle>{t('backupSettingsHelp')}</Subtitle>

          {isEncryptionEnabled && (
            <form className="sk-panel-form sk-panel-row">
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2">
                  <input type="radio" onChange={() => setIsBackupEncrypted(true)} checked={isBackupEncrypted} />
                  <span className="text-base font-medium md:text-sm">{t('editor:exportEncryptedBackup')}</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" onChange={() => setIsBackupEncrypted(false)} checked={!isBackupEncrypted} />
                  <span className="text-base font-medium md:text-sm">{t('editor:exportDecryptedBackup')}</span>
                </label>
              </div>
            </form>
          )}

          <Button onClick={downloadDataArchive} label={t('backupSettingsDownload')} className="mt-2" />
        </PreferencesSegment>
        <HorizontalSeparator classes="my-4" />
        <PreferencesSegment>
          <Subtitle>{t('backupSettingsImportHelp')}</Subtitle>

          <div className="mt-3 flex flex-row items-center">
            <Button label={t('backupSettingsImport')} onClick={handleImportFile} disabled={isImportDataLoading} />
            <input type="file" ref={fileInputRef} onChange={importFileSelected} className="hidden" />
            {isImportDataLoading && <Spinner className="ml-4" />}
          </div>
        </PreferencesSegment>
      </PreferencesGroup>
    </>
  )
}

export default observer(DataBackups)
