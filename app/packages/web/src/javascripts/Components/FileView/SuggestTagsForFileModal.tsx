import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { FileItem, SNTag } from '@standardrednotes/snjs'
import { formatSizeToReadableString } from '@standardrednotes/filepicker'
import { ToastType } from '@standardrednotes/toast'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { WebApplication } from '@/Application/WebApplication'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import Icon from '../Icon/Icon'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { suggestTagsForFile } from '@/Assistant/tagSuggestions'
import { extractFileTextForTags } from '@/Components/FilePreview/fileTextExtraction'
import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

type Props = {
  application: WebApplication
  file: FileItem
  isOpen: boolean
  close: () => void
}

/** A suggested (or user-typed) tag plus whether it already exists by name. */
type Suggestion = {
  /** Display name. For existing tags this is the existing tag's exact title. */
  name: string
  existing?: SNTag
  selected: boolean
}

const SuggestTagsForFileModalContent = observer(({ application, file, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation(['files', 'common', 'settings'])
  const aiAvailability = useMemo(
    () => getSelectionAIAvailability(application, (key) => t(`settings:${key}`)),
    [application, t],
  )

  // Snapshot of the user's existing displayable tags, used both to seed the prompt
  // (prefer reuse) and to mark suggestions that map to an existing tag.
  const existingTags = useMemo(() => application.items.getDisplayableTags(), [application, file])

  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [reading, setReading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<{ providerError?: AssistantCompletionError } | null>(null)
  const [ranOnce, setRanOnce] = useState(false)
  // null until a run has determined what was extractable for this file.
  const [onlyMetadata, setOnlyMetadata] = useState<boolean | null>(null)
  const [customTag, setCustomTag] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  // Synchronous re-entrancy latch for the confirm handler. The button's
  // `disabled: … || applying` guard relies on React re-rendering `applying=true`
  // before a second click lands, so a rapid double-click in the pre-render window
  // could enter applyTags twice. A ref read/write is synchronous (not subject to
  // render timing), so the second synchronous invocation is dropped. (`applying`
  // is not in applyTags' useCallback deps, so an `if (applying) return` would read
  // a stale closure value and not help — hence the ref.)
  const applyingRef = useRef(false)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const generate = useCallback(async () => {
    if (!aiAvailability.available) {
      return
    }
    setError(null)
    setRanOnce(true)
    setSuggestions([])
    setOnlyMetadata(null)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      // 1) Read what we can from the file ON DEVICE (text-like files only; PDFs via
      //    the cached OCR text when enabled). Everything else is metadata-only.
      setReading(true)
      const extracted = await extractFileTextForTags(application, file, { signal: controller.signal })
      setOnlyMetadata(extracted.onlyMetadataAvailable)
      setReading(false)

      // 2) Ask the assistant for topics from metadata (+ any extracted text).
      setGenerating(true)
      const existingTitles = existingTags.map((tag) => tag.title)
      const names = await suggestTagsForFile(
        application,
        {
          name: file.name,
          mimeType: file.mimeType,
          sizeLabel: formatSizeToReadableString(file.decryptedSize),
          extractedText: extracted.text,
          existingTags: existingTitles,
        },
        { signal: controller.signal },
      )
      const mapped: Suggestion[] = names.map((name) => {
        const match = existingTags.find((tag) => tag.title.toLowerCase() === name.toLowerCase())
        return { name: match ? match.title : name, existing: match, selected: true }
      })
      setSuggestions(mapped)
    } catch (err) {
      setError({ providerError: err instanceof AssistantCompletionError ? err : undefined })
    } finally {
      setReading(false)
      setGenerating(false)
      abortRef.current = null
    }
  }, [aiAvailability.available, application, existingTags, file])

  const toggle = useCallback((index: number) => {
    setSuggestions((prev) => prev.map((s, i) => (i === index ? { ...s, selected: !s.selected } : s)))
  }, [])

  const addCustomTag = useCallback(() => {
    const name = customTag.trim()
    if (!name) {
      return
    }
    setSuggestions((prev) => {
      const existingIndex = prev.findIndex((s) => s.name.toLowerCase() === name.toLowerCase())
      if (existingIndex !== -1) {
        // Already listed — just make sure it's selected.
        return prev.map((s, i) => (i === existingIndex ? { ...s, selected: true } : s))
      }
      const match = existingTags.find((tag) => tag.title.toLowerCase() === name.toLowerCase())
      return [...prev, { name: match ? match.title : name, existing: match, selected: true }]
    })
    setCustomTag('')
  }, [customTag, existingTags])

  const chosen = suggestions.filter((s) => s.selected)

  const applyTags = useCallback(async () => {
    if (chosen.length === 0) {
      return
    }
    // Drop a second synchronous entry (rapid double-click before re-render).
    if (applyingRef.current) {
      return
    }
    applyingRef.current = true
    setApplying(true)
    try {
      for (const suggestion of chosen) {
        // Reuse the existing tag by exact title where one exists; otherwise
        // findOrCreateTag creates a new one. Both go through the real mutator path.
        const tag = suggestion.existing ?? (await application.mutator.findOrCreateTag(suggestion.name))
        // Link without syncing per-tag; we sync once at the end.
        await application.linkingController.addTagToItem(tag, file, false)
      }
      await application.sync.sync()
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('files:fileTopicsAdded', { count: chosen.length }),
      }))
      close()
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('files:fileTopicsApplyError') }))
    } finally {
      applyingRef.current = false
      setApplying(false)
    }
  }, [application, chosen, file, close])

  const busy = reading || generating
  const noSuggestions = ranOnce && !busy && !error && suggestions.length === 0
  const errorDetail = error?.providerError?.describe()

  return (
    <Modal
      title={t('fileTopicsSuggest')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t('common:cancel'),
          type: 'cancel',
          onClick: close,
          mobileSlot: 'left',
        },
        {
          label: applying ? t('fileTopicsApplying') : t('fileTopicsApply', { count: chosen.length }),
          type: 'primary',
          onClick: () => void applyTags(),
          disabled: chosen.length === 0 || applying || busy,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {/* Data-exposure notice tailored to files — honest about what leaves the device. */}
        <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
          <div className="text-warning font-semibold">{t('fileTopicsDisclosureTitle')}</div>
          <p className="mt-1">{t('fileTopicsDisclosure')}</p>
          {onlyMetadata !== null && (
            <p className="mt-1 font-semibold">
              {t(onlyMetadata ? 'fileTopicsMetadataOnly' : 'fileTopicsReadableText')}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            onClick={() => void generate()}
            disabled={!aiAvailability.available || busy || applying}
          >
            <Icon type="dashboard" size="small" />
            {t(
              reading
                ? 'fileTopicsReading'
                : generating
                  ? 'fileTopicsGenerating'
                  : ranOnce
                    ? 'fileTopicsRetry'
                    : 'fileTopicsSuggest',
            )}
          </button>
        </div>

        {!aiAvailability.available && (
          <p className="text-passive-0 text-xs">
            {aiAvailability.reason ?? t('settings:assistantSelectionUnavailable')}
          </p>
        )}
        {error && (
          <p className="text-danger text-sm" role="alert">
            {errorDetail ? t('fileTopicsSuggestError', { detail: errorDetail }) : t('fileTopicsSuggestFailed')}
          </p>
        )}
        {noSuggestions && <p className="text-passive-0 text-sm">{t('fileTopicsEmpty')}</p>}

        {suggestions.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{t('fileTopicsChoose')}</span>
            {suggestions.map((suggestion, index) => (
              <label key={`${suggestion.name}-${index}`} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={suggestion.selected} onChange={() => toggle(index)} />
                <span className="flex items-center gap-1.5">
                  <Icon type="hashtag" size="small" className="text-neutral" />
                  <bdi>{suggestion.name}</bdi>
                  {suggestion.existing ? (
                    <span className="text-passive-0 text-xs">{t('fileTopicsExisting')}</span>
                  ) : (
                    <span className="text-info text-xs">{t('fileTopicsNew')}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}

        {/* Add-your-own row: a manual topic path that still applies only on confirm. */}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{t('fileTopicsCustom')}</span>
          <div className="flex items-center gap-2">
            <input
              className="input flex-grow text-sm"
              type="text"
              value={customTag}
              dir="auto"
              aria-label={t('fileTopicsCustom')}
              placeholder={t('fileTopicsCustomHint')}
              onChange={(event) => setCustomTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addCustomTag()
                }
              }}
            />
            <button
              className="border-border rounded border border-solid px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
              onClick={addCustomTag}
              disabled={!customTag.trim() || applying}
            >
              {t('common:add')}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
})

const SuggestTagsForFileModal = ({ application, file, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[32rem]">
      <SuggestTagsForFileModalContent application={application} file={file} close={close} />
    </ModalOverlay>
  )
}

export default observer(SuggestTagsForFileModal)
