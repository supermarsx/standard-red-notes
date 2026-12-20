import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import MenuItem from '../Menu/MenuItem'
import { useApplication } from '../ApplicationProvider'
import { FileBackupRecord, FileItem } from '@standardrednotes/snjs'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { MenuItemIconSize } from '@/Constants/TailwindClassNames'
import MenuSection from '../Menu/MenuSection'
import { useTranslation } from 'react-i18next'

export const FileContextMenuBackupOption: FunctionComponent<{ file: FileItem }> = ({ file }) => {
  const { t, i18n } = useTranslation('files')
  const application = useApplication()

  const [backupInfo, setBackupInfo] = useState<FileBackupRecord | undefined>(undefined)
  const [backupAbsolutePath, setBackupAbsolutePath] = useState<string | undefined>(undefined)

  useEffect(() => {
    void application.fileBackups?.getFileBackupInfo(file).then(setBackupInfo)
  }, [application, file])

  useEffect(() => {
    if (!backupInfo) {
      return
    }

    void application.fileBackups?.getFileBackupAbsolutePath(backupInfo).then(setBackupAbsolutePath)
  }, [backupInfo, application])

  const openFileBackup = useCallback(() => {
    if (backupInfo) {
      void application.fileBackups?.openFileBackup(backupInfo)
    }
  }, [backupInfo, application])

  const configureFileBackups = useCallback(() => {
    application.openPreferences('backups')
  }, [application])

  if (!application.fileBackups) {
    return null
  }

  return (
    <MenuSection>
      {backupInfo && (
        <MenuItem
          icon={'check-circle'}
          iconClassName={`text-success mt-1 ${MenuItemIconSize}`}
          className={'items-start'}
          onClick={openFileBackup}
        >
          <div className="ms-2">
            <div className="text-success font-semibold">
              {t('backedUpOn', {
                date: formatDateForContextMenu(backupInfo.backedUpOn, i18n.resolvedLanguage ?? i18n.language),
              })}
            </div>
            <div className="text-neutral text-xs">
              <bdi dir="ltr">{backupAbsolutePath}</bdi>
            </div>
          </div>
        </MenuItem>
      )}

      {!backupInfo && application.fileBackups && (
        <MenuItem
          icon={'safe-square'}
          className={'items-start'}
          iconClassName={`text-neutral mt-1 ${MenuItemIconSize}`}
          onClick={configureFileBackups}
        >
          <div className="ms-2">
            <div>{t('configureFileBackups')}</div>
            <div className="text-neutral text-xs">{t('fileNotBackedUpLocally')}</div>
          </div>
        </MenuItem>
      )}
    </MenuSection>
  )
}
