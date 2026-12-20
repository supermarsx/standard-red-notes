import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'
import Spinner from '@/Components/Spinner/Spinner'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { WebApplication } from '@/Application/WebApplication'
import { FilesController } from '@/Controllers/FilesController'
import i18n from '@/Internationalization/i18n'
import { fallbackCopyTextToClipboard } from '@/Utils/copyTextToClipboard'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import Icon from '../Icon/Icon'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { generateNarration, NARRATION_STYLES, NarrationStyleId, notePlaintext } from '@/Assistant/narration'
import {
  loadNarrationSettings,
  NarrationSettings,
  saveNarrationSettings,
  clampRate,
} from '@/Assistant/narrationSettings'
import { COMMON_LANGUAGE_OPTIONS } from '@/Assistant/languages'
import { saveNarrationToNote } from '@/Assistant/narrationAudio'
import { narrationPlayerStore } from '../Narration/NarrationPlayerStore'
import { getTtsAvailability, listWebSpeechVoices, playNarration, TtsHandle, TtsIssue, TtsState } from '@/Assistant/tts'

type Props = {
  application: WebApplication
  filesController: FilesController
  note: SNNote
  isOpen: boolean
  close: () => void
}

const NarrationModalContent = observer(({ application, filesController, note, close }: Omit<Props, 'isOpen'>) => {
  const { t, i18n: localeInstance } = useTranslation(['notes', 'settings', 'common'])
  const locale = localeInstance.resolvedLanguage
  const fieldId = useId()
  const { languages, rateFormat } = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: 'language' })
    return {
      languages: COMMON_LANGUAGE_OPTIONS.map(([code, name]) => ({ code, name: names.of(code) ?? name })).sort((a, b) =>
        a.name.localeCompare(b.name, locale),
      ),
      rateFormat: new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    }
  }, [locale])
  const [settings, setSettings] = useState<NarrationSettings>(() => loadNarrationSettings())
  const ttsAvailability = useMemo(() => getTtsAvailability(application), [application])
  const aiAvailability = getSelectionAIAvailability(application, (key) => t(`settings:${key}`))

  const rawText = useMemo(() => notePlaintext(note.text ?? '', note.noteType), [note])

  // Whether to ask for a style each time, or use the saved default.
  const askEachTime = settings.defaultStyle === 'ask'
  const [styleId, setStyleId] = useState<NarrationStyleId>(() => {
    return askEachTime ? NARRATION_STYLES[0].id : (settings.defaultStyle as NarrationStyleId)
  })

  const [narration, setNarration] = useState<string>('')
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<{ detail?: AssistantCompletionError } | null>(null)
  const [truncated, setTruncated] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => listWebSpeechVoices())
  const [ttsState, setTtsState] = useState<TtsState>('idle')
  const [ttsError, setTtsError] = useState<TtsIssue | null>(null)
  const handleRef = useRef<TtsHandle | null>(null)

  // Per-narration language/dialect + clarification overrides. Seeded from the saved
  // defaults; editing them here does not change the saved default.
  const [language, setLanguage] = useState<string>(() => settings.language)
  const [clarification, setClarification] = useState<string>(() => settings.clarification)

  // Web Speech voices often load asynchronously.
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }
    const update = () => setVoices(listWebSpeechVoices())
    update()
    window.speechSynthesis.onvoiceschanged = update
    return () => {
      window.speechSynthesis.onvoiceschanged = null
    }
  }, [])

  // Abort any in-flight GENERATION when the modal unmounts. Playback is intentionally
  // NOT stopped here: it is owned by the app-wide floating player so it survives the
  // dialog closing. The user stops it from the floating player's close button.
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const persist = useCallback((next: NarrationSettings) => {
    setSettings(next)
    saveNarrationSettings(next)
  }, [])

  const stopPlayback = useCallback(() => {
    // Dismiss the floating player, which owns the handle and stops it.
    narrationPlayerStore.dismiss()
    handleRef.current = null
    setTtsState('idle')
  }, [])

  const speak = useCallback(
    (text: string) => {
      if (!text.trim()) {
        return
      }
      stopPlayback()
      setTtsError(null)
      const langLabel = language.trim()
      let playbackRegistered = false
      const initialPlayback: { state?: TtsState; error?: TtsIssue } = {}
      const handle = playNarration(application, {
        text,
        voiceURI: settings.voiceURI,
        rate: settings.rate,
        modelVoice: settings.modelVoice,
        language: langLabel,
        clarification: clarification.trim(),
        onState: (state) => {
          setTtsState(state)
          if (playbackRegistered) {
            narrationPlayerStore.setState(state)
          } else {
            initialPlayback.state = state
          }
        },
        onError: (issue) => {
          setTtsError(issue)
          if (playbackRegistered) {
            narrationPlayerStore.setError(issue)
          } else {
            initialPlayback.error = issue
          }
        },
        // Persist the produced narration audio to the note (model backend only).
        onAudioReady: (blob) => {
          void saveNarrationToNote(filesController, note, blob, {
            voice: settings.modelVoice,
            language: langLabel,
          }).then((result) => {
            if (result.attached) {
              addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('notes:narrationSaved') }))
            }
          })
        },
      })
      handleRef.current = handle
      // Drive the app-wide floating player from this narration.
      narrationPlayerStore.start(
        handle,
        {
          noteTitle: note.title ?? '',
          backend: handle.backend,
          language: langLabel,
        },
        initialPlayback,
      )
      playbackRegistered = true
    },
    [
      application,
      filesController,
      note,
      settings.voiceURI,
      settings.rate,
      settings.modelVoice,
      language,
      clarification,
      stopPlayback,
    ],
  )

  const handleGenerate = useCallback(async () => {
    if (!aiAvailability.available) {
      return
    }
    stopPlayback()
    setGenerating(true)
    setGenError(null)
    setNarration('')
    setTruncated(false)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const result = await generateNarration(application, styleId, rawText, {
        signal: controller.signal,
        onDelta: (full) => setNarration(full),
      })
      setNarration(result.narration)
      setTruncated(result.truncated)
    } catch (error) {
      setGenError({ detail: error instanceof AssistantCompletionError ? error : undefined })
    } finally {
      setGenerating(false)
      abortRef.current = null
    }
  }, [aiAvailability.available, application, rawText, stopPlayback, styleId])

  const copyNarration = useCallback(async () => {
    const text = narration || rawText
    let copied = false
    try {
      if (typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(text)
        copied = true
      }
    } catch {
      // Fall back to the browser's selection-based clipboard path.
    }
    copied = copied || fallbackCopyTextToClipboard(text)
    addLocalizedToast({ type: copied ? ToastType.Success : ToastType.Error }, () => ({
      message: i18n.t(copied ? 'sharing:copiedToClipboard' : 'settings:copyToClipboardFailed'),
    }))
  }, [narration, rawText])

  const isPlaying = ttsState === 'playing' || ttsState === 'loading'
  const isPaused = ttsState === 'paused'
  const activeBackend = handleRef.current?.backend

  const ttsModeLabel = t(
    ttsAvailability.modelAvailable ? 'settings:assistantVoiceTtsModel' : 'settings:assistantVoiceTtsDevice',
  )

  const generationErrorDetail = genError?.detail?.describe()

  return (
    <Modal
      title={t('narrationTitle')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t('common:close'),
          type: 'cancel',
          // Leave playback running — the floating player keeps it controllable after
          // the dialog closes. The user stops it from the floating player.
          onClick: () => close(),
          mobileSlot: 'left',
        },
      ]}
    >
      <div className="flex flex-col gap-3">
        {/* Data-exposure notice — compact one-liner. */}
        <p className="border-warning bg-warning-faded text-warning rounded border px-2.5 py-1.5 text-xs">
          {t('narrationPrivacy')}
        </p>

        {/* Style selection */}
        <div className="flex flex-col gap-1">
          <label htmlFor={`${fieldId}-style`} className="text-sm font-semibold">
            {t('narrationStyle')}
          </label>
          <select
            id={`${fieldId}-style`}
            className="border-border bg-default rounded border px-2 py-1.5 text-sm"
            value={styleId}
            onChange={(event) => setStyleId(event.target.value as NarrationStyleId)}
          >
            {NARRATION_STYLES.map((style) => (
              <option key={style.id} value={style.id}>
                {t(`settings:assistantVoiceStyle_${style.id}`)}
              </option>
            ))}
          </select>
          <span className="text-passive-0 text-xs">{t(`narrationStyleHelp_${styleId}`)}</span>
        </div>

        {/* Language / dialect + free-text clarification (override the saved default). */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={`${fieldId}-language`} className="text-sm font-semibold">
              {t('narrationLanguage')}
            </label>
            <input
              id={`${fieldId}-language`}
              dir="auto"
              className="border-border bg-default rounded border px-2 py-1.5 text-sm"
              type="text"
              list={`${fieldId}-languages`}
              value={language}
              placeholder={t('settings:assistantVoiceDefaultLanguagePlaceholder')}
              onChange={(event) => setLanguage(event.target.value)}
            />
            <datalist id={`${fieldId}-languages`}>
              {languages.map(({ code, name }) => (
                <option key={code} value={code} label={name} />
              ))}
            </datalist>
            <span className="text-passive-0 text-xs">{t('narrationLanguageHelp')}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={`${fieldId}-clarification`} className="text-sm font-semibold">
              {t('narrationClarification')}
            </label>
            <input
              id={`${fieldId}-clarification`}
              dir="auto"
              className="border-border bg-default rounded border px-2 py-1.5 text-sm"
              type="text"
              value={clarification}
              placeholder={t('settings:assistantVoiceClarificationPlaceholder')}
              onChange={(event) => setClarification(event.target.value)}
            />
            <span className="text-passive-0 text-xs">{t('narrationClarificationHelp')}</span>
          </div>
        </div>

        {/* Generate / raw note actions */}
        <div className="flex flex-wrap gap-2">
          <button
            className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            onClick={() => void handleGenerate()}
            disabled={!aiAvailability.available || generating}
          >
            <Icon type="sparkle" size="small" />
            {t(generating ? 'narrationGenerating' : 'narrationRewrite')}
          </button>
          <button
            className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
            onClick={() => speak(rawText)}
            disabled={!rawText.trim()}
            title={t('narrationReadSourceHint')}
          >
            <Icon type="file-music" size="small" />
            {t('narrationReadSource')}
          </button>
        </div>

        {!aiAvailability.available && <p className="text-passive-0 text-xs">{aiAvailability.reason}</p>}
        {genError && (
          <p className="text-danger text-sm" role="alert">
            {t('narrationGenerateFailed')} {generationErrorDetail && <bdi>{generationErrorDetail}</bdi>}
          </p>
        )}

        {/* Narration text view */}
        {(narration || generating) && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label htmlFor={`${fieldId}-text`} className="text-sm font-semibold">
                {t('narrationText')}
              </label>
              <button className="text-info text-xs hover:underline" onClick={() => void copyNarration()}>
                {t('common:copy')}
              </button>
            </div>
            <textarea
              id={`${fieldId}-text`}
              dir="auto"
              className="border-border bg-default max-h-48 w-full resize-y rounded border px-2 py-1.5 text-sm"
              rows={6}
              value={narration}
              onChange={(event) => setNarration(event.target.value)}
              placeholder={generating ? t('narrationGenerating') : undefined}
            />
            {truncated && <span className="text-warning text-xs">{t('narrationTruncated')}</span>}
          </div>
        )}

        {/* Player */}
        <div className="border-border flex flex-col gap-3 rounded border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
              onClick={() => speak(narration || rawText)}
              disabled={!(narration || rawText).trim() || isPlaying}
            >
              <Icon type="play" size="small" />
              {t('narrationPlay')}
            </button>
            <button
              className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
              onClick={() => (isPaused ? handleRef.current?.resume() : handleRef.current?.pause())}
              disabled={ttsState === 'idle' || ttsState === 'ended' || ttsState === 'error'}
            >
              <Icon type={isPaused ? 'play' : 'pause'} size="small" />
              {t(isPaused ? 'narrationResume' : 'narrationPause')}
            </button>
            <button
              className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
              onClick={stopPlayback}
              disabled={ttsState === 'idle'}
            >
              <Icon type="stop" size="small" />
              {t('narrationStop')}
            </button>
            <span className="text-passive-0 ms-auto text-xs">
              {ttsState === 'loading' ? (
                <Spinner label={t('narrationLoadingAudio')} className="h-3 w-3" />
              ) : activeBackend === 'model' ? (
                t('settings:assistantVoiceModel')
              ) : (
                t('settings:assistantVoiceDevice')
              )}
            </span>
          </div>

          <p className="text-passive-0 text-xs">{ttsModeLabel}</p>
          {ttsError && (
            <p className="text-danger text-xs" role="status">
              {t(ttsError.key)} {ttsError.providerError && <bdi>{ttsError.providerError.describe()}</bdi>}
            </p>
          )}

          {/* Voice + speed controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {voices.length > 0 && (
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <label htmlFor={`${fieldId}-voice`} className="text-xs font-semibold">
                  {t('settings:assistantVoiceDevice')}
                </label>
                <select
                  id={`${fieldId}-voice`}
                  className="border-border bg-default w-full rounded border px-2 py-1 text-sm"
                  value={settings.voiceURI}
                  onChange={(event) => persist({ ...settings, voiceURI: event.target.value })}
                >
                  <option value="">{t('settings:assistantVoiceBrowserDefault')}</option>
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor={`${fieldId}-speed`} className="text-xs font-semibold">
                {t('settings:assistantVoiceSpeedValue', { rate: rateFormat.format(settings.rate) })}
              </label>
              <input
                id={`${fieldId}-speed`}
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={settings.rate}
                onChange={(event) => persist({ ...settings, rate: clampRate(Number(event.target.value)) })}
              />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
})

const NarrationModal = ({ application, filesController, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[36rem]">
      <NarrationModalContent application={application} filesController={filesController} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(NarrationModal)
