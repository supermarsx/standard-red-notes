import { FunctionComponent, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { FileItem, SNNote } from '@standardrednotes/snjs'
import { formatBytes } from '@/Utils/StorageQuota'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import Icon from '@/Components/Icon/Icon'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import ClearInputButton from '@/Components/ClearInputButton/ClearInputButton'
import { FilesController } from '@/Controllers/FilesController'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import { ACCEPTED_HERO_IMAGE_TYPES, filterImageFilesByQuery, isAcceptedHeroImageType } from './heroHeader'
import { coverImageErrorMessage, coverImageSizeLimit, processCoverImageFile } from './heroHeaderService'

/**
 * Standard Red Notes: "multimedia selector" for choosing a note's COVER image.
 *
 * Offers three input routes, ALL of which funnel into the same bounded-data-URL
 * pipeline (`processCoverImageFile` -> `notesController.setNoteHeroImage`):
 *  1. Drag-and-drop an image onto the drop zone.
 *  2. "Choose from your device" -> the OS `<input type=file>` (existing route).
 *  3. Click one of the user's EXISTING image files -> download its blob.
 *
 * Existing files are listed from `filesController.allFiles` (kept up to date by
 * the controller's `streamItems`) and filtered to accepted image types. Each
 * row lazily downloads its blob only when hovered/visible to render a thumbnail,
 * so opening the selector never blocks on decrypting every file.
 */

type Props = {
  note: SNNote
  filesController: FilesController
  notesController: NotesController
  isOpen: boolean
  close: () => void
  /** Surface a user-facing error message (same prop the banner uses). */
  onError?: (message: () => string) => void
}

const acceptAttribute = ACCEPTED_HERO_IMAGE_TYPES.join(',')

/**
 * A single existing-image row. Lazily downloads the file's blob the first time
 * the row scrolls into view to render a thumbnail (revoking the object URL on
 * unmount), then on click runs the shared cover pipeline.
 */
const ExistingImageRow: FunctionComponent<{
  file: FileItem
  filesController: FilesController
  busy: boolean
  onChoose: (file: FileItem) => void
}> = ({ file, filesController, busy, onChoose }) => {
  const { t, i18n } = useTranslation('editor')
  const useCoverLabel = t('coverUseImage', { name: file.name })
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  const ref = useRef<HTMLButtonElement | null>(null)

  // Only fetch the (decrypted) thumbnail once the row is on-screen.
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '100px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) {
      return
    }
    let cancelled = false
    let createdUrl: string | null = null
    void filesController.getFileBlob(file).then((blob) => {
      if (cancelled || !blob) {
        return
      }
      createdUrl = URL.createObjectURL(blob)
      setThumbUrl(createdUrl)
    })
    return () => {
      cancelled = true
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl)
      }
    }
  }, [visible, file, filesController])

  return (
    <button
      ref={ref}
      type="button"
      disabled={busy}
      onClick={() => onChoose(file)}
      title={useCoverLabel}
      aria-label={useCoverLabel}
      className="group border-border bg-default hover:border-info flex flex-col overflow-hidden rounded border text-start transition-colors disabled:opacity-50"
    >
      <div className="bg-passive-4 flex h-24 w-full items-center justify-center overflow-hidden">
        {thumbUrl ? (
          <img src={thumbUrl} alt={file.name} className="h-full w-full object-cover" draggable={false} />
        ) : (
          <Icon type="file-image" size="large" className="text-passive-1" />
        )}
      </div>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <span className="text-text min-w-0 flex-grow truncate text-xs">{file.name}</span>
        <span className="text-passive-1 flex-shrink-0 text-xs">
          {formatBytes(file.decryptedSize, i18n.resolvedLanguage ?? i18n.language)}
        </span>
      </div>
    </button>
  )
}

