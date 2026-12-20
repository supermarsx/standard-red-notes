import { FunctionComponent, useCallback, useMemo, useState } from 'react'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import Icon from '@/Components/Icon/Icon'
import { observer } from 'mobx-react-lite'
import { formatBytes } from '@/Utils/StorageQuota'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import MenuItem from '../Menu/MenuItem'
import { FileContextMenuBackupOption } from './FileContextMenuBackupOption'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'
import { FileItem } from '@standardrednotes/snjs'
import { KeyboardKey } from '@standardrednotes/ui-services'
import AddTagOption from '../NotesOptions/AddTagOption'
import MoveFileToFolderOption from './MoveFileToFolderOption'
import { MenuItemIconSize } from '@/Constants/TailwindClassNames'
import AddToVaultMenuOption from '../Vaults/AddToVaultMenuOption'
import { iconClass } from '../NotesOptions/ClassNames'
import { useApplication } from '../ApplicationProvider'
import MenuSection from '../Menu/MenuSection'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { formatFileArchiveDownloadError } from '@/Utils/FileErrorMessage'
import { useTranslation } from 'react-i18next'

type Props = {
  closeMenu: () => void
  isFileAttachedToNote?: boolean
  renameToggleCallback?: (isRenamingFile: boolean) => void
  shouldShowRenameOption: boolean
  shouldShowAttachOption: boolean
  selectedFiles: FileItem[]
  /**
   * Set when the surrounding surface already offers download / protect / delete as
   * first-class bulk actions with per-file failure reporting. Those entries are then
   * omitted here so there is only one batched path for each, rather than a second
   * one that discards which files failed.
   */
  omitBulkManagedActions?: boolean
}

