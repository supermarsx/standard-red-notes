const attachmentUpload = {
  attachmentUploadChooseFile: 'Choose file',
  attachmentUploadNoSelection: 'No file selected',
  attachmentUploadBrowserLimit:
    'This browser supports files smaller than {{limit}}. Use the desktop app or a browser with streaming file support for larger files.',
  attachmentUploadCannotUpload: 'Cannot upload “{{name}}”',
  attachmentUploadLocalLimit: '“{{name}}” is {{size}}. The maximum file size is {{limit}}.',
  attachmentUploadLocalConfirmTitle: 'Keep this large file on this device?',
  attachmentUploadLocalConfirmBody:
    '“{{name}}” is {{size}}, above the {{limit}} limit for synced files. It will stay on this device and will be excluded from sync and backups. Clearing this app’s data deletes this copy.',
  attachmentUploadKeepOnDevice: 'Keep on this device',
  attachmentUploadSavingLocal: 'Saving “{{name}}” on this device… ({{percent}})',
  attachmentUploadLocalProgress: 'Progress saving file on this device',
  attachmentUploadSavedLocal: 'Saved “{{name}}” on this device only.',
  attachmentUploadNotification: 'Uploading “{{name}}”',
  attachmentUploadUploaded: 'Uploaded “{{name}}”',
  attachmentUploadLocalFailed: 'Could not save “{{name}}” on this device.',
  attachmentUploadFailed: 'Could not complete the upload for “{{name}}”.',
  attachmentUploadBatchProgress: 'Uploading files ({{done, number}} of {{total, number}})',
  attachmentUploadBatchSuccess: 'Files uploaded: {{completed, number}}',
  attachmentUploadBatchPartial:
    'Completed: {{completed, number}} of {{total, number}}. Skipped or failed: {{failed, number}}.',
  attachmentUploadFailureDetail: '{{message}} {{detail}}',
}

export default attachmentUpload
