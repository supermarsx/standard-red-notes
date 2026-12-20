import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { ToastType } from '@standardrednotes/toast'
import { classNames } from '@standardrednotes/snjs'
import Icon from '../Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { loadDictationSettings } from '@/Assistant/dictationSettings'
import { getSpeechRecognitionCtor } from '@/Assistant/transcription'
import { startDictation, DictationHandle, DictationState } from '@/Assistant/dictation'
import { insertTextIntoActiveEditor } from '@/Assistant/insertEditorText'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

const dictationErrorKey = {
  recognition: 'editor:ribbonDictationError',
  permission: 'editor:ribbonDictationPermission',
  microphone: 'editor:ribbonDictationMicrophoneError',
  network: 'editor:ribbonDictationNetworkError',
  language: 'editor:ribbonDictationLanguageError',
  unsupported: 'settings:assistantVoiceDictationUnsupported',
} as const

/**
 * Toolbar mic toggle for live "type by speaking" dictation. It renders nothing unless
 * the user has opted in (dictationEnabled, default OFF) AND the browser supports
 * SpeechRecognition (Chromium-only). On click it starts/stops live recognition,
 * inserting each finalized segment at the editor caret. Default OFF and self-hiding so
 * the mic is never auto-enabled.
 */
const DictationButton = () => {
  const { t, i18n } = useTranslation('editor')
  // Snapshot the opt-in once on mount; the setting lives in localStorage and is
  // toggled from preferences (a remount surface). Re-read on focus so toggling the
  // preference reflects without a full reload.
  const [enabled, setEnabled] = useState(() => loadDictationSettings().dictationEnabled)
  const [supported] = useState(() => getSpeechRecognitionCtor() !== undefined)
  const [state, setState] = useState<DictationState>('idle')
  const handleRef = useRef<DictationHandle | null>(null)
  /**
   * Standard Red Notes (t112): this button is rendered once per open note (it sits in
   * the editor toolbar inside a NoteView tile, and from the second open tab onward every
   * tile is mounted). Its own DOM node is what identifies which note's editor the
   * dictated text belongs to — a `getElementById` for the editor would find the first
   * open note's, and speech would be typed into a note the user is not editing.
   */
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const refresh = () => setEnabled(loadDictationSettings().dictationEnabled)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  // Stop listening if the button unmounts (note switch / pane close).
  useEffect(() => {
    return () => {
      handleRef.current?.stop()
      handleRef.current = null
    }
  }, [])

  const stop = useCallback(() => {
    handleRef.current?.stop()
    handleRef.current = null
    setState('idle')
  }, [])

  const toggle = useCallback(() => {
    if (state === 'listening') {
      stop()
      return
    }
    const { language } = loadDictationSettings()
    handleRef.current = startDictation({
      language,
      onFinalText: (text) => {
        const inserted = insertTextIntoActiveEditor(text, { within: buttonRef.current })
        if (!inserted) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('editor:ribbonDictationFocus') }))
        }
      },
      onState: setState,
      onError: (error) => {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(dictationErrorKey[error.reason]) }))
        handleRef.current = null
      },
    })
  }, [i18n, state, stop])

  if (!enabled || !supported) {
    return null
  }

  const listening = state === 'listening'

  return (
    <StyledTooltip label={t(listening ? 'ribbonStopDictation' : 'ribbonDictate')} localizeLabel={false}>
      <button
        ref={buttonRef}
        className={classNames(
          'hover:bg-contrast flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-solid border-transparent',
          listening ? 'bg-danger text-danger-contrast' : 'text-neutral',
        )}
        aria-label={t(listening ? 'ribbonStopDictation' : 'ribbonStartDictation')}
        aria-pressed={listening}
        onClick={toggle}
      >
        <Icon type={listening ? 'close' : 'mic'} size="custom" className="h-5 w-5" />
      </button>
    </StyledTooltip>
  )
}

export default observer(DictationButton)