const FileMenuOptions: FunctionComponent<Props> = ({
  closeMenu,
  isFileAttachedToNote,
  renameToggleCallback,
  shouldShowRenameOption,
  shouldShowAttachOption,
  selectedFiles,
  omitBulkManagedActions = false,
}) => {
  const { t, i18n } = useTranslation('files')
  const application = useApplication()

  const { shouldUseStreamingAPI, handleFileAction } = application.filesController
  const { toggleAppPane } = useResponsiveAppPane()

  const [isRenaming, setIsRenaming] = useState(false)

  const fileToRename = selectedFiles.length === 1 ? selectedFiles[0] : undefined

  const submitRename = useCallback(
    async (newName: string) => {
      const trimmed = newName.trim()
      if (fileToRename && trimmed.length > 0 && trimmed !== fileToRename.name) {
        await application.mutator.renameFile(fileToRename, trimmed)
        void application.sync.sync()
      }
      setIsRenaming(false)
      renameToggleCallback?.(false)
    },
    [application, fileToRename, renameToggleCallback],
  )

  const beginRename = useCallback(() => {
    renameToggleCallback?.(true)
    setIsRenaming(true)
  }, [renameToggleCallback])

  const hasProtectedFiles = useMemo(() => selectedFiles.some((file) => file.protected), [selectedFiles])
  const hasSelectedMultipleFiles = useMemo(() => selectedFiles.length > 1, [selectedFiles.length])
  const canShowZipDownloadOption = shouldUseStreamingAPI && hasSelectedMultipleFiles

  const totalFileSize = useMemo(
    () => selectedFiles.map((file) => file.decryptedSize).reduce((prev, next) => prev + next, 0),
    [selectedFiles],
  )

  const onDetach = useCallback(() => {
    const file = selectedFiles[0]
    void handleFileAction({
      type: FileItemActionType.DetachFileToNote,
      payload: { file },
    })
    closeMenu()
  }, [closeMenu, handleFileAction, selectedFiles])

  const onAttach = useCallback(() => {
    const file = selectedFiles[0]
    void handleFileAction({
      type: FileItemActionType.AttachFileToNote,
      payload: { file },
    })
    closeMenu()
  }, [closeMenu, handleFileAction, selectedFiles])

  const closeMenuAndToggleFilesList = useCallback(() => {
    toggleAppPane(AppPaneId.Items)
    closeMenu()
  }, [closeMenu, toggleAppPane])

  const areSomeFilesInReadonlySharedVault = selectedFiles.some((file) => {
    const vault = application.vaults.getItemVault(file)
    return vault?.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)
  })
  const hasAdminPermissionForAllSharedFiles = selectedFiles.every((file) => {
    const vault = application.vaults.getItemVault(file)
    if (!vault?.isSharedVaultListing()) {
      return true
    }
    return application.vaultUsers.isCurrentUserSharedVaultAdmin(vault)
  })

  if (selectedFiles.length === 0) {
    return <div className="text-center">{t('noFilesSelected')}</div>
  }

  if (isRenaming && fileToRename) {
    return (
      <div className="flex items-center gap-2 px-3 py-2">
        <Icon type="pencil" className={`text-neutral ${MenuItemIconSize}`} />
        <input
          aria-label={t('renameFile')}
          className="border-border bg-default min-w-0 flex-grow rounded border px-2 py-1 text-sm"
          defaultValue={fileToRename.name}
          autoFocus
          dir="auto"
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === KeyboardKey.Enter) {
              event.preventDefault()
              void submitRename(event.currentTarget.value)
            } else if (event.key === KeyboardKey.Escape) {
              setIsRenaming(false)
              renameToggleCallback?.(false)
            }
          }}
          onBlur={(event) => {
            void submitRename(event.currentTarget.value)
          }}
        />
      </div>
    )
  }

  return (
    <>
      {selectedFiles.length === 1 && (isFileAttachedToNote || shouldShowAttachOption) && (
        <MenuSection>
          {isFileAttachedToNote ? (
            <MenuItem onClick={onDetach}>
              <Icon type="link-off" className="text-neutral mr-2" />
              {t('detachFromNote')}
            </MenuItem>
          ) : shouldShowAttachOption ? (
            <MenuItem onClick={onAttach}>
              <Icon type="link" className="text-neutral mr-2" />
              {t('attachToNote')}
            </MenuItem>
          ) : null}
        </MenuSection>
      )}
      <MenuSection>
        {application.featuresController.isVaultsEnabled() && (
          <AddToVaultMenuOption
            iconClassName={iconClass}
            items={selectedFiles}
            disabled={!hasAdminPermissionForAllSharedFiles}
          />
        )}
        <AddTagOption
          navigationController={application.navigationController}
          linkingController={application.linkingController}
          selectedItems={selectedFiles}
          iconClassName={`text-neutral mr-2 ${MenuItemIconSize}`}
          disabled={areSomeFilesInReadonlySharedVault}
        />
        {fileToRename && (
          <MoveFileToFolderOption
            navigationController={application.navigationController}
            file={fileToRename}
            iconClassName={`text-neutral mr-2 ${MenuItemIconSize}`}
            disabled={areSomeFilesInReadonlySharedVault}
          />
        )}
        {!omitBulkManagedActions && (
          <MenuSwitchButtonItem
            checked={hasProtectedFiles}
            onChange={(hasProtectedFiles) => {
              void application.filesController.setProtectionForFiles(hasProtectedFiles, selectedFiles)
            }}
            disabled={areSomeFilesInReadonlySharedVault}
          >
            <Icon type="lock" className={`text-neutral mr-2 ${MenuItemIconSize}`} />
            {t('passwordProtect')}
          </MenuSwitchButtonItem>
        )}
      </MenuSection>
      <MenuSection>
        {!omitBulkManagedActions && (
          <MenuItem
            onClick={() => {
              void application.filesController.downloadFiles(selectedFiles)
              closeMenu()
            }}
          >
            <Icon type="download" className={`text-neutral mr-2 ${MenuItemIconSize}`} />
            {canShowZipDownloadOption ? t('downloadSeparately') : t('common:download')}
          </MenuItem>
        )}
        {canShowZipDownloadOption && (
          <MenuItem
            onClick={() => {
              application.filesController.downloadFilesAsZip(selectedFiles).catch((error) => {
                if (error instanceof DOMException && error.name === 'AbortError') {
                  return
                }
                console.error(error)
                addLocalizedToast({ type: ToastType.Error }, () => ({
                  message: formatFileArchiveDownloadError(error),
                }))
              })
              closeMenu()
            }}
          >
            <Icon type="download" className={`text-neutral mr-2 ${MenuItemIconSize}`} />
            {t('downloadAsArchive')}
          </MenuItem>
        )}
        {shouldShowRenameOption && fileToRename && (
          <MenuItem onClick={beginRename} disabled={areSomeFilesInReadonlySharedVault}>
            <Icon type="pencil" className={`text-neutral mr-2 ${MenuItemIconSize}`} />
            {t('common:rename')}
          </MenuItem>
        )}
        {!omitBulkManagedActions && (
          <MenuItem
            onClick={() => {
              closeMenuAndToggleFilesList()
              void application.filesController.deleteFilesPermanently(selectedFiles)
            }}
            disabled={areSomeFilesInReadonlySharedVault}
          >
            <Icon type="trash" className={`text-danger mr-2 ${MenuItemIconSize}`} />
            <span className="text-danger">{t('common:deletePermanently')}</span>
          </MenuItem>
        )}
      </MenuSection>

      <FileContextMenuBackupOption file={selectedFiles[0]} />

      <div className="text-neutral px-3 pt-1 pb-0.5 text-xs font-medium">
        {!hasSelectedMultipleFiles && (
          <div className="mb-1">
            <span className="font-semibold">{t('fileId')}</span> <bdi dir="ltr">{selectedFiles[0].uuid}</bdi>
          </div>
        )}
        <div>
          <span className="font-semibold">{hasSelectedMultipleFiles ? t('totalSize') : t('size')}</span>{' '}
          {formatBytes(totalFileSize, i18n.resolvedLanguage)}
        </div>
      </div>
    </>
  )
}

export default observer(FileMenuOptions)