const CoverImageSelectorContent = observer(
  ({ note, filesController, notesController, close, onError }: Omit<Props, 'isOpen'>) => {
    const { t, i18n } = useTranslation(['editor', 'common'])
    const searchId = useId()
    const fileInputRef = useRef<HTMLInputElement | null>(null)
    const searchInputRef = useRef<HTMLInputElement | null>(null)
    const [busy, setBusy] = useState(false)
    const [dragActive, setDragActive] = useState(false)
    const [query, setQuery] = useState('')

    const imageFiles = useMemo(
      () => filesController.allFiles.filter((file) => isAcceptedHeroImageType(file.mimeType)),
      [filesController.allFiles],
    )

    // Client-side view filter over the already-computed image list. `useDeferredValue`
    // is a light debounce so typing stays responsive on large notebooks.
    const deferredQuery = useDeferredValue(query)
    const visibleImageFiles = useMemo(
      () => filterImageFilesByQuery(imageFiles, deferredQuery),
      [imageFiles, deferredQuery],
    )

    const clearQuery = useCallback(() => {
      setQuery('')
      searchInputRef.current?.focus()
    }, [])

    // Shared pipeline: any input route resolves to a Blob, which is validated,
    // downsized + compressed into a bounded data URL, then persisted on the note.
    const applyBlob = useCallback(
      async (blob: Blob) => {
        setBusy(true)
        try {
          const dataUrl = await processCoverImageFile(blob)
          await notesController.setNoteHeroImage(note, dataUrl)
          close()
        } catch (error) {
          onError?.(coverImageErrorMessage(error))
        } finally {
          setBusy(false)
        }
      },
      [note, notesController, onError, close],
    )

    const onFileChosen = useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) {
          void applyBlob(file)
        }
      },
      [applyBlob],
    )

    const onChooseExisting = useCallback(
      async (file: FileItem) => {
        setBusy(true)
        try {
          const blob = await filesController.getFileBlob(file)
          if (!blob) {
            onError?.(() => i18n.t('editor:coverDownloadFailed'))
            return
          }
          // Carry the file's mime type so validation/decoding work on the blob.
          await applyBlob(blob.type ? blob : new Blob([blob], { type: file.mimeType }))
        } catch (error) {
          console.error(error)
          onError?.(() => i18n.t('editor:coverDownloadFailed'))
        } finally {
          setBusy(false)
        }
      },
      [filesController, applyBlob, onError, i18n],
    )

    const onDrop = useCallback(
      (event: React.DragEvent) => {
        event.preventDefault()
        setDragActive(false)
        const file = event.dataTransfer.files?.[0]
        if (file) {
          void applyBlob(file)
        }
      },
      [applyBlob],
    )

    return (
      <Modal
        title={t('coverChoose')}
        className="p-4"
        close={close}
        actions={[{ label: t('common:cancel'), type: 'cancel', onClick: close, mobileSlot: 'left' }]}
      >
        <div className="flex flex-col gap-5">
          <input ref={fileInputRef} type="file" accept={acceptAttribute} className="hidden" onChange={onFileChosen} />

          {/* Route 1 + 2: drop zone / device picker. */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => !busy && fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                if (!busy) {
                  fileInputRef.current?.click()
                }
              }
            }}
            onDragOver={(event) => {
              event.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={
              'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-4 py-8 text-center transition-colors ' +
              (dragActive ? 'border-info bg-info-backdrop' : 'border-border hover:border-info')
            }
          >
            <Icon type="file-image" size="large" className="text-passive-1" />
            <div className="text-text text-sm font-semibold">{t(busy ? 'coverBusy' : 'coverDrop')}</div>
            <div className="text-passive-0 text-xs">
              {t('coverFormats', { limit: coverImageSizeLimit(i18n.resolvedLanguage ?? i18n.language) })}
            </div>
            <span className="border-border text-info mt-1 rounded border px-3 py-1.5 text-sm">
              {t('coverBrowseDevice')}
            </span>
          </div>

          {/* Route 3: existing image files. */}
          <div className="flex flex-col gap-2">
            <div className="text-text text-sm font-semibold">{t('coverYourImages')}</div>
            {imageFiles.length === 0 ? (
              <p className="border-border text-passive-0 rounded border px-3 py-6 text-center text-xs">
                {t('coverNoImages')}
              </p>
            ) : (
              <>
                <label htmlFor={searchId} className="sr-only">
                  {t('coverSearchImages')}
                </label>
                <DecoratedInput
                  ref={searchInputRef}
                  id={searchId}
                  autocomplete={false}
                  value={query}
                  onChange={setQuery}
                  placeholder={t('coverSearchImages')}
                  title={t('coverSearchImages')}
                  left={[<Icon type="search" className="text-passive-1 me-1 h-4.5 w-4.5 flex-shrink-0" />]}
                  right={[
                    query && (
                      <ClearInputButton onClick={clearQuery} aria-label={t('clearSearch')} title={t('clearSearch')} />
                    ),
                  ]}
                />
                {visibleImageFiles.length === 0 ? (
                  <p className="border-border text-passive-0 rounded border px-3 py-6 text-center text-xs">
                    {t('coverNoMatch')}
                  </p>
                ) : (
                  <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                    {visibleImageFiles.map((file) => (
                      <ExistingImageRow
                        key={file.uuid}
                        file={file}
                        filesController={filesController}
                        busy={busy}
                        onChoose={(f) => void onChooseExisting(f)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </Modal>
    )
  },
)

const CoverImageSelectorModal = ({ isOpen, close, ...rest }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[40rem]">
      <CoverImageSelectorContent close={close} {...rest} />
    </ModalOverlay>
  )
}

export default observer(CoverImageSelectorModal)
