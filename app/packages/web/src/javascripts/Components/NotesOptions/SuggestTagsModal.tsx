import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { SNNote, SNTag } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { WebApplication } from '@/Application/WebApplication'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import Icon from '../Icon/Icon'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { notePlaintextForTags, suggestTagsForNote } from '@/Assistant/tagSuggestions'
import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

type Props = {
  application: WebApplication
  note: SNNote
  isOpen: boolean
  close: () => void
}

/** A suggested tag plus whether it already exists (case-insensitive name match). */
type Suggestion = {
  /** Display name. For existing tags this is the existing tag's exact title. */
  name: string
  existing?: SNTag
  selected: boolean
}

const SuggestTagsModalContent = observer(({ application, note, close }: Omit<Props, 'isOpen'>) => {
  const { t } = useTranslation(['notes', 'files', 'common', 'settings'])
  const aiAvailability = useMemo(
    () => getSelectionAIAvailability(application, (key) => t(`settings:${key}`)),
    [application, t],
  )

  const title = note.title ?? ''
  const plaintext = useMemo(() => notePlaintextForTags(note.text ?? '', note.noteType), [note])

  // Snapshot of the user's existing displayable tags, used both to seed the prompt
  // (prefer reuse) and to mark suggestions that map to an existing tag.
  const existingTags = useMemo(() => application.items.getDisplayableTags(), [application, note])

  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [generating, setGenerating] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<{ providerError?: AssistantCompletionError } | null>(null)
  const [ranOnce, setRanOnce] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const generate = useCallback(async () => {
    if (!aiAvailability.available) {
      return
    }
    if (!plaintext.trim() && !title.trim()) {
      addLocalizedToast({ type: ToastType.Regular }, () => ({ message: i18n.t('notes:noteTopicsEmptyNote') }))
      return
    }
    setGenerating(true)
    setError(null)
    setRanOnce(true)
    setSuggestions([])
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const existingTitles = existingTags.map((tag) => tag.title)
      const names = await suggestTagsForNote(
        application,
        { title, plaintext, existingTags: existingTitles },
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
      setGenerating(false)
      abortRef.current = null
    }
  }, [aiAvailability.available, application, existingTags, plaintext, title])

  const toggle = useCallback((index: number) => {
    setSuggestions((prev) => prev.map((s, i) => (i === index ? { ...s, selected: !s.selected } : s)))
  }, [])

  const chosen = suggestions.filter((s) => s.selected)

  const applyTags = useCallback(async () => {
    if (chosen.length === 0) {
      return
    }
    setApplying(true)
    try {
      for (const suggestion of chosen) {
        // Reuse the existing tag by exact title where one exists; otherwise
        // findOrCreateTag creates a new one. Both go through the real mutator path.
        const tag = suggestion.existing ?? (await application.mutator.findOrCreateTag(suggestion.name))
        // Link without syncing per-tag; we sync once at the end.
        await application.linkingController.addTagToItem(tag, note, false)
      }
      await application.sync.sync()
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('notes:noteTopicsAdded', { count: chosen.length }),
      }))
      close()
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('files:fileTopicsApplyError') }))
    } finally {
      setApplying(false)
    }
  }, [application, chosen, note, close])

  const noSuggestions = ranOnce && !generating && !error && suggestions.length === 0
  const errorDetail = error?.providerError?.describe()

  return (
    <Modal
      title={t('files:fileTopicsSuggest')}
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
          label: applying ? t('files:fileTopicsApplying') : t('files:fileTopicsApply', { count: chosen.length }),
          type: 'primary',
          onClick: () => void applyTags(),
          disabled: chosen.length === 0 || applying || generating,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {/* Data-exposure notice — same pattern as Narrate and the Assistant preferences pane. */}
        <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
          <div className="text-warning font-semibold">{t('noteTopicsDisclosureTitle')}</div>
          <p className="mt-1">{t('noteTopicsDisclosure')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            onClick={() => void generate()}
            disabled={!aiAvailability.available || generating || applying}
          >
            <Icon type="dashboard" size="small" />
            {t(
              generating ? 'files:fileTopicsGenerating' : ranOnce ? 'files:fileTopicsRetry' : 'files:fileTopicsSuggest',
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
            {errorDetail
              ? t('files:fileTopicsSuggestError', { detail: errorDetail })
              : t('files:fileTopicsSuggestFailed')}
          </p>
        )}
        {noSuggestions && <p className="text-passive-0 text-sm">{t('noteTopicsEmptySuggestions')}</p>}

        {suggestions.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{t('files:fileTopicsChoose')}</span>
            {suggestions.map((suggestion, index) => (
              <label key={`${suggestion.name}-${index}`} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={suggestion.selected} onChange={() => toggle(index)} />
                <span className="flex items-center gap-1.5">
                  <Icon type="hashtag" size="small" className="text-neutral" />
                  <bdi>{suggestion.name}</bdi>
                  {suggestion.existing ? (
                    <span className="text-passive-0 text-xs">{t('files:fileTopicsExisting')}</span>
                  ) : (
                    <span className="text-info text-xs">{t('files:fileTopicsNew')}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
})

const SuggestTagsModal = ({ application, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[32rem]">
      <SuggestTagsModalContent application={application} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(SuggestTagsModal)
