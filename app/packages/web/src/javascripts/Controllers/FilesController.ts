import { FileDownloadProgress, FilesClientInterface, OnChunkCallbackNoProgress } from '@standardnotes/files'
import { FilePreviewModalController } from './FilePreviewModalController'
import { FileItemAction, FileItemActionType } from '@/Components/AttachedFilesPopover/PopoverFileItemAction'
import { parsePdfDeepLink } from '@/Components/FilePreview/PdfDeepLink'
import { BYTES_IN_ONE_MEGABYTE, LARGE_FILE_THRESHOLD, MAX_LOCAL_FILE_SIZE } from '@/Constants/Constants'
import {
  ArchiveManager,
  confirmDialog,
  IsNativeMobileWeb,
  VaultDisplayServiceInterface,
} from '@standardnotes/ui-services'
import { concatenateUint8Arrays } from '@/Utils/ConcatenateUint8Arrays'
import { ClassicFileReader, StreamingFileReader, StreamingFileSaver, ClassicFileSaver } from '@standardnotes/filepicker'
import { parseAndCreateZippableFileName, parseFileName } from '@standardnotes/utils'
import {
  AlertService,
  ChallengeReason,
  ClientDisplayableError,
  ContentType,
  escapeHtmlString,
  FileItem,
  InternalEventBusInterface,
  isFile,
  ItemManagerInterface,
  MobileDeviceInterface,
  MutatorClientInterface,
  Platform,
  ProtectionsClientInterface,
  SNNote,
  SyncServiceInterface,
  UuidGenerator,
  VaultServiceInterface,
} from '@standardnotes/snjs'
import { addToast, dismissToast, ToastType, updateToast } from '@standardnotes/toast'
import { action, makeObservable, observable, reaction } from 'mobx'
import { AbstractViewController } from './Abstract/AbstractViewController'
import { NotesController } from './NotesController/NotesController'
import { downloadOrShareBlobBasedOnPlatform } from '@/Utils/DownloadOrShareBasedOnPlatform'
import { truncateString } from '@/Components/SuperEditor/Utils'
import { RecentActionsState } from '../Application/Recents'
import { stripImageMetadata } from '@/Utils/StripImageMetadata'
import { getStripImageMetadataEnabled } from '@/Utils/StripImageMetadataSetting'
import { achievements, METRICS } from '@/Achievements'
import { FileArchiveDownloadError, formatFileDownloadError, sanitizeFileErrorDetail } from '@/Utils/FileErrorMessage'
import { BulkFileProgress, BulkFileResult, runBulkFileOperation } from '@/Components/FilesView/bulkFileOperation'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

const UnprotectedFileActions = [FileItemActionType.ToggleFileProtection]
const NonMutatingFileActions = [FileItemActionType.DownloadFile, FileItemActionType.PreviewFile]

function formatUploadSize(bytes: number): string {
  return new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 0,
  }).format(bytes / BYTES_IN_ONE_MEGABYTE)
}

function uploadProgressCopy(name: string, progress: number, localOnly = false) {
  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(progress / 100)
  return {
    message: i18n.t(localOnly ? 'files:attachmentUploadSavingLocal' : 'files:inlineAttachmentUploading', {
      name,
      percent,
    }),
  }
}

function uploadFailureCopy(name: string, localOnly: boolean, error: unknown) {
  const message = i18n.t(localOnly ? 'files:attachmentUploadLocalFailed' : 'files:attachmentUploadFailed', { name })
  const detail = error instanceof ClientDisplayableError ? sanitizeFileErrorDetail(error.text) : undefined
  return { message: detail ? i18n.t('files:attachmentUploadFailureDetail', { message, detail }) : message }
}

/**
 * Standard Red Notes: how long the explicit "download/save this file" flow waits
 * with NO decrypted bytes arriving before it tears the transfer down and says so.
 *
 * It needs one because nothing else on this path has a reachable bound. The
 * per-request fetch deadline for a file transfer is `FILE_TRANSFER_REQUEST_TIMEOUT_MS`
 * (ONE HOUR, because a legitimate large chunk may genuinely take that long), and
 * the `/files/` reverse-proxy route is configured with a matching `proxy_read_timeout
 * 3600s`. So a `/files/v1/files` range request that stalls left this method awaiting
 * `files.downloadFile` for an hour with a "Downloading file … (0%)" progress toast on
 * screen, no error, and no way for the user to tell a stalled transfer from a slow
 * one. <FilePreview> already bounds its own attempts this way
 * (`PREVIEW_DOWNLOAD_IDLE_TIMEOUT_MS`); the save path did not, which is why the same
 * underlying stall showed up as "this file can't be previewed" in one place and as a
 * permanent spinner in the other.
 *
 * This bounds the CLIENT's wait so the failure becomes visible. It does not and
 * cannot fix whatever makes the request stall.
 */
export const FILE_DOWNLOAD_IDLE_TIMEOUT_MS = 45_000
export const FILE_DOWNLOAD_STALLED_MESSAGE = `The file server sent no data for ${Math.round(
  FILE_DOWNLOAD_IDLE_TIMEOUT_MS / 1000,
)} seconds, so the download was stopped.`

type FileContextMenuLocation = { x: number; y: number }

export enum FilesControllerEvent {
  FileUploadedToNote = 'FileUploadedToNote',
  FileUploadFinished = 'FileUploadFinished',
  UploadAndInsertFile = 'UploadAndInsertFile',
}

export type FilesControllerEventData = {
  [FilesControllerEvent.FileUploadedToNote]?: {
    uuid: string
  }
  [FilesControllerEvent.FileUploadFinished]?: {
    uploadedFile: FileItem
  }
  [FilesControllerEvent.UploadAndInsertFile]?: {
    fileOrHandle: File | FileSystemFileHandle
  }
}

