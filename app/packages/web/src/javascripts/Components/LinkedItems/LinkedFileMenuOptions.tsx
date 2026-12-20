import { FilesController } from '@/Controllers/FilesController'
import { FileItem } from '@standardrednotes/snjs'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import { FileContextMenuBackupOption } from '../FileContextMenu/FileContextMenuBackupOption'
import Icon from '../Icon/Icon'
import MenuItem from '../Menu/MenuItem'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'
import HorizontalSeparator from '../Shared/HorizontalSeparator'

type Props = {
  file: FileItem
  closeMenu: () => void
  handleFileAction: FilesController['handleFileAction']
  setIsRenamingFile: (set: boolean) => void
}

const LinkedFileMenuOptions = ({ file, closeMenu, handleFileAction, setIsRenamingFile }: Props) => {
  const { t } = useTranslation('files')
  const [isFileProtected, setIsFileProtected] = useState(file.protected)

  return (
    <>
      <MenuItem
        onClick={() => {
          void handleFileAction({
            type: FileItemActionType.PreviewFile,
            payload: {
              file,
              otherFiles: [],
            },
          })
          closeMenu()
        }}
      >
        <Icon type="file" className="text-neutral me-2" />
        {t('openFilePreview')}
      </MenuItem>
      <HorizontalSeparator classes="my-1" />
      <MenuSwitchButtonItem
        className="justify-between"
        checked={isFileProtected}
        onChange={() => {
          handleFileAction({
            type: FileItemActionType.ToggleFileProtection,
            payload: { file },
            callback: (isProtected: boolean) => {
              setIsFileProtected(isProtected)
            },
          }).catch(console.error)
        }}
      >
        <Icon type="lock" className="text-neutral me-2" />
        {t('passwordProtect')}
      </MenuSwitchButtonItem>
      <HorizontalSeparator classes="my-1" />
      <MenuItem
        onClick={() => {
          handleFileAction({
            type: FileItemActionType.DownloadFile,
            payload: { file },
          }).catch(console.error)
          closeMenu()
        }}
      >
        <Icon type="download" className="text-neutral me-2" />
        {t('common:download')}
      </MenuItem>
      <MenuItem
        onClick={() => {
          setIsRenamingFile(true)
          closeMenu()
        }}
      >
        <Icon type="pencil" className="text-neutral me-2" />
        {t('common:rename')}
      </MenuItem>
      <MenuItem
        onClick={() => {
          handleFileAction({
            type: FileItemActionType.DeleteFile,
            payload: { file },
          }).catch(console.error)
          closeMenu()
        }}
      >
        <Icon type="trash" className="text-danger me-2" />
        <span className="text-danger">{t('common:deletePermanently')}</span>
      </MenuItem>

      <FileContextMenuBackupOption file={file} />
    </>
  )
}

export default LinkedFileMenuOptions
