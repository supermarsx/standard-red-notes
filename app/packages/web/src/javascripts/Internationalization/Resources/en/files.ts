/**
 * English strings for the files surface (files view, attachments, upload/
 * download, file context menus). Source of truth: other locales fall back to
 * these until translated.
 */
import { filesLabels } from './fileAndPolicyLabels'
import cameraCapture from './cameraCapture'
import fileTopics from './fileTopics'
import inlineAttachmentPreview from './inlineAttachmentPreview'
import attachmentList from './attachmentList'
import attachmentUpload from './attachmentUpload'
import contentTable from './contentTable'

const files = {
  ...filesLabels,
  ...fileTopics,
  ...inlineAttachmentPreview,
  ...attachmentList,
  ...attachmentUpload,
  ...contentTable,
  ...cameraCapture,
  searchAttachmentContents: 'Search file contents',
  attachmentSearchQuery: 'Text to find',
  attachmentSearchScope: 'Search text files and PDFs in this folder, including available PDF OCR text.',
  attachmentSearchSubmit: 'Search contents',
  attachmentSearchStop: 'Stop search',
  attachmentSearchStarting: 'Preparing the search…',
  attachmentSearchProgress: 'Checked {{completed, number}} of {{total, number}} files…',
  attachmentSearchSummary_one: '{{count, number}} match across {{searched, number}} searched files',
  attachmentSearchSummary_other: '{{count, number}} matches across {{searched, number}} searched files',
  attachmentSearchNoMatches: 'No matches in {{searched, number}} searched files.',
  attachmentSearchLimits:
    'Some files or pages were skipped because they could not be read or the search reached its limits.',
  attachmentSearchResults: 'File content matches',
  attachmentSearchPage: 'Page {{page, number}}',
  attachmentSearchUnavailable: 'This file is no longer available to preview.',

  // FileViewWithoutProtection
  dropToUploadTooltip: 'Drop your files to upload and link them to the current file',
  dropFilesUpload: 'Drop files to upload them',
  dropFilesLinkNote: 'Drop files to upload and link them to the current note',
  fileAriaLabel: 'File',
  fileReadonly: 'This file is readonly',
  fileInformationPanel: 'File information panel',
  details: 'Details',
  fileDescription: 'Description',
  fileDescriptionPlaceholder: 'Add context, a summary, or notes about this file',
  fileDescriptionEmpty: 'No description',
  fileDescriptionHint: 'Saved with the encrypted file metadata. Press Ctrl/Command+Enter or leave the field to save.',
  fileDescriptionSaving: 'Saving…',
  fileDescriptionSaved: 'Saved',
  fileDescriptionSaveFailed: 'Could not save',
  fileDescriptionCharacterCount: '{{count, number}} / {{max, number}}',

  // MultipleSelectedFiles
  selectedFilesCount: '{{count, number}} selected files',
  actionsPerformedOnSelected: 'Actions will be performed on all selected files.',
  cancelMultipleSelection: 'Cancel multiple selection',

  // FileContextMenu / FileOptionsPanel
  fileOptions: 'File options',
  fileContextMenu: 'File context menu',
  fileOptionsMenu: 'File options menu',
  fileOptionsPanel: 'File options panel',

  // FileMenuOptions
  noFilesSelected: 'No files selected',
  detachFromNote: 'Detach from note',
  attachToNote: 'Attach to note',
  passwordProtect: 'Password protect',
  downloadSeparately: 'Download separately',
  downloadAsArchive: 'Download as archive',
  archiveZipFile: 'ZIP file',
  archiveDownloadTitle: 'Downloading ZIP archive · Files: {{total, number}}',
  archiveDownloadPreparing: 'Preparing the archive…',
  archiveDownloadComplete: 'ZIP archive downloaded · Files: {{total, number}}',
  archiveDownloadUnsupported: 'This browser cannot save files as a ZIP archive.',
  archiveDownloadProtected: 'Authorize access to the protected files before downloading them as an archive.',
  failedToDownloadArchive: 'Failed to download files as archive',
  fileId: 'File ID:',
  size: 'Size:',
  totalSize: 'Total Size:',

  // FileContextMenuBackupOption
  backedUpOn: 'Backed up on {{date}}',
  configureFileBackups: 'Configure file backups',
  fileNotBackedUpLocally: 'File not backed up locally',

  // MoveFileToFolderOption
  noFoldersYet: 'No folders yet',
  moveToFolder: 'Move to folder',
  folderSelectionMenu: 'Folder selection menu',
  noFolder: 'No folder',

  // FilePreview
  fileProtected: 'This file is protected.',
  authenticateToView: 'Authenticate to view this file.',
  addPasscodeToView: 'Add a passcode or create an account to require authentication to view this file.',
  openAccountMenu: 'Open account menu',
  authenticate: 'Authenticate',
  viewFile: 'View file',
  loading: 'Loading...',

  // FilePreviewError
  fileCannotBePreviewed: "This file can't be previewed.",
  errorLoadingFile:
    'There was an error loading the file. Try again, or download the file and open it using another application.',
  tryAgain: 'Try again',
  filePreviewKeptRestarting:
    'The file record kept changing while the preview was loading, so the download never finished. This usually means sync is not applying changes locally. Try again, or download the file and open it using another application.',
  downloadToView: 'To view this file, download it and open it using another application.',

  // FilePreviewInfoPanel
  fileInformation: 'File information',
  type: 'Type:',
  decryptedSize: 'Decrypted Size:',
  encryptedSize: 'Encrypted Size:',
  created: 'Created:',
  lastModified: 'Last Modified:',

  // FilePreviewModal
  done: 'Done',
  showFileOptions: 'Show file options',
  showFileInfo: 'Show file info',
  hideFileInfo: 'Hide file info',
  showLinksSection: 'Show links section',
  hideLinksSection: 'Hide links section',
  submit: 'Submit',
  renameFile: 'Rename file',
  showLinkedItems: 'Show linked items',
  closeModal: 'Close modal',
  filePreviewModal: 'File preview modal',

  // ImageAlignmentOptions
  leftAlign: 'Left align',
  centerAlign: 'Center align',
  rightAlign: 'Right align',

  // VideoPreview
  videoCannotBePreviewed: "This video can't be previewed.",

  // AudioPreview
  audioCannotBePlayed: "This audio can't be played.",
  downloadToListen: 'To listen to this file, download it and open it using another application.',

  // PreviewComponent
  externalAppOnly: 'This file can only be previewed in an external app',
  openFilePreview: 'Open file preview',
  loadingPdfViewer: 'Loading PDF viewer...',
  filePreviewTooLarge: 'This file is too large to preview safely. Download it to open it locally.',

  // TextPreview
  textPreviewUnavailable: 'Text preview unavailable',
  textPreviewTooLarge: 'This text file is too large to preview safely. Download it to open it in a local editor.',
  textPreviewInvalidText: 'This file is binary or is not valid UTF-8 text. Download it to open it safely.',
  textPreviewUntitled: 'Untitled file',
  textPreviewControls: 'Text preview controls',
  textPreviewSyntax: 'Syntax',
  textPreviewWrap: 'Wrap lines',
  textPreviewHighlightingLimited: 'Syntax highlighting is disabled for large or line-heavy files.',
  textPreviewBidiControlsNeutralized:
    'Bidirectional control characters are shown as visible markers to prevent misleading text display.',
  textPreviewReadOnly: 'Read-only preview of {{fileName}}',
  textPreviewLanguagePlain: 'Plain text',
  textPreviewLanguageMarkup: 'Markup',
  textPreviewLanguageConfiguration: 'Configuration',
  textPreviewLanguageShell: 'Shell',
  textPreviewLanguageDiff: 'Diff',
  textPreviewLanguageCode: 'Source code',

  // ZoomableImage
  diagramWheelZoom: 'Zoom diagram with the scroll wheel',
  diagramScrollMode: 'Scroll',
  diagramZoomMode: 'Zoom',
  diagramZoomHint: 'Scrolling moves the note. Click to zoom the diagram with the wheel or pan with one finger.',
  diagramScrollHint: 'Wheel zoom is on. Click to scroll the note over the diagram.',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  resetToActualSize: 'Reset to actual size',
  resetTo100: 'Reset to {{scale}}',
  fitToScreen: 'Fit to screen',

  // PdfPreview
  unableToRenderPdf: 'Unable to render this PDF.',
  pdfCorruptedOrProtected: 'The file may be corrupted or password-protected.',
  pdfPasswordProtected: 'This PDF requires a password. Download it and open it in a PDF reader to enter the password.',
  pdfInvalidDocument: 'This file could not be read as a PDF. Try downloading it and opening it in a PDF reader.',
  filePreviewDownloadStalled: 'The preview received no data for {{seconds, number}} seconds and was stopped.',
  sharedLinkImageFetching: 'Fetching the image from the shared link…',
  sharedIncomingFileName: 'Shared file',
  downloadFileFailedNamed: 'Could not download “{{name}}”.',
  noteImageArchiveEmpty: 'This note has no images.',
  noteImageFilename: 'image',
  noteRemoteImageFilename: 'remote-image-{{number, number}}',
  noteImageArchivePreparing: 'Preparing image archive ({{total, number}} images)…',
  noteImageArchiveProgress: 'Checked {{processed, number}} of {{total, number}} images…',
  noteImageArchiveAllFailed: 'Could not download any images. Images skipped: {{skipped, number}}.',
  noteImageArchiveComplete: 'Image archive downloaded. Images included: {{added, number}}.',
  noteImageArchivePartial: 'Image archive downloaded. Included: {{added, number}}. Skipped: {{skipped, number}}.',
  bulkFilesRegion: 'Bulk file actions ({{count, number}} selected)',
  bulkFilesSelected: 'Files selected: {{count, number}}',
  bulkFilesSelectAll: 'Select all {{count, number}}',
  bulkFilesDownloading: 'Downloading {{completed, number}} of {{total, number}}…',
  bulkFilesDeleting: 'Deleting {{completed, number}} of {{total, number}}…',
  bulkFilesUpdatingProtection: 'Updating protection for {{completed, number}} of {{total, number}}…',
  bulkFilesDownloaded: 'Files downloaded: {{completed, number}} of {{total, number}}.',
  bulkFilesDeleted: 'Files deleted: {{completed, number}} of {{total, number}}.',
  bulkFilesProtected: 'Files protected: {{completed, number}} of {{total, number}}.',
  bulkFilesUnprotected: 'Files unprotected: {{completed, number}} of {{total, number}}.',
  bulkFilesFailedSelection: 'Failed files still selected: {{count, number}}.',
  bulkFilesFailedList: 'Files that failed: {{names}}.',
  bulkFilesUnavailable: 'The file is unavailable or access was declined.',
  bulkFilesUnknownError: 'Unknown error',
  fileTechnicalDetails: 'Technical details',
  pdfLoadPage: 'Load PDF page {{page, number}}',
  loadingPdf: 'Loading PDF...',
  previousPage: 'Previous page',
  pageNumber: 'Page number',
  nextPage: 'Next page',
  fitWidth: 'Fit width',
  searchInDocumentShortcut: 'Search in document (Ctrl/Cmd+F)',
  searchInDocument: 'Search in document',
  copyLinkToPage: 'Copy link to page {{page, number}}',
  copyLinkToThisPage: 'Copy link to this page',
  copyLinkToSelectedText: 'Copy link to selected text',
  cancelOcr: 'Cancel OCR',
  preparingOcr: 'Preparing OCR...',
  ocrProgress: 'OCR page {{current, number}} / {{total, number}} ({{percent, number(style: percent)}})',
  ocrCachedReRunTooltip: 'Text already extracted (cached). Re-run OCR in your browser (stays on your device).',
  ocrExtractedReRunTooltip: 'Text extracted. Re-run OCR in your browser (stays on your device).',
  ocrExtractTooltip:
    'Extract text from scanned pages with OCR. Runs in your browser; nothing leaves your device (slow; downloads language data).',
  extractTextWithOcrBrowser: 'Extract text with OCR in your browser',
  reRunOcrBrowser: 'Re-run OCR (browser)',
  extractTextOcr: 'Extract text (OCR)',
  serverOcrTooltip:
    "Run OCR on the SERVER. This sends this PDF's page images to the server and LEAVES end-to-end encryption — the server can read that content. Browser OCR keeps everything on your device.",
  runOcrOnServerAria: 'Run OCR on the server (sends page images to the server; leaves end-to-end encryption)',
  runOcrOnServer: 'Run OCR on server',
  copyAllExtractedText: 'Copy all extracted text',
  copyExtractedTextAria: 'Copy extracted text',
  findInDocument: 'Find in document',
  matchCase: 'Match case',
  noResults: 'No results',
  matchOfTotal: '{{current, number}} of {{total, number}}',
  previousMatch: 'Previous match',
  nextMatch: 'Next match',
  closeSearch: 'Close search',
  serverOcrDisclosurePrefix:
    'Server OCR is available for your account. It sends this PDF’s page images to the server and',
  serverOcrDisclosureBold: 'leaves end-to-end encryption',
  serverOcrDisclosureSuffix:
    ' — the server (and anyone who controls it) can read that content. Browser OCR keeps everything on your device. Default is browser OCR.',
  ocrRunningServer:
    'Server OCR: this PDF’s page images are being uploaded to the server, which LEAVES end-to-end encryption — the server can read that content. (Browser OCR keeps everything on your device.)',
  ocrRunningBrowser:
    'OCR runs in your browser on this device (your files stay end-to-end encrypted). It is slow and downloads language data on first use.',
  ocrDoneServer:
    'Server OCR finished. The page images were sent to the server (this left end-to-end encryption). Accuracy varies with scan quality; extracted text is now searchable and copyable, and is cached on this device.',
  ocrDoneBrowser:
    'OCR finished. Accuracy varies with scan quality; extracted text is now searchable and copyable, and is cached on this device.',

  // PdfPreview toasts (call-time)
  copiedExtractedText: 'Copied extracted text',
  copiedLinkToPage: 'Copied link to page {{page, number}}',
  copiedLinkToSelectedText: 'Copied link to selected text',

  // PdfPreview OCR errors (call-time)
  serverOcrFailed: 'Server OCR failed.',
  serverOcrDisabled: 'OCR is disabled on this server.',
  serverOcrNotAllowed: 'Server OCR is unavailable for your account.',
  serverOcrTooLarge: 'The pages exceeded the server’s OCR limits or contained an empty image.',
  serverOcrNoPages: 'No pages were sent for OCR.',
  serverOcrEmptyImage: 'Page {{page, number}} has no image for OCR.',
  serverOcrTooManyPages:
    'The request included {{pages, number}} pages. The server allows up to {{limit, number}} per request.',
  serverOcrImageTooLarge:
    'The image for page {{page, number}} is {{bytes, number}} bytes. The server limit is {{limit, number}} bytes per image.',
  serverOcrHttpError: 'The OCR request failed (HTTP {{status}}).',
  ocrFailed: 'OCR failed. The language data may have failed to download.',
  ocrPageRenderFailed: 'Could not prepare PDF page {{page, number}} for text recognition.',
}

export default files