export class FilesController extends AbstractViewController<FilesControllerEvent, FilesControllerEventData> {
  allFiles: FileItem[] = []
  attachedFiles: FileItem[] = []
  showFileContextMenu = false
  showProtectedOverlay = false
  fileContextMenuLocation: FileContextMenuLocation = { x: 0, y: 0 }

  shouldUseStreamingAPI = StreamingFileSaver.available()
  reader = this.shouldUseStreamingAPI ? StreamingFileReader : ClassicFileReader
  maxFileSize = this.reader.maximumFileSize()

  uploadProgressMap: Map<
    string,
    {
      file: File
      progress: number
      localOnly?: boolean
    }
  > = new Map()

  override deinit(): void {
    super.deinit()
    ;(this.notesController as unknown) = undefined
    ;(this.filePreviewModalController as unknown) = undefined
  }

  constructor(
    private notesController: NotesController,
    private filePreviewModalController: FilePreviewModalController,
    private archiveService: ArchiveManager,
    private vaultDisplayService: VaultDisplayServiceInterface,
    private vaults: VaultServiceInterface,
    private items: ItemManagerInterface,
    private files: FilesClientInterface,
    private mutator: MutatorClientInterface,
    private sync: SyncServiceInterface,
    private protections: ProtectionsClientInterface,
    private alerts: AlertService,
    private platform: Platform,
    private mobileDevice: MobileDeviceInterface | undefined,
    private _isNativeMobileWeb: IsNativeMobileWeb,
    private recents: RecentActionsState,
    private isAuthorizedToRenderItem: (file: FileItem) => boolean,
    eventBus: InternalEventBusInterface,
  ) {
    super(eventBus)

    makeObservable(this, {
      allFiles: observable,
      attachedFiles: observable,
      showFileContextMenu: observable,
      fileContextMenuLocation: observable,

      showProtectedOverlay: observable,

      reloadAllFiles: action,
      reloadAttachedFiles: action,
      setShowFileContextMenu: action,
      setShowProtectedOverlay: action,
      setFileContextMenuLocation: action,

      uploadProgressMap: observable,
    })

    this.disposers.push(
      items.streamItems(ContentType.TYPES.File, () => {
        this.reloadAllFiles()
        this.reloadAttachedFiles()
      }),
    )

    this.disposers.push(
      reaction(
        () => notesController.selectedNotes,
        () => {
          this.reloadAttachedFiles()
        },
      ),
    )
  }

  setShowFileContextMenu = (enabled: boolean) => {
    this.showFileContextMenu = enabled
  }

  setShowProtectedOverlay = (enabled: boolean) => {
    this.showProtectedOverlay = enabled
  }

  setFileContextMenuLocation = (location: FileContextMenuLocation) => {
    this.fileContextMenuLocation = location
  }

  reloadAllFiles = () => {
    this.allFiles = this.items.getDisplayableFiles()
  }

  reloadAttachedFiles = () => {
    const note = this.notesController.firstSelectedNote
    if (note) {
      this.attachedFiles = this.items.itemsReferencingItem(note).filter(isFile)
    }
  }

  deleteFile = async (file: FileItem) => {
    const shouldDelete = await confirmDialog({
      text: i18n.t('files:attachmentListDeleteConfirmNamed', { name: escapeHtmlString(file.name) }),
      confirmButtonStyle: 'danger',
    })
    if (shouldDelete) {
      const deletingToastId = addLocalizedToast({ type: ToastType.Loading }, () => ({
        message: i18n.t('files:attachmentListDeleting', { name: file.name }),
      }))
      const error = await this.files.deleteFile(file)
      dismissToast(deletingToastId)
      // The service already explained the failure in a dialog, and it may have
      // left the item in place on purpose. Claiming success here (which this
      // did unconditionally) contradicted both.
      addLocalizedToast({ type: error ? ToastType.Error : ToastType.Success }, () => ({
        message: i18n.t(error ? 'files:attachmentListDeleteFailed' : 'files:attachmentListDeleted', {
          name: file.name,
        }),
      }))
    }
  }

