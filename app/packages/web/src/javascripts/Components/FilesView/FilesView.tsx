import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { ContentType, FileItem, SortableItem } from '@standardrednotes/snjs'
import { CREATE_NEW_NOTE_KEYBOARD_COMMAND } from '@standardrednotes/ui-services'
import { classNames } from '@standardrednotes/utils'
import { formatSizeToReadableString } from '@standardrednotes/filepicker'
import { FileItemActionType } from '@/Components/AttachedFilesPopover/PopoverFileItemAction'
import type { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { getFileIconComponent } from '@/Components/FilePreview/getFileIconComponent'
import { getIconForFileType } from '@/Utils/Items/Icons/getIconForFileType'
import { FeatureName } from '@/Controllers/FeatureName'
import { ContextMenuCell, ItemLinksCell } from '@/Components/ContentTableView/ContentTableView'
import Menu from '@/Components/Menu/Menu'
import FileMenuOptions from '@/Components/FileContextMenu/FileMenuOptions'
import Popover from '@/Components/Popover/Popover'
import { useFileDragNDrop } from '@/Components/FileDragNDropProvider'
import { FilesSortBy, sortFiles } from '@/Utils/Items/sortFiles'
import Table from '@/Components/Table/Table'
import { TableColumn } from '@/Components/Table/CommonTypes'
import { useTable } from '@/Components/Table/useTable'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { filesSortByForTableSortBy, getFileTypeLabel, tableSortByForFilesSortBy } from './FilesViewTableUtils'
import ItemOptionsMenu from '@/Components/ContentTableView/ItemOptionsMenu'
import BulkFileActionBar from './BulkFileActionBar'
import FilesFolderBar, { FilesFolderFilterAll, filterItemsByFolder } from '@/Components/ContentListView/FilesFolderBar'
import EmptyFilesView from '@/Components/ContentListView/EmptyFilesView'
import { selectDirectoryFiles } from '@/Utils/DirectoryPicker'
import { uploadFilesWithFolderStructure } from '@/Utils/FolderUpload'
import MenuItem from '@/Components/Menu/MenuItem'
import ListItemVaultInfo from '@/Components/ContentListView/ListItemVaultInfo'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import PhotoCaptureModal from '@/Components/CameraCaptureModal/PhotoCaptureModal'
import VideoCaptureModal from '@/Components/CameraCaptureModal/VideoCaptureModal'
import { PhotoRecorder } from '@/Controllers/Moments/PhotoRecorder'
import { readPersistedFilesSort, writePersistedFilesSort } from './filesViewSortPreference'
import { fileMatchesQuery } from './filesViewSearch'
import AttachmentContentsSearchDialog from './AttachmentContentsSearchDialog'

type Props = {
  application: WebApplication
  className?: string
  id?: string
}

const FileNameCell: FunctionComponent<{
  file: FileItem
  application: WebApplication
  onPreview: (file: FileItem) => void
}> = ({ file, application, onPreview }) => {
  // Parity with ContentTableView's name cell: the smart view showed whether a
  // file is backed up locally, protected, or in a vault, and losing those on the
  // merged surface would be a silent downgrade of what the row tells you.
  const { t } = useTranslation('files')
  const [isBackedUp, setIsBackedUp] = useState(false)

  useEffect(() => {
    let active = true
    void application.fileBackups?.getFileBackupInfo(file).then((info) => {
      if (active) {
        setIsBackedUp(Boolean(info))
      }
    })
    return () => {
      active = false
    }
  }, [application, file])

  return (
    <div className="flex min-w-0 items-center gap-3 whitespace-normal">
      <span className="relative flex-shrink-0">
        {getFileIconComponent(getIconForFileType(file.mimeType), 'w-6 h-6 flex-shrink-0')}
        {isBackedUp && (
          <span
            className="bg-default text-success absolute right-1 bottom-1 translate-x-1/2 translate-y-1/2 rounded-full"
            title={t('fileBackedUpLocally')}
            data-localize-tooltip=""
          >
            <Icon size="small" type="check-circle-filled" />
          </span>
        )}
      </span>
      <button
        type="button"
        title={t('previewNamedFile', { fileName: file.name })}
        aria-label={t('previewNamedFile', { fileName: file.name })}
        className="focus:border-info min-w-0 overflow-hidden rounded text-left focus:border focus:outline-none"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onPreview(file)
        }}
      >
        <span className="text-text block overflow-hidden text-sm font-semibold text-ellipsis whitespace-nowrap">
          {file.name}
        </span>
      </button>
      <ListItemVaultInfo item={file} />
      {file.protected && (
        <span className="flex items-center" title={t('fileProtected')} data-localize-tooltip="">
          <Icon
            ariaLabel={t('fileProtected')}
            type="lock-filled"
            className="text-passive-1 h-3.5 w-3.5"
            size="custom"
          />
        </span>
      )}
    </div>
  )
}

