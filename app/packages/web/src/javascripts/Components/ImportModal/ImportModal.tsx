import { observer } from 'mobx-react-lite'
import { useCallback, useMemo } from 'react'
import ImportModalFileItem from './ImportModalFileItem'
import ImportModalInitialPage from './InitialPage'
import Modal, { ModalAction } from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import { ImportModalController } from '@/Components/ImportModal/ImportModalController'
import { useApplication } from '../ApplicationProvider'
import Switch from '../Switch/Switch'
import LinkedItemBubble from '../LinkedItems/LinkedItemBubble'
import { createLinkFromItem } from '@/Utils/Items/Search/createLinkFromItem'
import ItemSelectionDropdown from '../ItemSelectionDropdown/ItemSelectionDropdown'
import { ContentType, SNTag } from '@standardrednotes/snjs'
import Button from '../Button/Button'
import { ClassicFileReader } from '@standardrednotes/filepicker'
import { useTranslation } from 'react-i18next'
import { confirmDialog } from '@standardrednotes/ui-services'
import { ImportPreview } from './ImportPreview'

const ImportModal = ({ importModalController }: { importModalController: ImportModalController }) => {
  const application = useApplication()
  const { t, i18n } = useTranslation('settings')

  const {
    files,
    setFiles,
    addFiles,
    addImportsToTag,
    setAddImportsToTag,
    shouldCreateTag,
    setShouldCreateTag,
    existingTagForImports,
    setExistingTagForImports,
    updateFile,
    removeFile,
    parseAndImport,
    preparePreview,
    resetPreview,
    preview,
    previewUnavailable,
    receipt,
    undoStatus,
    undoLastImport,
    operation,
    isVisible,
    close,
  } = importModalController

  const isReadyToImport = files.length > 0 && files.every((file) => file.status === 'pending' && file.service)
  const busy = operation !== 'idle'
  const hasImportableFiles = preview?.some((file) => file.backup || file.entries.length > 0)
  const destination = addImportsToTag
    ? shouldCreateTag
      ? t('importPlanNewTopic')
      : existingTagForImports?.title
    : undefined
  const importSuccessOrError =
    files.length > 0 && files.every((file) => file.status === 'finished' || file.status === 'error')

  const modalActions: ModalAction[] = useMemo(
    () => [
      {
        label: preview ? t('common:import') : t('importPlanPreviewButton'),
        type: 'primary',
        onClick: preview ? parseAndImport : preparePreview,
        hidden: !isReadyToImport,
        mobileSlot: 'right',
        disabled:
          busy ||
          !isReadyToImport ||
          (preview !== undefined && !hasImportableFiles) ||
          (addImportsToTag && !shouldCreateTag && !existingTagForImports),
      },
      {
        label: preview ? t('importPlanBackButton') : importSuccessOrError ? t('common:close') : t('common:cancel'),
        type: 'cancel',
        onClick: preview ? resetPreview : close,
        disabled: busy,
        mobileSlot: 'left',
      },
    ],
    [
      addImportsToTag,
      busy,
      close,
      existingTagForImports,
      hasImportableFiles,
      importSuccessOrError,
      isReadyToImport,
      parseAndImport,
      preparePreview,
      preview,
      resetPreview,
      shouldCreateTag,
      t,
    ],
  )

  const selectFiles = useCallback(
    async (service?: string) => {
      const files = await ClassicFileReader.selectFiles()

      addFiles(files, service)
    },
    [addFiles],
  )

  return (
    <ModalOverlay isOpen={isVisible} close={close} aria-label={t('common:import')}>
      <Modal title={t('common:import')} close={close} actions={modalActions} className="flex flex-col">
        <div className="min-h-0 flex-grow overflow-y-auto px-4 py-4">
          {busy && (
            <p className="mb-3 text-sm" role="status">
              {t(
                operation === 'preview'
                  ? 'importPlanReading'
                  : operation === 'undo'
                    ? 'importPlanUndoWorking'
                    : 'importPlanApplying',
              )}
            </p>
          )}
          {previewUnavailable && (
            <p className="text-danger mb-3 text-sm" role="alert">
              {t('importPlanUnavailable')}
            </p>
          )}
          {undoStatus && (
            <p className="mb-3 text-sm" role={undoStatus === 'undone' ? 'status' : 'alert'}>
              {t(
                undoStatus === 'undone'
                  ? 'importPlanUndoDone'
                  : undoStatus === 'failed'
                    ? 'importPlanUndoFailure'
                    : 'importPlanUndoBlocked',
              )}
            </p>
          )}
          {receipt && (!files.length || importSuccessOrError) && (
            <div className="border-border mb-4 flex flex-wrap items-center justify-between gap-2 rounded border p-3">
              <span className="text-sm">
                {t('importPlanReceipt', { id: receipt.id.slice(0, 8), count: receipt.items.length })}
              </span>
              <Button
                disabled={busy}
                small
                onClick={async () => {
                  const confirmed = await confirmDialog({
                    text: () => i18n.t('settings:importPlanUndoConfirm'),
                    title: () => i18n.t('settings:importPlanUndoButton'),
                  })
                  if (confirmed) {
                    await undoLastImport(receipt.id)
                  }
                }}
              >
                {t('importPlanUndoButton')}
              </Button>
            </div>
          )}
          {preview && <ImportPreview files={preview} topic={destination} />}
          {!preview && !files.length && <ImportModalInitialPage setFiles={setFiles} selectFiles={selectFiles} />}
          {!preview && files.length > 0 && (
            <>
              <fieldset disabled={busy} className="divide-border divide-y">
                {files.map((file) => (
                  <ImportModalFileItem
                    file={file}
                    key={file.id}
                    updateFile={updateFile}
                    removeFile={removeFile}
                    importer={application.importer}
                  />
                ))}
              </fieldset>
              {!busy && !importSuccessOrError && (
                <Button
                  className="mt-4"
                  onClick={() => {
                    selectFiles().catch(console.error)
                  }}
                  small
                >
                  {t('importUiAddFiles')}
                </Button>
              )}
            </>
          )}
        </div>
        {!busy && !preview && !importSuccessOrError && files.length > 0 && (
          <div className="border-border flex flex-col gap-3 border-t px-4 py-4 md:gap-2 md:py-3">
            <Switch className="flex items-center gap-2" checked={addImportsToTag} onChange={setAddImportsToTag}>
              <span className="text-sm">{t('importUiAddToTopic')}</span>
            </Switch>
            {addImportsToTag && (
              <>
                <label className="mt-1.5 flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="import-tag"
                    className="h-6 w-6 md:h-4 md:w-4"
                    checked={shouldCreateTag}
                    onChange={() => {
                      setShouldCreateTag(true)
                    }}
                  />
                  {t('importUiCreateTopic')}
                </label>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="import-tag"
                        className="h-6 w-6 md:h-4 md:w-4"
                        checked={!shouldCreateTag}
                        onChange={() => {
                          setShouldCreateTag(false)
                        }}
                      />
                      {t('importUiExistingTopic')}
                    </label>
                    {existingTagForImports && (
                      <LinkedItemBubble
                        className="m-1 mr-2"
                        link={createLinkFromItem(existingTagForImports, 'linked')}
                        unlinkItem={async () => {
                          setExistingTagForImports(undefined)
                        }}
                        isBidirectional={false}
                        inlineFlex={true}
                      />
                    )}
                  </div>
                  {!shouldCreateTag && (
                    <div className="ml-8 md:ml-6">
                      <ItemSelectionDropdown
                        onSelection={(tag) => setExistingTagForImports(tag as SNTag)}
                        placeholder={t('importUiPickTopic')}
                        contentTypes={[ContentType.TYPES.Tag]}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </ModalOverlay>
  )
}

export default observer(ImportModal)