  attachFileToSelectedNote = async (file: FileItem) => {
    const note = this.notesController.firstSelectedNote
    if (!note) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('files:attachmentListNoNoteAttach') }))
      return
    }

    await this.mutator.associateFileWithNote(file, note)
  }

  detachFileFromNote = async (file: FileItem) => {
    const note = this.notesController.firstSelectedNote
    if (!note) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('files:attachmentListNoNoteDetach') }))
      return
    }
    await this.mutator.disassociateFileWithNote(file, note)
    achievements.markEvent(METRICS.fileDetached)
  }

  toggleFileProtection = async (file: FileItem) => {
    let result: FileItem | undefined
    if (file.protected) {
      result = await this.protections.unprotectFile(file)
    } else {
      result = await this.protections.protectFile(file)
    }
    const isProtected = result ? result.protected : file.protected
    return isProtected
  }

  authorizeProtectedActionForFile = async (file: FileItem, challengeReason: ChallengeReason) => {
    const authorizedFiles = await this.protections.authorizeProtectedActionForItems([file], challengeReason)
    const isAuthorized = authorizedFiles.length > 0 && authorizedFiles.includes(file)
    return isAuthorized
  }

  renameFile = async (file: FileItem, fileName: string) => {
    await this.mutator.renameFile(file, fileName)
  }

  /**
   * Open a PDF (or any) file from an `sn-file://<uuid>#page=N[&quote=...]` deep
   * link, jumping the viewer to the encoded page/quote. This is the entry point
   * a note's link system can call when a deep link is clicked.
   */
  openFileDeepLink = async (link: string): Promise<boolean> => {
    const parsed = parsePdfDeepLink(link)
    if (!parsed) {
      return false
    }

    const file = this.items.findItem(parsed.fileUuid)
    if (!file || !isFile(file)) {
      return false
    }

    if (file.protected) {
      const authorized = await this.authorizeProtectedActionForFile(file, ChallengeReason.AccessProtectedFile)
      if (!authorized) {
        return false
      }
    }

    this.filePreviewModalController.activate(file, undefined, { page: parsed.page, quote: parsed.quote })
    this.recents.add(file.uuid)
    return true
  }

  handleFileAction = async (
    action: FileItemAction,
  ): Promise<{
    didHandleAction: boolean
  }> => {
    let file = this.items.findItem<FileItem>(action.payload.file.uuid)
    if (!file || !isFile(file)) {
      return { didHandleAction: false }
    }
    let isAuthorizedForAction = true

    const requiresAuthorization = file.protected && !UnprotectedFileActions.includes(action.type)

    if (requiresAuthorization) {
      isAuthorizedForAction = await this.authorizeProtectedActionForFile(file, ChallengeReason.AccessProtectedFile)
    }

    if (!isAuthorizedForAction) {
      return {
        didHandleAction: false,
      }
    }

    // The prompt can overlap sync, deletion, protection, or a same-UUID remote
    // replacement. Never continue with the stale snapshot supplied by the menu.
    file = this.items.findItem<FileItem>(file.uuid)
    if (!file || !isFile(file)) {
      return { didHandleAction: false }
    }

    if (NonMutatingFileActions.includes(action.type) && !this.isAuthorizedToRenderItem(file)) {
      return { didHandleAction: false }
    }

    switch (action.type) {
      case FileItemActionType.AttachFileToNote:
        await this.attachFileToSelectedNote(file)
        break
      case FileItemActionType.DetachFileToNote:
        await this.detachFileFromNote(file)
        break
      case FileItemActionType.DeleteFile:
        await this.deleteFile(file)
        break
      case FileItemActionType.DownloadFile:
        await this.downloadFile(file, action.payload.directoryHandle)
        break
      case FileItemActionType.ToggleFileProtection: {
        const isProtected = await this.toggleFileProtection(file)
        action.callback(isProtected)
        break
      }
      case FileItemActionType.RenameFile:
        await this.renameFile(file, action.payload.name)
        break
      case FileItemActionType.PreviewFile:
        if (action.payload.pdfTarget) {
          if (file.remoteIdentifier !== action.payload.file.remoteIdentifier) {
            return { didHandleAction: false }
          }
          this.filePreviewModalController.activate(file, action.payload.otherFiles, action.payload.pdfTarget)
        } else {
          this.filePreviewModalController.activate(file, action.payload.otherFiles)
        }
        this.recents.add(file.uuid)
        break
    }

    if (!NonMutatingFileActions.includes(action.type)) {
      this.sync.sync().catch(console.error)
    }

    return {
      didHandleAction: true,
    }
  }

  /**
   * If the "Strip image metadata on upload" setting is enabled (default ON) and
   * the file is an image, return a metadata-stripped copy; otherwise return the
   * original file unchanged. Never throws — falls back to the original file on
   * any error so uploads always proceed.
   */
  private async maybeStripImageMetadata(file: File): Promise<File> {
    if (!file.type.startsWith('image/') || !getStripImageMetadataEnabled()) {
      return file
    }
    try {
      return await stripImageMetadata(file)
    } catch (error) {
      console.error('Failed to strip image metadata; uploading original', error)
      return file
    }
  }

  getFileBlob = async (file: FileItem): Promise<Blob | undefined> => {
    let authoritativeFile = this.items.findItem<FileItem>(file.uuid)
    if (!authoritativeFile || !isFile(authoritativeFile)) {
      return undefined
    }

    if (authoritativeFile.protected) {
      const authorized = await this.authorizeProtectedActionForFile(
        authoritativeFile,
        ChallengeReason.AccessProtectedFile,
      )
      if (!authorized) {
        return undefined
      }
    }

    authoritativeFile = this.items.findItem<FileItem>(file.uuid)
    if (!authoritativeFile || !isFile(authoritativeFile) || !this.isAuthorizedToRenderItem(authoritativeFile)) {
      return undefined
    }

    const chunks: Uint8Array[] = []
    const error = await this.files.downloadFile(authoritativeFile, async (decryptedChunk) => {
      chunks.push(decryptedChunk)
    })
    if (error) {
      return
    }
    const finalDecryptedBytes = concatenateUint8Arrays(chunks)
    return new Blob([finalDecryptedBytes], {
      type: authoritativeFile.mimeType,
    })
  }

  private async downloadFile(file: FileItem, directoryHandle?: FileSystemDirectoryHandle): Promise<void> {
    let downloadingToastId = ''
    let canShowProgressNotification = false
    let lastProgress: FileDownloadProgress | undefined

    const downloadTitle = () => i18n.t('files:attachmentListDownloading', { name: file.name })
    const progressCopy = () => {
      const source = lastProgress?.source
      const status =
        source === 'local'
          ? i18n.t('files:attachmentListDownloadingBackup', { name: file.name })
          : source === 'memcache'
            ? i18n.t('files:attachmentListDownloadingCache', { name: file.name })
            : downloadTitle()
      const percent = new Intl.NumberFormat(i18n.resolvedLanguage, {
        style: 'percent',
        maximumFractionDigits: 0,
      }).format(Math.floor(lastProgress?.percentComplete ?? 0) / 100)
      return { message: i18n.t('files:attachmentListProgress', { status, percent }) }
    }

    if (this.mobileDevice && this.platform === Platform.Android) {
      canShowProgressNotification = await this.mobileDevice.canDisplayNotifications()
    }

    // Bound the transfer on IDLENESS, not on total duration: a legitimately huge
    // file may take far longer than the window below, but it keeps delivering
    // chunks, and every chunk re-arms the timer. Only a transfer that delivers
    // nothing at all for the whole window is declared stalled.
    const abortController = new AbortController()
    let stalledWithoutBytes = false
    let idleTimeout: ReturnType<typeof setTimeout> | undefined
    const clearIdleTimeout = () => {
      if (idleTimeout !== undefined) {
        clearTimeout(idleTimeout)
        idleTimeout = undefined
      }
    }
    const armIdleTimeout = () => {
      clearIdleTimeout()
      idleTimeout = setTimeout(() => {
        stalledWithoutBytes = true
        abortController.abort()
      }, FILE_DOWNLOAD_IDLE_TIMEOUT_MS)
    }

    try {
      let saver = this.shouldUseStreamingAPI ? new StreamingFileSaver(file.name) : new ClassicFileSaver()
      let didSelectFileToStreamTo = false

      if (isUsingStreamingSaver(saver)) {
        const fileHandle = directoryHandle
          ? await directoryHandle.getFileHandle(file.name, { create: true })
          : undefined
        didSelectFileToStreamTo = await saver.selectFileToSaveTo(fileHandle)
      }

      if (isUsingStreamingSaver(saver) && !didSelectFileToStreamTo) {
        saver = new ClassicFileSaver()
      }

      if (this.mobileDevice && canShowProgressNotification) {
        downloadingToastId = await this.mobileDevice.displayNotification({
          title: downloadTitle(),
          android: {
            progress: { max: 100, current: 0, indeterminate: true },
            onlyAlertOnce: true,
          },
        })
      } else {
        downloadingToastId = addLocalizedToast({ type: ToastType.Progress, progress: 0 }, progressCopy)
      }

      const decryptedBytesArray: Uint8Array[] = []

      armIdleTimeout()
      const result = await this.files.downloadFile(
        file,
        async (decryptedBytes, progress) => {
          armIdleTimeout()

          if (isUsingStreamingSaver(saver)) {
            await saver.pushBytes(decryptedBytes)
          } else {
            decryptedBytesArray.push(decryptedBytes)
          }

          const progressPercent = Math.floor(progress.percentComplete)
          lastProgress = progress

          if (this.mobileDevice && canShowProgressNotification) {
            this.mobileDevice
              .displayNotification({
                id: downloadingToastId,
                title: downloadTitle(),
                android: {
                  progress: { max: 100, current: progressPercent, indeterminate: false },
                  onlyAlertOnce: true,
                },
              })
              .catch(console.error)
          } else {
            updateToast(downloadingToastId, {
              ...progressCopy(),
              progress: progressPercent,
            })
          }
        },
        { signal: abortController.signal },
      )
      clearIdleTimeout()

      // An aborted transfer resolves WITHOUT an error (the download operation
      // treats its own cancellation as control flow), so a stalled download
      // would otherwise fall through to "Successfully downloaded file" having
      // written a truncated file. Name the stall instead.
      if (stalledWithoutBytes) {
        throw new Error(FILE_DOWNLOAD_STALLED_MESSAGE)
      }

      if (result instanceof ClientDisplayableError) {
        throw new Error(result.text)
      }

      if (isUsingStreamingSaver(saver)) {
        await saver.finish()
      } else {
        const finalBytes = concatenateUint8Arrays(decryptedBytesArray)
        const blob = new Blob([finalBytes], {
          type: file.mimeType,
        })
        await downloadOrShareBlobBasedOnPlatform({
          archiveService: this.archiveService,
          platform: this.platform,
          mobileDevice: this.mobileDevice,
          blob,
          filename: file.name,
          isNativeMobileWeb: this._isNativeMobileWeb.execute().getValue(),
          showToastOnAndroid: false,
        })
      }

      if (this.mobileDevice && canShowProgressNotification) {
        await this.mobileDevice.displayNotification({
          title: i18n.t('files:attachmentListDownloadedNamed', { name: file.name }),
        })
      } else {
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: i18n.t(
            lastProgress?.source === 'local'
              ? 'files:attachmentListDownloadedBackup'
              : 'files:attachmentListDownloaded',
          ),
        }))
      }
    } catch (error) {
      // Our OWN idle abort surfaces as a DOMException AbortError on some paths
      // (the request handler rethrows the caller's cancellation), and that branch
      // below is reserved for a cancellation the USER asked for. Resolve the stall
      // to its stated failure first so it can never be silently swallowed.
      const failure = stalledWithoutBytes ? new Error(FILE_DOWNLOAD_STALLED_MESSAGE) : error

      if (!(failure instanceof DOMException && failure.name === 'AbortError')) {
        console.error(failure)

        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: formatFileDownloadError(
            stalledWithoutBytes
              ? i18n.t('files:attachmentListDownloadStall', {
                  seconds: Math.round(FILE_DOWNLOAD_IDLE_TIMEOUT_MS / 1000),
                })
              : failure,
          ),
          actions: [
            {
              label: i18n.t('files:attachmentListRetry'),
              handler: (retryToastId: string) => {
                dismissToast(retryToastId)
                void this.downloadFile(file, directoryHandle)
              },
            },
          ],
        }))
      }
    } finally {
      clearIdleTimeout()
    }

    if (downloadingToastId) {
      if (this.mobileDevice && canShowProgressNotification) {
        this.mobileDevice.cancelNotification(downloadingToastId).catch(console.error)
      } else {
        dismissToast(downloadingToastId)
      }
    }
  }

  alertIfFileExceedsSizeLimit = (file: File): boolean => {
    if (!this.shouldUseStreamingAPI && this.maxFileSize && file.size >= this.maxFileSize) {
      this.alerts
        .alert(
          i18n.t('files:attachmentUploadBrowserLimit', { limit: formatUploadSize(this.maxFileSize) }),
          i18n.t('files:attachmentUploadCannotUpload', { name: escapeHtmlString(file.name) }),
        )
        .catch(console.error)
      return true
    }
    return false
  }

  /**
   * Rejects files above the absolute max (500 MB). Large local-only files are persisted
   * encrypted in IndexedDB and held in memory while encrypting, so we hard-cap the size to
   * avoid quota errors and tab crashes.
   */
  private alertIfFileExceedsLocalMax = (file: File): boolean => {
    if (file.size > MAX_LOCAL_FILE_SIZE) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t('files:attachmentUploadLocalLimit', {
          name: file.name,
          size: formatUploadSize(file.size),
          limit: formatUploadSize(MAX_LOCAL_FILE_SIZE),
        }),
      }))
      return true
    }
    return false
  }

  /**
   * Asks the user to confirm keeping a large file on this device only (not synced). Returns
   * true if the user confirms.
   */
  private async confirmLargeLocalOnlyFile(file: File): Promise<boolean> {
    return confirmDialog({
      title: i18n.t('files:attachmentUploadLocalConfirmTitle'),
      text: i18n.t('files:attachmentUploadLocalConfirmBody', {
        name: escapeHtmlString(file.name),
        size: formatUploadSize(file.size),
        limit: formatUploadSize(LARGE_FILE_THRESHOLD),
      }),
      confirmButtonText: i18n.t('files:attachmentUploadKeepOnDevice'),
      confirmButtonStyle: 'info',
    })
  }

  /**
   * Encrypts the file locally and stores it in local (IndexedDB) storage, then creates a
   * `localOnly`-flagged file item (excluded from sync). Mirrors the chunked read loop used for
   * server uploads but pushes encrypted bytes into local storage instead of the network.
   */
  private async uploadLocalOnlyFile(
    fileToUpload: File,
    uuid: string,
    options: {
      showToast: boolean
      onUploadStart?: (fileUuid: string) => void
      onUploadFinish?: () => void
    },
  ): Promise<FileItem | undefined> {
    const { showToast, onUploadStart, onUploadFinish } = options
    const minimumChunkSize = this.files.minimumChunkSize()

    if (onUploadStart) {
      onUploadStart(uuid)
    }

    this.uploadProgressMap.set(uuid, { file: fileToUpload, progress: 0, localOnly: true })

    const operation = this.files.beginNewLocalOnlyFileUpload(fileToUpload.size)

    let percentComplete = 0
    const progressCopy = () => uploadProgressCopy(fileToUpload.name, percentComplete, true)
    const toastId = showToast ? addLocalizedToast({ type: ToastType.Progress, progress: 0 }, progressCopy) : undefined
    const onChunk: OnChunkCallbackNoProgress = async ({ data, isLast }) => {
      this.files.pushBytesForLocalOnlyUpload(operation, data, isLast)

      percentComplete = Math.round((operation.decryptedSize / Math.max(fileToUpload.size, 1)) * 100)
      this.uploadProgressMap.set(uuid, { file: fileToUpload, progress: percentComplete, localOnly: true })
      if (toastId) {
        updateToast(toastId, { ...progressCopy(), progress: percentComplete })
      }
    }

    let savedFile: FileItem | ClientDisplayableError
    try {
      const fileResult = await this.reader.readFile(fileToUpload, minimumChunkSize, onChunk)
      if (!fileResult.mimeType) {
        const { ext } = parseFileName(fileToUpload.name)
        fileResult.mimeType = await this.archiveService.getMimeType(ext)
      }
      savedFile = await this.files.finishLocalOnlyUpload(operation, fileResult, uuid)
    } finally {
      if (toastId) {
        dismissToast(toastId)
      }
    }

    if (savedFile instanceof ClientDisplayableError) {
      addLocalizedToast({ type: ToastType.Error }, () => uploadFailureCopy(fileToUpload.name, true, savedFile))
      return undefined
    }

    if (onUploadFinish) {
      onUploadFinish()
    }

    this.notifyEvent(FilesControllerEvent.FileUploadFinished, {
      [FilesControllerEvent.FileUploadFinished]: { uploadedFile: savedFile },
    })

    if (showToast) {
      addLocalizedToast({ type: ToastType.Success, autoClose: true }, () => ({
        message: i18n.t('files:attachmentUploadSavedLocal', { name: savedFile.name }),
      }))
    }

    return savedFile
  }

  public async selectAndUploadNewFiles(note?: SNNote, callback?: (file: FileItem) => void) {
    const selectedFiles = await this.reader.selectFiles()

    await this.uploadFiles(
      selectedFiles.map((file) => ({ file, path: file.name })),
      {
        note,
        onFileUploaded: callback ? (file) => callback(file) : undefined,
      },
    )
  }

  /**
   * Upload a batch of files (optionally carrying a relative `path` for folder
   * recreation) with overall "n of m" progress and per-file error isolation.
   *
   * Uploads run with bounded concurrency rather than one-at-a-time prompts. Each
   * file is routed through {@link uploadNewFile} with `showToast: false`, so the
   * existing per-file size, large-file/local-only confirmation and local-max
   * logic is fully preserved — we never bypass it. A single failed file does not
   * abort the batch; failures are counted and surfaced in the final toast.
   */
  public async uploadFiles(
    files: { file: File | FileSystemFileHandle; path?: string }[],
    options: {
      note?: SNNote
      concurrency?: number
      /** Called after each successful upload with the resulting item and its source relative path. */
      onFileUploaded?: (file: FileItem, path?: string) => void | Promise<void>
    } = {},
  ): Promise<{ uploaded: FileItem[]; failed: number }> {
    const { note, onFileUploaded } = options
    const concurrency = Math.max(1, options.concurrency ?? 3)

    const total = files.length
    if (total === 0) {
      return { uploaded: [], failed: 0 }
    }

    if (total === 1) {
      // Single file: defer to the rich single-file toast/flow.
      const uploaded = await this.uploadNewFile(files[0].file, { note })
      if (uploaded) {
        await onFileUploaded?.(uploaded, files[0].path)
        return { uploaded: [uploaded], failed: 0 }
      }
      return { uploaded: [], failed: 1 }
    }

    let completed = 0
    let failed = 0
    const uploaded: FileItem[] = []

    const batchToastId = addToast({
      type: ToastType.Progress,
      message: `Uploading ${total} files (0 of ${total})`,
      progress: 0,
    })

    const updateBatchToast = () => {
      const done = completed + failed
      updateToast(batchToastId, {
        message: `Uploading ${total} files (${done} of ${total})`,
        progress: Math.round((done / total) * 100),
      })
    }

    const queue = [...files]

    const worker = async () => {
      for (;;) {
        const next = queue.shift()
        if (!next) {
          return
        }
        try {
          const result = await this.uploadNewFile(next.file, { note, showToast: false })
          if (result) {
            completed += 1
            uploaded.push(result)
            await onFileUploaded?.(result, next.path)
          } else {
            // uploadNewFile returns undefined when the user declines a large
            // local-only file or the file is rejected by size limits — count it
            // as a (non-fatal) skip/failure so the batch keeps going.
            failed += 1
          }
        } catch (error) {
          console.error(error)
          failed += 1
        }
        updateBatchToast()
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()))

    dismissToast(batchToastId)

    if (failed === 0) {
      addToast({
        type: ToastType.Success,
        message: `Uploaded ${completed} files`,
        autoClose: true,
      })
    } else {
      addToast({
        type: completed > 0 ? ToastType.Success : ToastType.Error,
        message: `Uploaded ${completed} of ${total} files${failed > 0 ? ` (${failed} skipped or failed)` : ''}`,
        autoClose: true,
      })
    }

    return { uploaded, failed }
  }

  public async uploadNewFile(
    fileOrHandle: File | FileSystemFileHandle,
    options: {
      showToast?: boolean
      note?: SNNote
      onUploadStart?: (fileUuid: string) => void
      onUploadFinish?: () => void
    } = {},
  ): Promise<FileItem | undefined> {
    const { showToast = true, note, onUploadStart, onUploadFinish } = options

    let toastId: string | undefined
    let canShowProgressNotification = false
    // Captured for the catch block so a failure alert can name the attachment.
    let uploadFileName = fileOrHandle.name
    let localOnly = false

    if (showToast && this.mobileDevice && this.platform === Platform.Android) {
      canShowProgressNotification = await this.mobileDevice.canDisplayNotifications()
    }

    try {
      const minimumChunkSize = this.files.minimumChunkSize()

      const resolvedFile =
        fileOrHandle instanceof File
          ? fileOrHandle
          : fileOrHandle instanceof FileSystemFileHandle && this.shouldUseStreamingAPI
            ? await fileOrHandle.getFile()
            : undefined

      if (!resolvedFile) {
        return
      }

      // Privacy: strip EXIF/GPS/metadata from images before they are read,
      // encrypted, and uploaded (default ON; user can opt out). Only images are
      // touched; non-image files pass through untouched. Applies to both synced
      // and local-only uploads since the local-only branch reuses fileToUpload.
      const fileToUpload = await this.maybeStripImageMetadata(resolvedFile)
      uploadFileName = fileToUpload.name

      if (this.alertIfFileExceedsSizeLimit(fileToUpload)) {
        return
      }

      // Reject anything above the absolute local maximum (500 MB).
      if (this.alertIfFileExceedsLocalMax(fileToUpload)) {
        return
      }

      const uuid = UuidGenerator.GenerateUuid()

      // Large files (> 100 MB) are kept on this device only and never uploaded/synced.
      if (fileToUpload.size > LARGE_FILE_THRESHOLD) {
        const confirmed = await this.confirmLargeLocalOnlyFile(fileToUpload)
        if (!confirmed) {
          return undefined
        }
        localOnly = true
        return await this.uploadLocalOnlyFile(fileToUpload, uuid, { showToast, onUploadStart, onUploadFinish })
      }

      this.uploadProgressMap.set(uuid, {
        file: fileToUpload,
        progress: 0,
      })

      if (onUploadStart) {
        onUploadStart(uuid)
      }

      const vaultForNote = note ? this.vaults.getItemVault(note) : undefined

      const operation = await this.files.beginNewFileUpload(
        fileToUpload.size,
        vaultForNote || this.vaultDisplayService.exclusivelyShownVault,
      )

      if (operation instanceof ClientDisplayableError) {
        addLocalizedToast({ type: ToastType.Error }, () => uploadFailureCopy(fileToUpload.name, false, operation))
        return undefined
      }

      let percentComplete = operation.getProgress().percentComplete
      const progressCopy = () => uploadProgressCopy(fileToUpload.name, percentComplete)

      this.uploadProgressMap.set(uuid, {
        file: fileToUpload,
        progress: percentComplete,
      })

      if (showToast) {
        if (this.mobileDevice && canShowProgressNotification) {
          toastId = await this.mobileDevice.displayNotification({
            title: i18n.t('files:attachmentUploadNotification', { name: fileToUpload.name }),
            android: {
              progress: { max: 100, current: percentComplete, indeterminate: true },
              onlyAlertOnce: true,
            },
          })
        } else {
          toastId = addLocalizedToast({ type: ToastType.Progress, progress: percentComplete }, progressCopy)
        }
      }

      const onChunk: OnChunkCallbackNoProgress = async ({ data, index, isLast }) => {
        // CRITICAL: pushBytesForUpload RETURNS (does not throw) a
        // ClientDisplayableError when a chunk fails to upload. Discarding it meant
        // a mid-upload chunk failure on a large multi-chunk file was silently
        // swallowed — the loop kept going, finishUpload still "succeeded", and a
        // FileItem advertising the full size was synced over an incomplete upload
        // (a "ghost attachment", only discovered later on download). Throw so the
        // streaming read aborts, the user is alerted (outer catch), and no partial
        // FileItem is ever inserted.
        const pushResult = await this.files.pushBytesForUpload(operation, data, index, isLast)
        if (pushResult instanceof ClientDisplayableError) {
          throw pushResult
        }

        percentComplete = Math.round(operation.getProgress().percentComplete)
        this.uploadProgressMap.set(uuid, {
          file: fileToUpload,
          progress: percentComplete,
        })
        if (toastId) {
          if (this.mobileDevice && canShowProgressNotification) {
            await this.mobileDevice.displayNotification({
              id: toastId,
              title: i18n.t('files:attachmentUploadNotification', { name: fileToUpload.name }),
              android: {
                progress: { max: 100, current: percentComplete, indeterminate: false },
                onlyAlertOnce: true,
              },
            })
          } else {
            updateToast(toastId, { ...progressCopy(), progress: percentComplete })
          }
        }
      }

      const fileResult = await this.reader.readFile(fileToUpload, minimumChunkSize, onChunk)

      if (!fileResult.mimeType) {
        const { ext } = parseFileName(fileToUpload.name)
        fileResult.mimeType = await this.archiveService.getMimeType(ext)
      }

      const uploadedFile = await this.files.finishUpload(operation, fileResult, uuid)

      if (uploadedFile instanceof ClientDisplayableError) {
        if (toastId) {
          if (this.mobileDevice && canShowProgressNotification) {
            this.mobileDevice.cancelNotification(toastId).catch(console.error)
          }
          dismissToast(toastId)
        }
        addLocalizedToast({ type: ToastType.Error }, () => uploadFailureCopy(fileToUpload.name, false, uploadedFile))
        return undefined
      }

      // Achievements: a file attachment was successfully uploaded (web-local).
      achievements.increment(METRICS.fileAttachmentsTotal)

      if (onUploadFinish) {
        onUploadFinish()
      }

      this.notifyEvent(FilesControllerEvent.FileUploadFinished, {
        [FilesControllerEvent.FileUploadFinished]: { uploadedFile },
      })

      if (toastId) {
        if (this.mobileDevice && canShowProgressNotification) {
          this.mobileDevice.cancelNotification(toastId).catch(console.error)
        }
        dismissToast(toastId)
      }
      if (showToast) {
        if (this.mobileDevice && canShowProgressNotification) {
          this.mobileDevice
            .displayNotification({
              id: uploadedFile.uuid,
              title: i18n.t('files:attachmentUploadUploaded', { name: uploadedFile.name }),
              android: {
                actions: [
                  {
                    title: i18n.t('common:open'),
                    pressAction: {
                      id: 'open-file',
                    },
                  },
                ],
              },
            })
            .catch(console.error)
        } else {
          addLocalizedToast({ type: ToastType.Success, autoClose: true }, () => ({
            message: i18n.t('files:attachmentUploadUploaded', { name: uploadedFile.name }),
            actions: [
              {
                label: i18n.t('common:open'),
                handler: (toastId: string) => {
                  void this.handleFileAction({
                    type: FileItemActionType.PreviewFile,
                    payload: { file: uploadedFile },
                  })
                  dismissToast(toastId)
                },
              },
            ],
          }))
        }
      }

      return uploadedFile
    } catch (error) {
      console.error(error)

      const failureCopy = () => uploadFailureCopy(uploadFileName, localOnly, error)

      if (toastId) {
        if (this.mobileDevice && canShowProgressNotification) {
          this.mobileDevice.cancelNotification(toastId).catch(console.error)
        }
        dismissToast(toastId)
      }
      if (this.mobileDevice && canShowProgressNotification) {
        this.mobileDevice
          .displayNotification({
            title: failureCopy().message,
          })
          .catch(console.error)
      } else {
        addLocalizedToast({ type: ToastType.Error }, failureCopy)
      }
    }

    return undefined
  }

  notifyObserversOfUploadedFileLinkingToCurrentNote(fileUuid: string) {
    this.notifyEvent(FilesControllerEvent.FileUploadedToNote, {
      [FilesControllerEvent.FileUploadedToNote]: { uuid: fileUuid },
    })
  }

  uploadAndInsertFileToCurrentNote(fileOrHandle: File | FileSystemFileHandle) {
    this.notifyEvent(FilesControllerEvent.UploadAndInsertFile, {
      [FilesControllerEvent.UploadAndInsertFile]: { fileOrHandle },
    })
  }

  /**
   * Resolves with a per-file verdict, or `undefined` when the user declines the
   * confirmation. Deletion is irreversible and a bulk selection can be large, so
   * the prompt names the exact count and every file is attempted independently —
   * a failure part-way through must never be reported as a clean sweep.
   */
  deleteFilesPermanently = async (
    files: FileItem[],
    options: { onProgress?: (progress: BulkFileProgress) => void } = {},
  ): Promise<BulkFileResult | undefined> => {
    if (files.length === 0) {
      return { succeeded: [], failed: [] }
    }

    const title = i18n.t('common:deletePermanently')
    const text =
      files.length === 1
        ? i18n.t('files:attachmentListDeleteConfirmNamed', { name: escapeHtmlString(files[0].name) })
        : i18n.t('files:attachmentListDeleteConfirmBatch', { count: files.length })

    const confirmed = await confirmDialog({
      title,
      text,
      confirmButtonText:
        files.length === 1
          ? i18n.t('common:delete')
          : i18n.t('files:attachmentListDeleteBatch', { count: files.length }),
      confirmButtonStyle: 'danger',
    })

    if (!confirmed) {
      return undefined
    }

    const result = await runBulkFileOperation(
      files,
      async (file) => {
        // deleteFile reports failure by returning an error rather than throwing,
        // so it has to be promoted or the file counts as deleted when it is not.
        const error = await this.files.deleteFile(file)
        if (error) {
          throw error
        }
      },
      { onProgress: options.onProgress },
    )

    if (result.succeeded.length > 0) {
      void this.sync.sync()
    }

    return result
  }

  setProtectionForFiles = async (protect: boolean, files: FileItem[]) => {
    if (protect) {
      const protectedItems = await this.protections.protectItems(files)
      if (protectedItems) {
        this.setShowProtectedOverlay(true)
      }
    } else {
      const unprotectedItems = await this.protections.unprotectItems(files, ChallengeReason.UnprotectFile)
      if (unprotectedItems) {
        this.setShowProtectedOverlay(false)
      }
    }
    void this.sync.sync()
  }

  getDirectoryHandleForDownloads = async () => {
    if (!this.shouldUseStreamingAPI) {
      return
    }

    const directoryHandle = await window.showDirectoryPicker!({
      startIn: 'downloads',
    })

    return directoryHandle
  }

  /**
   * Resolves with a per-file verdict, or `undefined` when the user cancels the
   * download-directory picker. Files that fail are attributed individually rather
   * than collapsing the whole batch into one rejected promise.
   */
  downloadFiles = async (
    files: FileItem[],
    options: { onProgress?: (progress: BulkFileProgress) => void } = {},
  ): Promise<BulkFileResult | undefined> => {
    // macOS doesn't allow multiple calls to the filepicker at the
    // same time, so we need to iterate one by one
    const isMac = this.platform === Platform.MacDesktop || this.platform === Platform.MacWeb

    let directoryHandle: FileSystemDirectoryHandle | undefined

    if (isMac && files.length > 1) {
      try {
        directoryHandle = await this.getDirectoryHandleForDownloads()
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return undefined
        }
        console.error(error)
      }
    }

    return runBulkFileOperation(
      files,
      async (file) => {
        const { didHandleAction } = await this.handleFileAction({
          type: FileItemActionType.DownloadFile,
          payload: { file, directoryHandle },
        })
        // A refused authorization challenge or a file that vanished mid-batch
        // returns false instead of throwing; counting it as downloaded would be a
        // lie, so it is attributed as a failure like any other.
        if (!didHandleAction) {
          throw new Error('Not downloaded — the file is unavailable or access was not authorized')
        }
      },
      { onProgress: options.onProgress, concurrency: isMac ? 1 : undefined },
    )
  }

  downloadFilesAsZip = async (files: FileItem[]) => {
    if (!this.shouldUseStreamingAPI) {
      throw new FileArchiveDownloadError('unsupported')
    }

    const protectedFiles = files.filter((file) => file.protected)

    if (protectedFiles.length > 0) {
      const authorized = await this.protections.authorizeProtectedActionForItems(
        protectedFiles,
        ChallengeReason.AccessProtectedFile,
      )
      if (authorized.length === 0) {
        throw new FileArchiveDownloadError('protected')
      }
    }

    const zipFileHandle = await window.showSaveFilePicker!({
      types: [
        {
          description: i18n.t('files:archiveZipFile'),
          accept: { 'application/zip': ['.zip'] },
        },
      ],
    })

    const total = files.length
    let activeFileName: string | undefined
    const progressCopy = () => ({
      title: i18n.t('files:archiveDownloadTitle', { total }),
      message: activeFileName
        ? i18n.t('files:attachmentListDownloading', { name: activeFileName })
        : i18n.t('files:archiveDownloadPreparing'),
    })
    const toast = addLocalizedToast({ type: ToastType.Progress }, progressCopy)

    try {
      const zip = await import('@zip.js/zip.js')

      const zipStream = await zipFileHandle.createWritable()

      const zipWriter = new zip.ZipWriter(zipStream, {
        level: 0,
      })

      const addedFilenames: string[] = []

      for (const file of files) {
        const fileStream = new TransformStream()

        let name = parseAndCreateZippableFileName(file.name)

        if (addedFilenames.includes(name)) {
          name = `${Date.now()} ${name}`
        }

        zipWriter.add(name, fileStream.readable).catch(console.error)

        addedFilenames.push(name)

        const writer = fileStream.writable.getWriter()

        await this.files
          .downloadFile(file, async (bytesChunk, progress) => {
            await writer.write(bytesChunk)
            activeFileName = truncateString(file.name, 25)
            updateToast(toast, {
              ...progressCopy(),
              progress: Math.floor(progress.percentComplete),
            })
          })
          .catch(console.error)

        await writer.close()
      }

      await zipWriter.close()
    } finally {
      dismissToast(toast)
    }

    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('files:archiveDownloadComplete', { total }),
    }))
  }
}

function isUsingStreamingSaver(saver: StreamingFileSaver | ClassicFileSaver): saver is StreamingFileSaver {
  return saver instanceof StreamingFileSaver
}