/**
 * Standard Red Notes: a full-column Files table surfaced as an editor tab. It
 * lists ALL displayable files (independent of the sidebar selection), so it is
 * enhanced in place rather than reusing the navigation-scoped ContentTableView.
 * The shared table provides bounded incremental row rendering, keyboard navigation,
 * sortable headers and multi-selection while this view keeps its controller-backed
 * sort/selection state, file-specific actions, upload and drag-and-drop behavior.
 */
const FilesView: FunctionComponent<Props> = observer(({ application, className, id }) => {
  const { t, i18n } = useTranslation(['notes', 'files', 'navigation', 'common', 'editor', 'tooltips'])
  const language = i18n.resolvedLanguage ?? i18n.language
  const getLocalizedFileType = useCallback(
    (file: FileItem) =>
      getFileTypeLabel(file, (extension) => {
        return extension ? t('files:fileTypeByExtension', { extension }) : t('files:fileTypeUnknown')
      }),
    [t],
  )
  const { itemListController } = application
  const [files, setFiles] = useState<FileItem[]>(() => application.items.getDisplayableFiles())
  const [bulkMenuVisible, setBulkMenuVisible] = useState(false)
  const [uploadMenuVisible, setUploadMenuVisible] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchContents, setSearchContents] = useState(false)
  /**
   * Camera capture was reachable ONLY from the Files smart view's add-item menu,
   * so it has to live here now or the consolidation would quietly remove the
   * app's only way to record a photo/video straight into files.
   */
  const [deviceHasCamera, setDeviceHasCamera] = useState(false)
  const [captureType, setCaptureType] = useState<'photo' | 'video'>()

  useEffect(() => {
    let active = true
    void PhotoRecorder.isSupported().then((supported) => {
      if (active) {
        setDeviceHasCamera(supported)
      }
    })
    return () => {
      active = false
    }
  }, [])
  const [rowMenu, setRowMenu] = useState<{
    file: FileItem
    position: { x: number; y: number }
    trigger: HTMLElement
  }>()
  const bulkMenuAnchorRef = useRef<HTMLButtonElement>(null)
  const uploadMenuAnchorRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { addDragTarget, removeDragTarget } = useFileDragNDrop()

  // Sort + selection live on the controller so they survive pane/tab remounts.
  const sortBy = itemListController.filesViewSortBy
  const sortDirection = itemListController.filesViewSortDirection
  const selectedUuids = itemListController.filesViewSelectedUuids

  useEffect(() => {
    return application.items.streamItems<FileItem>(ContentType.TYPES.File, () => {
      setFiles(application.items.getDisplayableFiles())
    })
  }, [application])

  /**
   * Adopt the sort the Files smart view persisted, once per mount. Without this
   * the saved preference would be stranded by the consolidation and every user's
   * chosen sort would silently reset to the tab's in-memory default.
   */
  const hydratedSortRef = useRef(false)
  useEffect(() => {
    if (hydratedSortRef.current) {
      return
    }
    hydratedSortRef.current = true

    const persisted = readPersistedFilesSort(application)
    if (!persisted) {
      return
    }

    itemListController.setFilesViewSortBy(persisted.sortBy)
    if (itemListController.filesViewSortDirection !== persisted.sortDirection) {
      itemListController.toggleFilesViewSortDirection()
    }
  }, [application, itemListController])

  const folderFilter = itemListController.filesFolderFilter
  const { navigationController } = application

  /**
   * The files under the active folder chip. Everything downstream — the table,
   * select-all, the bulk bar's counts and the selection prune below — reads this
   * list rather than `files`, so a selection can never span files the user
   * cannot currently see and a bulk delete can only ever hit visible rows.
   */
  const folderFiles = useMemo(
    () => filterItemsByFolder(files, folderFilter, navigationController) as FileItem[],
    [files, folderFilter, navigationController, navigationController.folders],
  )
  const visibleFiles = useMemo(() => {
    if (!searchQuery.trim()) {
      return folderFiles
    }
    return folderFiles.filter((file) => fileMatchesQuery(file, searchQuery, getLocalizedFileType))
  }, [folderFiles, getLocalizedFileType, searchQuery])

  // Drop any selection entries whose file no longer exists OR is filtered out.
  useEffect(() => {
    itemListController.pruneFilesViewSelection(new Set(visibleFiles.map((file) => file.uuid)))
  }, [visibleFiles, itemListController])

  const sorted = useMemo(
    () => sortFiles(visibleFiles, sortBy, sortDirection, language),
    [visibleFiles, sortBy, sortDirection, language],
  )

  const selectedFiles = useMemo(() => sorted.filter((file) => selectedUuids.has(file.uuid)), [sorted, selectedUuids])
  const selectionActive = selectedUuids.size > 0

  const isSmallBreakpoint = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const isMediumBreakpoint = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.md)
  const isLargeBreakpoint = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.lg)

  const openFile = useCallback(
    (file: FileItem) => {
      void application.filesController.handleFileAction({
        type: FileItemActionType.PreviewFile,
        payload: { file, otherFiles: sorted },
      })
    },
    [application, sorted],
  )

  const selectAll = useCallback(() => {
    itemListController.selectAllFilesViewFiles(sorted.map((file) => file.uuid))
  }, [itemListController, sorted])

  const clearSelection = useCallback(() => itemListController.clearFilesViewSelection(), [itemListController])

  // Drop only the files a bulk action actually completed, so anything that failed
  // stays selected and a retry does not redo the work that already succeeded.
  const deselectFiles = useCallback(
    (processed: FileItem[]) => {
      const processedUuids = new Set(processed.map((file) => file.uuid))
      const remaining = Array.from(itemListController.filesViewSelectedUuids).filter(
        (uuid) => !processedUuids.has(uuid),
      )
      itemListController.selectAllFilesViewFiles(remaining)
    },
    [itemListController],
  )

  const uploadNewFiles = useCallback(() => {
    if (!application.entitledToFiles) {
      application.showPremiumModal(FeatureName.Files)
      return
    }
    void application.filesController.selectAndUploadNewFiles()
  }, [application])

  /**
   * The create shortcut uploads a file while the Files tab is up, which is what it
   * did on the Files smart view before this surface replaced it. ContentListView
   * owns the same command for the notes list and stands down whenever this tab is
   * active (see its registration), so exactly one handler is ever installed —
   * KeyboardService keeps handlers in a Set and would otherwise fire both, creating
   * a note *and* opening the file picker.
   *
   * Only the active view tab is mounted, so this registration is scoped to the tab
   * being open and is torn down with it.
   */
  useEffect(
    () =>
      application.commands.addWithShortcut(
        CREATE_NEW_NOTE_KEYBOARD_COMMAND,
        'General',
        t('files:uploadOneFile'),
        (event) => {
          event?.preventDefault()
          uploadNewFiles()
        },
        'upload',
        'files:uploadOneFile',
      ),
    [application.commands, t, uploadNewFiles],
  )

  /**
   * Directory upload, ported from the Files smart view's add-item menu. Recreates
   * the picked folder structure as SNFolders, which is what makes the folder chips
   * above meaningful — dropping it would have left the chips with no way to fill.
   */
  const uploadFolder = useCallback(async () => {
    if (!application.entitledToFiles) {
      application.showPremiumModal(FeatureName.Files)
      return
    }
    const filesWithPaths = await selectDirectoryFiles()
    if (filesWithPaths.length === 0) {
      return
    }
    await uploadFilesWithFolderStructure(filesWithPaths, {
      filesController: application.filesController,
      navigationController,
    })
  }, [application, navigationController])

  // Drag-and-drop upload (no note → standalone upload, like the upload button).
  useEffect(() => {
    const target = containerRef.current
    if (!target) {
      return
    }
    addDragTarget(target, {
      getTooltipText: (translate) => translate('notes:uploadFiles'),
      // No note + no special upload handler → the drop provider performs a plain
      // standalone upload (loose files / recreated folder structure), exactly like
      // the upload button. The stream subscription above refreshes the list.
      callback: () => undefined,
    })
    return () => {
      removeDragTarget(target)
    }
  }, [addDragTarget, removeDragTarget])

  /**
   * The single place sort changes are applied, so every entry point — the sort
   * select, the direction button and the table headers — persists identically.
   * Writing on change rather than from an effect avoids racing the hydration
   * above, which would otherwise save the default over the stored preference.
   */
  const applySort = useCallback(
    (nextSortBy: FilesSortBy, nextDirection: 'asc' | 'dsc') => {
      itemListController.setFilesViewSortBy(nextSortBy)
      if (itemListController.filesViewSortDirection !== nextDirection) {
        itemListController.toggleFilesViewSortDirection()
      }
      void writePersistedFilesSort(application, { sortBy: nextSortBy, sortDirection: nextDirection }).catch(
        console.error,
      )
    },
    [application, itemListController],
  )

  const toggleSortDirection = () => applySort(sortBy, sortDirection === 'asc' ? 'dsc' : 'asc')

  const selectedRowIds = useMemo(() => Array.from(selectedUuids), [selectedUuids])
  const onRowSelectionChange = useCallback(
    (rowIds: string[]) => {
      const current = itemListController.filesViewSelectedUuids
      if (current.size === rowIds.length && rowIds.every((uuid) => current.has(uuid))) {
        return
      }
      itemListController.selectAllFilesViewFiles(rowIds)
    },
    [itemListController],
  )

  const onTableSortChange = useCallback(
    (tableSortBy: keyof SortableItem, reversed: boolean) => {
      const nextSortBy = filesSortByForTableSortBy(tableSortBy)
      if (!nextSortBy) {
        return
      }

      applySort(nextSortBy, reversed ? 'dsc' : 'asc')
    },
    [applySort],
  )

  const columnDefs: TableColumn<FileItem>[] = useMemo(
    () => [
      {
        name: t('nameLabel'),
        sortBy: 'title',
        cell: (file) => <FileNameCell file={file} application={application} onPreview={openFile} />,
      },
      {
        name: t('files:fileDescription'),
        cell: (file) => (
          <span
            className={classNames(
              'line-clamp-2 text-sm whitespace-normal',
              file.description ? 'text-text' : 'text-passive-2 italic',
            )}
            title={file.description || t('files:fileDescriptionEmpty')}
            data-localize-tooltip={file.description ? undefined : ''}
          >
            {file.description || t('files:fileDescriptionEmpty')}
          </span>
        ),
        hidden: isSmallBreakpoint || isMediumBreakpoint,
      },
      {
        name: t('files:filesTableType'),
        cell: (file) => {
          const typeLabel = getLocalizedFileType(file)
          return (
            <span className="text-passive-1 overflow-hidden text-xs text-ellipsis" title={typeLabel}>
              {typeLabel}
            </span>
          )
        },
        hidden: isSmallBreakpoint,
      },
      {
        name: t('files:filesTableSize'),
        sortBy: 'decryptedSize',
        cell: (file) => (
          <span className="text-sm tabular-nums">{formatSizeToReadableString(file.decryptedSize, language)}</span>
        ),
      },
      {
        name: t('files:filesTableUploaded'),
        sortBy: 'created_at',
        cell: (file) => (
          <span className="text-sm tabular-nums">{formatDateForContextMenu(file.created_at, language)}</span>
        ),
        hidden: isSmallBreakpoint,
      },
      {
        name: t('dateModified'),
        cell: (file) => (
          <span className="text-sm tabular-nums">{formatDateForContextMenu(file.userModifiedDate, language)}</span>
        ),
        hidden: isSmallBreakpoint || isMediumBreakpoint || isLargeBreakpoint,
      },
    ],
    [
      application,
      getLocalizedFileType,
      isLargeBreakpoint,
      isMediumBreakpoint,
      isSmallBreakpoint,
      language,
      openFile,
      t,
    ],
  )

  const getRowId = useCallback((file: FileItem) => file.uuid, [])
  const renderRowActions = useCallback(
    (file: FileItem) => (
      <div className="flex items-center gap-2">
        <ItemLinksCell item={file} />
        <ContextMenuCell items={[file]} />
      </div>
    ),
    [],
  )

  const closeRowMenu = useCallback(() => {
    rowMenu?.trigger.focus()
    setRowMenu(undefined)
  }, [rowMenu])

  const table = useTable({
    data: sorted,
    columns: columnDefs,
    sortBy: tableSortByForFilesSortBy(sortBy),
    sortReversed: sortDirection === 'dsc',
    onSortChange: onTableSortChange,
    getRowId,
    enableRowSelection: true,
    enableMultipleRowSelection: true,
    selectedRowIds,
    onRowSelectionChange,
    onRowActivate: openFile,
    onRowContextMenu: (x, y, file, trigger) => {
      setRowMenu({ file, position: { x, y }, trigger })
    },
    rowActions: renderRowActions,
  })

  return (
    <div ref={containerRef} id={id} className={classNames('bg-default flex flex-col overflow-hidden', className)}>
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Icon type="attachment-file" className="text-info" />
        <span className="text-text text-base font-bold">{t('navigation:files')}</span>
        {sorted.length > 0 && <span className="text-passive-1 text-sm">{sorted.length.toLocaleString(language)}</span>}

        <div className="ml-auto flex items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('files:searchFileNames')}
            aria-label={t('files:searchFileNames')}
            className="border-border bg-default text-text w-40 rounded border px-2 py-1 text-sm lg:w-56"
          />
          <button
            type="button"
            className="border-border hover:bg-contrast flex items-center gap-1 rounded border px-2 py-1 text-sm"
            onClick={() => setSearchContents(true)}
            aria-haspopup="dialog"
          >
            {t('files:searchAttachmentContents')}
          </button>
          <label className="text-passive-1 flex items-center gap-1 text-xs">
            {t('sortBy')}
            <select
              className="border-border bg-default text-text rounded border px-2 py-1 text-xs"
              value={sortBy}
              onChange={(event) => applySort(event.target.value as FilesSortBy, sortDirection)}
            >
              <option value="name">{t('nameLabel')}</option>
              <option value="size">{t('files:filesTableSize')}</option>
              <option value="date">{t('files:filesSortDate')}</option>
            </select>
          </label>
          <button
            className="border-border hover:bg-contrast rounded border p-1"
            title={t(sortDirection === 'asc' ? 'tooltips:ascending' : 'tooltips:descending')}
            data-localize-tooltip=""
            onClick={toggleSortDirection}
          >
            <Icon type={sortDirection === 'asc' ? 'arrows-sort-up' : 'arrows-sort-down'} size="medium" />
          </button>
          <button
            ref={uploadMenuAnchorRef}
            className="border-border hover:bg-contrast flex items-center gap-1 rounded border px-2 py-1 text-sm"
            onClick={() => setUploadMenuVisible((visible) => !visible)}
            title={t('files:uploadFilesOrFolder')}
            data-localize-tooltip=""
            aria-haspopup="menu"
          >
            <Icon type="upload" size="medium" />
            {t('common:upload')}
            <Icon type="chevron-down" size="small" />
          </button>
          <Popover
            title={t('common:upload')}
            open={uploadMenuVisible}
            anchorElement={uploadMenuAnchorRef}
            togglePopover={() => setUploadMenuVisible(false)}
            side="bottom"
            align="end"
            className="py-2"
          >
            <Menu a11yLabel={t('common:upload')}>
              <MenuItem
                onClick={() => {
                  setUploadMenuVisible(false)
                  uploadNewFiles()
                }}
              >
                <Icon type="upload" className="text-neutral mr-2" />
                {t('uploadFiles')}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setUploadMenuVisible(false)
                  void uploadFolder()
                }}
              >
                <Icon type="folder" className="text-neutral mr-2" />
                {t('uploadFolder')}
              </MenuItem>
              {deviceHasCamera && (
                <>
                  <MenuItem
                    onClick={() => {
                      setUploadMenuVisible(false)
                      setCaptureType('photo')
                    }}
                  >
                    <Icon type="camera" className="text-neutral mr-2" />
                    {t('takePhoto')}
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setUploadMenuVisible(false)
                      setCaptureType('video')
                    }}
                  >
                    <Icon type="camera" className="text-neutral mr-2" />
                    {t('recordVideo')}
                  </MenuItem>
                </>
              )}
            </Menu>
          </Popover>
        </div>
      </div>

      <FilesFolderBar
        navigationController={navigationController}
        activeFilter={folderFilter}
        onChange={itemListController.setFilesFolderFilter}
      />

      {selectionActive && (
        <BulkFileActionBar
          application={application}
          selectedFiles={selectedFiles}
          totalFileCount={sorted.length}
          onSelectAll={selectAll}
          onClearSelection={clearSelection}
          onFilesProcessed={deselectFiles}
          moreActions={
            <>
              <button
                ref={bulkMenuAnchorRef}
                className="border-border hover:bg-contrast flex items-center gap-1 rounded border px-2 py-1 text-sm"
                onClick={() => setBulkMenuVisible((visible) => !visible)}
              >
                <Icon type="more" size="medium" />
                {t('files:fileOptions')}
              </button>
              <Popover
                title={t('files:fileOptions')}
                open={bulkMenuVisible}
                anchorElement={bulkMenuAnchorRef}
                togglePopover={() => setBulkMenuVisible(false)}
                side="bottom"
                align="end"
                className="py-2"
              >
                <Menu a11yLabel={t('files:fileContextMenu')}>
                  <FileMenuOptions
                    closeMenu={() => setBulkMenuVisible(false)}
                    shouldShowRenameOption={true}
                    shouldShowAttachOption={false}
                    selectedFiles={selectedFiles}
                    omitBulkManagedActions={true}
                  />
                </Menu>
              </Popover>
            </>
          }
        />
      )}

      <div className="min-h-0 flex-grow overflow-hidden">
        {sorted.length === 0 ? (
          searchQuery.trim() ? (
            // A search with no hits is not an empty account or an empty folder;
            // showing "upload your first file" here would be actively misleading.
            <div className="text-passive-1 flex h-full flex-col items-center justify-center p-4 text-center">
              <div className="text-sm">{t('files:noFilesMatchQuery', { query: searchQuery.trim() })}</div>
              <button
                className="border-border hover:bg-contrast mt-4 flex items-center gap-1 rounded border px-3 py-1.5 text-sm"
                onClick={() => setSearchQuery('')}
              >
                <Icon type="close" size="medium" />
                {t('editor:clearSearch')}
              </button>
            </div>
          ) : folderFilter === FilesFolderFilterAll ? (
            // The account genuinely has no files. EmptyFilesView is the shared
            // illustrated state whose artwork follows the theme (db27cca2).
            <EmptyFilesView addNewItem={uploadNewFiles} />
          ) : (
            // Files exist but none in the selected folder — say that instead of
            // claiming the account is empty, and offer a way back to everything.
            <div className="text-passive-1 flex h-full flex-col items-center justify-center p-4 text-center">
              <div className="text-sm">{t('noFilesInFolder')}</div>
              <button
                className="border-border hover:bg-contrast mt-4 flex items-center gap-1 rounded border px-3 py-1.5 text-sm"
                onClick={() => itemListController.setFilesFolderFilter(FilesFolderFilterAll)}
              >
                <Icon type="attachment-file" size="medium" />
                {t('allFiles')}
              </button>
            </div>
          )
        ) : (
          <div className="h-full min-h-0 [&>div]:h-full">
            <Table table={table} />
          </div>
        )}
      </div>
      {rowMenu && (
        <ItemOptionsMenu items={[rowMenu.file]} open={true} anchorPoint={rowMenu.position} closeMenu={closeRowMenu} />
      )}
      {searchContents && (
        <AttachmentContentsSearchDialog
          application={application}
          files={folderFiles}
          initialQuery={searchQuery}
          close={() => setSearchContents(false)}
        />
      )}
      <ModalOverlay isOpen={captureType === 'photo'} close={() => setCaptureType(undefined)}>
        <PhotoCaptureModal filesController={application.filesController} close={() => setCaptureType(undefined)} />
      </ModalOverlay>
      <ModalOverlay isOpen={captureType === 'video'} close={() => setCaptureType(undefined)}>
        <VideoCaptureModal filesController={application.filesController} close={() => setCaptureType(undefined)} />
      </ModalOverlay>
    </div>
  )
})

export default FilesView
