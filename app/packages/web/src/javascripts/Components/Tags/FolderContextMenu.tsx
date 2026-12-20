import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import AutoVaultRuleControl from './AutoVaultRuleControl'
import { useCallback, useEffect, useId, useMemo, useRef } from 'react'
import Icon from '@/Components/Icon/Icon'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { SNFolder, VectorIconNameOrEmoji, DefaultFolderIconName } from '@standardrednotes/snjs'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import HorizontalSeparator from '../Shared/HorizontalSeparator'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { PremiumFeatureIconClass, PremiumFeatureIconName } from '../Icon/PremiumFeatureIcon'
import Popover from '../Popover/Popover'
import IconPicker from '../Icon/IconPicker'
import { useApplication } from '../ApplicationProvider'
import MenuSection from '../Menu/MenuSection'
import DecoratedInput from '../Input/DecoratedInput'
import { KeyboardKey } from '@standardrednotes/ui-services'
import TagColorPicker from './TagColorPicker'

type ContextMenuProps = {
  navigationController: NavigationController
  isEntitledToFolders: boolean
  selectedFolder: SNFolder
}

const FolderContextMenu = ({ navigationController, isEntitledToFolders, selectedFolder }: ContextMenuProps) => {
  const { t, i18n } = useTranslation('notes')
  const application = useApplication()
  const titleInputId = useId()

  const premiumModal = usePremiumModal()

  const { contextMenuOpen, contextMenuClickLocation } = navigationController

  const onClickAddSubfolder = useCallback(() => {
    if (!isEntitledToFolders) {
      premiumModal.activate('Folders')
      return
    }

    navigationController.setContextMenuOpen(false)
    navigationController.setAddingSubfolderTo(selectedFolder)
  }, [isEntitledToFolders, navigationController, selectedFolder, premiumModal])

  const onClickDelete = useCallback(() => {
    navigationController.removeFolder(selectedFolder, true).catch(console.error)
  }, [navigationController, selectedFolder])

  const isPasscodeProtected = selectedFolder.content.passcodeProtected === true
  const onClickTogglePasscode = useCallback(async () => {
    navigationController.setContextMenuOpen(false)
    if (!application.hasPasscode()) {
      application.openPreferences('security')
      return
    }
    if (await application.protections.setItemPasscodeProtection(selectedFolder, !isPasscodeProtected)) {
      await application.sync.sync()
    }
  }, [application, navigationController, selectedFolder, isPasscodeProtected])

  /**
   * Standard Red Notes: hiding keeps this folder's row — and the rows of every subfolder
   * under it — out of the sidebar. It is housekeeping for a long sidebar, NOT protection:
   * the notes stay in All Notes, in search and in sync, which is what the copy below says
   * plainly so nobody reads a hidden folder as a private one. Vaults are the feature for
   * that.
   */
  const isFolderHidden = navigationController.isFolderHidden(selectedFolder)
  const onClickToggleHidden = useCallback(() => {
    navigationController.setFolderHidden(selectedFolder, !isFolderHidden).catch(console.error)
    navigationController.setContextMenuOpen(false)
  }, [navigationController, selectedFolder, isFolderHidden])

  const folderHasLocalOnlyNotes = navigationController.tagOrFolderHasAnyLocalOnlyNotes(selectedFolder)
  const canEnableLocalOnly = navigationController.canEnableLocalOnlyForTagOrFolder(selectedFolder)
  const onClickToggleLocalOnly = useCallback(() => {
    navigationController.setTagOrFolderNotesLocalOnly(selectedFolder, !folderHasLocalOnlyNotes).catch(console.error)
    navigationController.setContextMenuOpen(false)
  }, [navigationController, selectedFolder, folderHasLocalOnlyNotes])

  const folderLastModified = useMemo(
    () => formatDateForContextMenu(selectedFolder.userModifiedDate, i18n.resolvedLanguage),
    [selectedFolder.userModifiedDate, i18n.resolvedLanguage],
  )

  const handleIconChange = (value?: VectorIconNameOrEmoji) => {
    navigationController.setFolderIcon(selectedFolder, value || DefaultFolderIconName)
  }

  const handleColorChange = (color: string | undefined) => {
    navigationController.setFolderColor(selectedFolder, color)
  }

  const folderCreatedAt = useMemo(
    () => formatDateForContextMenu(selectedFolder.created_at, i18n.resolvedLanguage),
    [selectedFolder.created_at, i18n.resolvedLanguage],
  )

  const titleInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (contextMenuOpen) {
      setTimeout(() => {
        titleInputRef.current?.focus()
      })
    }
  }, [contextMenuOpen])

  const saveTitle = useCallback(
    (closeMenu = false) => {
      if (!titleInputRef.current) {
        return
      }
      const value = titleInputRef.current.value.trim()
      navigationController
        .renameFolder(selectedFolder, value)
        .catch(console.error)
        .finally(() => {
          if (closeMenu) {
            navigationController.setContextMenuOpen(false)
          }
        })
    },
    [navigationController, selectedFolder],
  )

  return (
    <Popover
      compactMenu
      title={t('folderOptions')}
      open={contextMenuOpen}
      anchorPoint={contextMenuClickLocation}
      togglePopover={() => navigationController.setContextMenuOpen(!contextMenuOpen)}
      className="py-2"
    >
      <div className="text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item flex flex-col gap-1 px-4 py-0.5 md:px-3">
        <label className="font-semibold" htmlFor={titleInputId}>
          {t('nameLabel')}
        </label>
        <div className="flex gap-2.5">
          <DecoratedInput
            ref={titleInputRef}
            id={titleInputId}
            dir="auto"
            className={{
              container: 'flex-grow',
              input: 'text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item',
            }}
            defaultValue={selectedFolder.title}
            key={selectedFolder.uuid}
            onBlur={() => saveTitle()}
            onKeyDown={(event) => {
              if (event.key === KeyboardKey.Enter) {
                saveTitle(true)
              }
            }}
          />
          <button
            aria-label={t('saveFolderName')}
            className="border-border active:bg-default translucent-ui:border-(--popover-border-color) rounded border bg-transparent px-1.5 md:hidden"
            onClick={() => saveTitle(true)}
          >
            <Icon type="check" />
          </button>
        </div>
      </div>
      <HorizontalSeparator classes="my-2" />
      <Menu a11yLabel={t('folderContext')}>
        <IconPicker
          key={selectedFolder.uuid}
          onIconChange={handleIconChange}
          selectedValue={selectedFolder.iconString}
          platform={application.platform}
          className={'py-1.5 md:px-3'}
          useIconGrid={true}
          iconGridClassName="max-h-30"
          autoFocus={false}
        />
        <div className="text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item px-4 py-1.5 md:px-3">
          <TagColorPicker selectedColor={selectedFolder.color} onChange={handleColorChange} />
        </div>
        <MenuSection>
          <MenuItem className={'justify-between py-1.5'} onClick={onClickAddSubfolder}>
            <div className="flex items-center">
              <Icon type="add" className="text-neutral mr-2" />
              {t('addSubfolder')}
            </div>
            {!isEntitledToFolders && <Icon type={PremiumFeatureIconName} className={PremiumFeatureIconClass} />}
          </MenuItem>
          <MenuItem className={'py-1.5'} onClick={onClickToggleHidden}>
            <Icon type={isFolderHidden ? 'eye' : 'eye-off'} className="text-neutral mr-2" />
            <div className="flex flex-col">
              <div>{isFolderHidden ? t('showInSidebar') : t('hideFromSidebar')}</div>
              <div className="text-passive-0 mt-0.5 text-xs">
                {isFolderHidden ? t('showFolderDescription') : t('hideFolderDescription')}
              </div>
            </div>
          </MenuItem>
          <MenuItem
            className="py-1.5"
            onClick={() => void onClickTogglePasscode().catch(console.error)}
            disabled={
              selectedFolder.key_system_identifier !== undefined || selectedFolder.shared_vault_uuid !== undefined
            }
          >
            <Icon type="lock" className="text-neutral mr-2" />
            <span>
              {isPasscodeProtected ? t('removePIN') : t('protectFolderPIN')}
              <span className="text-passive-0 block text-xs">{t('folderPINDescription')}</span>
            </span>
          </MenuItem>
          <MenuItem
            className={'py-1.5'}
            onClick={onClickToggleLocalOnly}
            disabled={!folderHasLocalOnlyNotes && !canEnableLocalOnly}
          >
            <Icon type="cloud-off" className="text-neutral mr-2" />
            <div className="flex flex-col">
              <div>{folderHasLocalOnlyNotes ? t('enableFolderSync') : t('keepFolderLocal')}</div>
              <div className="text-passive-0 mt-0.5 text-xs">
                {folderHasLocalOnlyNotes
                  ? t('folderSyncAgain')
                  : canEnableLocalOnly
                    ? t('folderLocalAvailable')
                    : t('folderLocalUnavailable')}
              </div>
            </div>
          </MenuItem>
          <MenuItem className={'py-1.5'} onClick={onClickDelete}>
            <Icon type="trash" className="text-danger mr-2" />
            <span className="text-danger">{t('common:delete')}</span>
          </MenuItem>
        </MenuSection>
      </Menu>
      <AutoVaultRuleControl source={selectedFolder} kind="folder" />
      <HorizontalSeparator classes="my-2" />
      <div className="text-neutral px-4 pt-1 pb-1.5 text-sm font-medium md:px-3 lg:text-xs">
        <div className="mb-1">
          <span className="font-semibold">{t('files:lastModified')}</span> <bdi>{folderLastModified}</bdi>
        </div>
        <div className="mb-1">
          <span className="font-semibold">{t('files:created')}</span> <bdi>{folderCreatedAt}</bdi>
        </div>
        <div>
          <span className="font-semibold">{t('folderIdLabel')}</span> <bdi dir="ltr">{selectedFolder.uuid}</bdi>
        </div>
      </div>
    </Popover>
  )
}

export default observer(FolderContextMenu)
