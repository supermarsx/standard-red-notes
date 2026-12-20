import { ElementIds } from '@/Constants/ElementIDs'
import { observer } from 'mobx-react-lite'
import { ChangeEventHandler, useCallback, useEffect, useRef, useState } from 'react'
import FileOptionsPanel from '@/Components/FileContextMenu/FileOptionsPanel'
import FilePreview from '@/Components/FilePreview/FilePreview'
import { FileViewProps } from './FileViewProps'
import MobileItemsListButton from '../NoteGroupView/MobileItemsListButton'
import LinkedItemsButton from '../LinkedItems/LinkedItemsButton'
import LinkedItemBubblesContainer from '../LinkedItems/LinkedItemBubblesContainer'
import Popover from '../Popover/Popover'
import FilePreviewInfoPanel from '../FilePreview/FilePreviewInfoPanel'
import { useFileDragNDrop } from '../FileDragNDropProvider'
import RoundIconButton from '../Button/RoundIconButton'
import { useItemVaultInfo } from '@/Hooks/useItemVaultInfo'
import Icon from '../Icon/Icon'
import { VaultUserServiceEvent } from '@standardrednotes/snjs'
import { useTranslation } from 'react-i18next'
import SuggestTagsForFileModal from './SuggestTagsForFileModal'
import FileDescriptionEditor from './FileDescriptionEditor'

const SyncTimeoutNoDebounceMs = 100
const SyncTimeoutDebounceMs = 350

const FileViewWithoutProtection = ({ application, file }: FileViewProps) => {
  const { t } = useTranslation('files')
  const { vault } = useItemVaultInfo(file)

  const [, rerenderForVaultAuthorizationChange] = useState(0)
  // Derive authorization during render so a readonly vault never gets one
  // initially-editable paint. The observer below only invalidates this derived
  // value when the vault-membership cache changes.
  const isReadonly = vault ? application.vaultUsers.isCurrentUserReadonlyVaultMember(vault) : false
  useEffect(() => {
    return application.vaultUsers.addEventObserver((event, data) => {
      if (event === VaultUserServiceEvent.InvalidatedUserCacheForVault) {
        if ((data as string) !== vault?.sharing?.sharedVaultUuid) {
          return
        }
        rerenderForVaultAuthorizationChange((version) => version + 1)
      }
    })
  }, [application.vaultUsers, vault])

  const syncTimeoutRef = useRef<number | undefined>(undefined)
  const fileInfoButtonRef = useRef<HTMLButtonElement>(null)

  const [isFileInfoPanelOpen, setIsFileInfoPanelOpen] = useState(false)
  const toggleFileInfoPanel = () => {
    setIsFileInfoPanelOpen((show) => !show)
  }

  // Owned here (a persistently-mounted host) rather than inside a menu/popover, so
  // the modal is not unmounted when a transient menu closes.
  const [suggestTagsOpen, setSuggestTagsOpen] = useState(false)

  const onTitleChange: ChangeEventHandler<HTMLInputElement> = useCallback(
    async (event) => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current)
      }

      const shouldNotDebounce = application.sessions.isSignedOut()
      const syncDebounceMs = shouldNotDebounce ? SyncTimeoutNoDebounceMs : SyncTimeoutDebounceMs

      syncTimeoutRef.current = window.setTimeout(async () => {
        await application.mutator.renameFile(file, event.target.value)
        void application.sync.sync()
      }, syncDebounceMs)
    },
    [application, file],
  )

  const fileDragTargetRef = useRef<HTMLDivElement>(null)

  const { addDragTarget, removeDragTarget } = useFileDragNDrop()

  useEffect(() => {
    const target = fileDragTargetRef.current

    if (target) {
      addDragTarget(target, {
        getTooltipText: (translate) => translate('dropToUploadTooltip'),
        async callback(uploadedFile) {
          await application.linkingController.linkItems(uploadedFile, file)
        },
      })
    }

    return () => {
      if (target) {
        removeDragTarget(target)
      }
    }
  }, [addDragTarget, file, removeDragTarget, application.linkingController])

  return (
    <div className="sn-component section editor" aria-label={t('fileAriaLabel')} ref={fileDragTargetRef}>
      <div className="flex flex-col">
        {isReadonly && (
          <div className="bg-warning-faded text-accessory-tint-3 relative flex items-center px-3.5 py-2 text-sm">
            <Icon type="pencil-off" className="mr-3" />
            {t('fileReadonly')}
          </div>
        )}
        <div
          className="content-title-bar section-title-bar section-title-bar z-editor-title-bar w-full"
          id="file-title-bar"
        >
          <div className="flex h-8 items-center justify-between">
            <div className="flex flex-grow items-center">
              <MobileItemsListButton />
              <div className="title flex-grow overflow-auto">
                <input
                  className="input text-lg"
                  id={ElementIds.FileTitleEditor}
                  onChange={onTitleChange}
                  onFocus={(event) => {
                    event.target.select()
                  }}
                  spellCheck={false}
                  defaultValue={file.name}
                  autoComplete="off"
                  disabled={isReadonly}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              {!isReadonly && <LinkedItemsButton linkingController={application.linkingController} />}
              {!isReadonly && (
                <RoundIconButton
                  label={t('fileTopicsSuggest')}
                  onClick={() => setSuggestTagsOpen(true)}
                  icon="dashboard"
                />
              )}
              <RoundIconButton
                label={t('fileInformationPanel')}
                onClick={toggleFileInfoPanel}
                ref={fileInfoButtonRef}
                icon="info"
              />
              <Popover
                title={t('details')}
                open={isFileInfoPanelOpen}
                togglePopover={toggleFileInfoPanel}
                anchorElement={fileInfoButtonRef}
                side="bottom"
                align="center"
              >
                <FilePreviewInfoPanel file={file} />
              </Popover>
              <FileOptionsPanel itemListController={application.itemListController} />
            </div>
          </div>
          <div className="hidden md:flex">
            <LinkedItemBubblesContainer
              item={file}
              linkingController={application.linkingController}
              readonly={isReadonly}
            />
          </div>
          <FileDescriptionEditor application={application} file={file} readonly={isReadonly} />
        </div>
      </div>
      <div className="flex min-h-0 flex-grow flex-col">
        <FilePreview file={file} application={application} key={file.uuid} />
      </div>
      <SuggestTagsForFileModal
        application={application}
        file={file}
        isOpen={suggestTagsOpen}
        close={() => setSuggestTagsOpen(false)}
      />
    </div>
  )
}

export default observer(FileViewWithoutProtection)
