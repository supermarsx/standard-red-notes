import { BlockWithAlignableContents } from '@lexical/react/LexicalBlockWithAlignableContents'
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import {
  $getNodeByKey,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  ElementFormatType,
  NodeKey,
  SKIP_DOM_SELECTION_TAG,
} from 'lexical'
import { useApplication } from '@/Components/ApplicationProvider'
import FilePreview from '@/Components/FilePreview/FilePreview'
import { ContentType, FileItem } from '@standardrednotes/snjs'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection'
import { observer } from 'mobx-react-lite'
import Spinner from '@/Components/Spinner/Spinner'
import { ImageFloat } from '../../ImageTools/ImageToolsTypes'
import Icon from '@/Components/Icon/Icon'
import { getIconForFileType } from '@/Utils/Items/Icons/getIconForFileType'
import { formatBytes } from '@/Utils/StorageQuota'
import { useNearViewport } from '@/Components/FilePreview/useNearViewport'
import { resolvePreviewKind } from '@/Components/FilePreview/isFilePreviewable'

export type FileComponentProps = Readonly<{
  className: Readonly<{
    base: string
    focus: string
  }>
  format: ElementFormatType | null
  setFormat: (format: ElementFormatType) => void
  nodeKey: NodeKey
  fileUuid: string
  zoomLevel: number
  setZoomLevel: (zoomLevel: number) => void
  width: number | undefined
  setWidth: (width: number | undefined) => void
  caption: string | undefined
  setCaption: (caption: string | undefined) => void
  float: ImageFloat
  setFloat: (float: ImageFloat) => void
  collapsed: boolean | undefined
  setCollapsed: (collapsed: boolean | undefined) => void
}>

/**
 * Files only get image-body treatment when the safe preview classifier confirms
 * an inert image MIME. Every other attachment starts as a compact row and must
 * be explicitly expanded before any bytes are downloaded/decrypted.
 */
function defaultCollapsedForFile(file: FileItem): boolean {
  return resolvePreviewKind(file) !== 'image'
}

function FileComponent({
  className,
  format,
  setFormat,
  nodeKey,
  fileUuid,
  zoomLevel,
  setZoomLevel,
  width,
  setWidth,
  caption,
  setCaption,
  float,
  setFloat,
  collapsed,
  setCollapsed,
}: FileComponentProps) {
  const application = useApplication()
  const { t, i18n } = useTranslation('files')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [editor] = useLexicalComposerContext()
  const getFileSnapshot = useCallback(
    () => application.items.findItem<FileItem>(fileUuid),
    [application.items, fileUuid],
  )
  const subscribeToFile = useCallback(
    (onStoreChange: () => void) =>
      application.items.streamItems<FileItem>(ContentType.TYPES.File, ({ changed, inserted, removed }) => {
        if ([...changed, ...inserted, ...removed].some((candidate) => candidate.uuid === fileUuid)) {
          onStoreChange()
        }
      }),
    [application.items, fileUuid],
  )
  const file = useSyncExternalStore(subscribeToFile, getFileSnapshot, getFileSnapshot)
  const uploadProgress = application.filesController.uploadProgressMap.get(fileUuid)

  const blockWrapperRef = useRef<HTMLDivElement>(null)
  const { isNearViewport: canLoad, loadNow, setViewportTarget } = useNearViewport()
  const setBlockWrapper = useCallback(
    (element: HTMLDivElement | null) => {
      blockWrapperRef.current = element
      setViewportTarget(element)
    },
    [setViewportTarget],
  )

  const setImageZoomLevel = useCallback(
    (zoomLevel: number) => {
      editor.update(() => {
        setZoomLevel(zoomLevel)
      })
    },
    [editor, setZoomLevel],
  )

  const changeAlignment = useCallback(
    (alignment: ElementFormatType) =>
      editor.update(
        () => {
          setFormat(alignment)
        },
        {
          tag: SKIP_DOM_SELECTION_TAG,
        },
      ),
    [editor, setFormat],
  )

  const [isSelected, setSelected] = useLexicalNodeSelection(nodeKey)

  const changeWidth = useCallback(
    (newWidth: number | undefined) =>
      editor.update(
        () => {
          setWidth(newWidth)
        },
        { tag: SKIP_DOM_SELECTION_TAG },
      ),
    [editor, setWidth],
  )

  const changeCaption = useCallback(
    (newCaption: string | undefined) =>
      editor.update(
        () => {
          setCaption(newCaption)
        },
        { tag: SKIP_DOM_SELECTION_TAG },
      ),
    [editor, setCaption],
  )

  const changeFloat = useCallback(
    (newFloat: ImageFloat) =>
      editor.update(
        () => {
          setFloat(newFloat)
        },
        { tag: SKIP_DOM_SELECTION_TAG },
      ),
    [editor, setFloat],
  )

  const changeCollapsed = useCallback(
    (newCollapsed: boolean) =>
      editor.update(
        () => {
          setCollapsed(newCollapsed)
        },
        { tag: SKIP_DOM_SELECTION_TAG },
      ),
    [editor, setCollapsed],
  )

  const openInLightbox = useCallback(() => {
    if (file && file.mimeType.startsWith('image/')) {
      application.filePreviewModalController.activate(file)
    }
  }, [application, file])

  useEffect(() => {
    return editor.registerCommand<MouseEvent>(
      CLICK_COMMAND,
      (event) => {
        if (blockWrapperRef.current?.contains(event.target as Node)) {
          event.preventDefault()

          $getNodeByKey(nodeKey)?.selectEnd()

          setTimeout(() => {
            setSelected(!isSelected)
          })
          return true
        }

        return false
      },
      COMMAND_PRIORITY_LOW,
    )
  }, [editor, isSelected, nodeKey, setSelected])

  if (uploadProgress && (uploadProgress.progress < 100 || !file)) {
    const progress = uploadProgress.progress
    return (
      <BlockWithAlignableContents className={className} format={format} nodeKey={nodeKey}>
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center" ref={setBlockWrapper}>
          <div className="flex items-center gap-2">
            <Spinner className="h-4 w-4" />
            {t(uploadProgress.localOnly ? 'attachmentUploadSavingLocal' : 'inlineAttachmentUploading', {
              name: uploadProgress.file.name,
              percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
                progress / 100,
              ),
            })}
          </div>
          <div className="bg-contrast w-full max-w-[50%] overflow-hidden rounded">
            <div
              className="bg-info h-2 rounded rounded-tl-none transition-[width] duration-100"
              role="progressbar"
              aria-label={t(
                uploadProgress.localOnly ? 'attachmentUploadLocalProgress' : 'inlineAttachmentUploadProgress',
              )}
              style={{
                width: `${progress}%`,
              }}
              aria-valuenow={progress}
            />
          </div>
        </div>
      </BlockWithAlignableContents>
    )
  }

  if (!file) {
    return (
      <BlockWithAlignableContents className={className} format={format} nodeKey={nodeKey}>
        <div>{t('inlineAttachmentMissingFile', { id: fileUuid })}</div>
      </BlockWithAlignableContents>
    )
  }

  const isImage = resolvePreviewKind(file) === 'image'
  // Explicit stored value wins; otherwise fall back to the per-type default.
  const isCollapsed = collapsed ?? defaultCollapsedForFile(file)
  const fileIcon = getIconForFileType(file.mimeType)
  const readableSize = file.decryptedSize ? formatBytes(file.decryptedSize, locale) : undefined

  if (isCollapsed) {
    return (
      <BlockWithAlignableContents className={className} format={format} nodeKey={nodeKey}>
        <div ref={setBlockWrapper} data-super-widget-layout="compact">
          <div className="border-border bg-default flex items-center gap-2 rounded border px-3 py-2">
            <button
              className="text-neutral hover:bg-contrast flex flex-shrink-0 items-center justify-center rounded p-1"
              aria-label={t('inlineAttachmentExpand')}
              aria-expanded={false}
              title={t('inlineAttachmentExpand')}
              onClick={() => changeCollapsed(false)}
            >
              <Icon type="chevron-right" size="medium" className="rtl:-scale-x-100" />
            </button>
            <button
              className="flex min-w-0 flex-grow items-center gap-2 text-start"
              title={t('inlineAttachmentExpandName', { name: file.name })}
              onClick={() => changeCollapsed(false)}
            >
              <Icon type={fileIcon} className="text-neutral flex-shrink-0" size="medium" />
              <bdi className="min-w-0 truncate font-medium">{file.name}</bdi>
              {readableSize && <span className="text-passive-1 flex-shrink-0 text-sm">{readableSize}</span>}
            </button>
          </div>
        </div>
      </BlockWithAlignableContents>
    )
  }

  return (
    <BlockWithAlignableContents className={className} format={format} nodeKey={nodeKey}>
      <div
        ref={setBlockWrapper}
        onDoubleClick={isImage ? openInLightbox : undefined}
        title={isImage ? t('inlineAttachmentZoomablePreview') : undefined}
      >
        <div className="mb-1 flex items-center gap-2">
          <button
            className="text-neutral hover:bg-contrast flex items-center justify-center rounded p-1"
            aria-label={t('inlineAttachmentCollapse')}
            aria-expanded={true}
            title={t('inlineAttachmentCollapse')}
            onClick={() => changeCollapsed(true)}
          >
            <Icon type="chevron-down" size="medium" />
          </button>
          <Icon type={fileIcon} className="text-neutral flex-shrink-0" size="medium" />
          <bdi className="text-passive-0 min-w-0 truncate text-sm">{file.name}</bdi>
        </div>
        {canLoad ? (
          <FilePreview
            isEmbeddedInSuper={true}
            file={file}
            application={application}
            imageZoomLevel={zoomLevel}
            setImageZoomLevel={setImageZoomLevel}
            alignment={format}
            changeAlignment={changeAlignment}
            imageWidth={width}
            setImageWidth={changeWidth}
            caption={caption}
            setCaption={changeCaption}
            float={float}
            setFloat={changeFloat}
            isImageSelected={isSelected}
          />
        ) : (
          <div
            className="border-border text-passive-1 flex min-h-24 flex-col items-center justify-center gap-2 rounded border p-4 text-sm"
            data-file-preview-deferred="true"
            role="status"
          >
            <span>{t('inlineAttachmentPreviewDeferred')}</span>
            <button
              className="border-border bg-default text-text hover:bg-contrast rounded border px-2.5 py-1.5 text-sm"
              onClick={loadNow}
              type="button"
            >
              {t('inlineAttachmentLoadPreview')}
            </button>
          </div>
        )}
      </div>
    </BlockWithAlignableContents>
  )
}

export default observer(FileComponent)
