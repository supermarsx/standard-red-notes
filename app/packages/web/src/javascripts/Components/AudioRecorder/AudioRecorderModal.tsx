import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { WebApplication } from '@/Application/WebApplication'
import { FilesController } from '@/Controllers/FilesController'
import { AudioRecorder } from '@/Controllers/Moments/AudioRecorder'
import { formatDateAndTimeForNote } from '@/Utils/DateUtils'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import Icon from '../Icon/Icon'
import {
  getSttAvailability,
  decideSttBackend,
  transcribeWithModel,
  inferFileName,
  resolveTranscriptionModel,
  TranscriptionRequestError,
} from '@/Assistant/transcription'
import { insertTextIntoActiveEditor } from '@/Assistant/insertEditorText'

type Props = {
  application: WebApplication
  filesController: FilesController
  note: SNNote
  isOpen: boolean
  close: () => void
}

const phaseLabels = {
  idle: 'audioRecorderIdle',
  recording: 'audioRecorderRecording',
  paused: 'audioRecorderPaused',
  recorded: 'audioRecorderReady',
} as const

function extensionFor(blob: Blob): string {
  return inferFileName(blob).replace(/^recording/, '')
}

const AudioRecorderContent = observer(({ application, filesController, note, close }: Omit<Props, 'isOpen'>) => {
  const { t, i18n } = useTranslation(['notes', 'common', 'settings', 'editor'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [minutesFormat, secondsFormat] = useMemo(
    () => [
      new Intl.NumberFormat(locale, { useGrouping: false }),
      new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 }),
    ],
    [locale],
  )
  const transcriptId = useId()
  const unavailableId = useId()
  const sttAvailability = useMemo(() => getSttAvailability(application), [application])
  const sttDecision = useMemo(() => decideSttBackend(sttAvailability), [sttAvailability])
  // Resolved STT model id; empty string means the request omits `model` and the
  // server's own default model is used.
  const transcriptionModel = useMemo(() => resolveTranscriptionModel(application), [application])

  const recorderRef = useRef<AudioRecorder | null>(null)
  const [supported] = useState(() => AudioRecorder.isSupported())
  const [phase, setPhase] = useState<'idle' | 'recording' | 'paused' | 'recorded'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [recorded, setRecorded] = useState<Blob | null>(null)
  const [microphoneError, setMicrophoneError] = useState<
    'audioRecorderMicDenied' | 'audioRecorderMicMissing' | 'audioRecorderMicFailed' | null
  >(null)

  const [transcribing, setTranscribing] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [transcribeError, setTranscribeError] = useState<
    | { key: 'audioRecorderEmpty' | 'audioRecorderFailed' | 'editor:assistantTranscriptionNoBaseUrl' }
    | { key: 'audioRecorderHttpError'; status: number }
    | null
  >(null)
  const abortRef = useRef<AbortController | null>(null)

  const recordedUrl = useMemo(() => (recorded ? URL.createObjectURL(recorded) : null), [recorded])

  useEffect(() => {
    return () => {
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl)
      }
    }
  }, [recordedUrl])

  // Tick the timer while recording.
  useEffect(() => {
    if (phase !== 'recording') {
      return
    }
    const interval = setInterval(() => {
      setElapsed(recorderRef.current?.elapsedMs() ?? 0)
    }, 250)
    return () => clearInterval(interval)
  }, [phase])

  // Release the mic if the modal closes mid-recording.
  useEffect(() => {
    return () => {
      recorderRef.current?.cancel()
      abortRef.current?.abort()
    }
  }, [])

  const startRecording = useCallback(async () => {
    setMicrophoneError(null)
    setRecorded(null)
    setTranscript('')
    setTranscribeError(null)
    const recorder = new AudioRecorder()
    try {
      await recorder.initialize()
      recorder.start()
    } catch (error) {
      recorder.cancel()
      const name = error instanceof DOMException ? error.name : undefined
      switch (name) {
        case 'NotAllowedError':
          setMicrophoneError('audioRecorderMicDenied')
          break
        case 'NotFoundError':
          setMicrophoneError('audioRecorderMicMissing')
          break
        default:
          setMicrophoneError('audioRecorderMicFailed')
      }
      return
    }
    recorderRef.current = recorder
    setElapsed(0)
    setPhase('recording')
  }, [])

  const pauseRecording = useCallback(() => {
    recorderRef.current?.pause()
    setPhase('paused')
  }, [])

  const resumeRecording = useCallback(() => {
    recorderRef.current?.resume()
    setPhase('recording')
  }, [])

  const stopRecording = useCallback(async () => {
    const recorder = recorderRef.current
    if (!recorder) {
      return
    }
    const blob = await recorder.stop()
    recorderRef.current = null
    setRecorded(blob)
    setPhase('recorded')
  }, [])

  const discard = useCallback(() => {
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecorded(null)
    setTranscript('')
    setTranscribeError(null)
    setElapsed(0)
    setPhase('idle')
  }, [])

  const saveToNote = useCallback(async () => {
    if (!recorded) {
      return
    }
    const fileName = `${formatDateAndTimeForNote(new Date())}${extensionFor(recorded)}`
    const file = new File([recorded], fileName, { type: recorded.type })
    // Upload + insert the file node into the current (Super) editor when possible,
    // else upload + link it to the note.
    if (note.noteType === 'super') {
      filesController.uploadAndInsertFileToCurrentNote(file)
    } else {
      const uploaded = await filesController.uploadNewFile(file, { note })
      if (!uploaded) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('notes:audioRecorderSaveFailed') }))
        return
      }
    }
    addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('notes:audioRecorderSaved') }))
    close()
  }, [recorded, note, filesController, close, i18n])

  const transcribe = useCallback(async () => {
    if (!recorded || sttDecision.backend !== 'model') {
      return
    }
    setTranscribing(true)
    setTranscribeError(null)
    setTranscript('')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const text = await transcribeWithModel(application, recorded, { signal: controller.signal })
      setTranscript(text)
      if (!text) {
        setTranscribeError({ key: 'audioRecorderEmpty' })
      }
    } catch (error) {
      if (error instanceof TranscriptionRequestError) {
        const { failure } = error
        setTranscribeError(
          failure.kind === 'http'
            ? { key: 'audioRecorderHttpError', status: failure.status }
            : { key: 'editor:assistantTranscriptionNoBaseUrl' },
        )
      } else {
        setTranscribeError({ key: 'audioRecorderFailed' })
      }
    } finally {
      setTranscribing(false)
      abortRef.current = null
    }
  }, [recorded, application, sttDecision.backend])

  const insertTranscript = useCallback(() => {
    if (!transcript.trim()) {
      return
    }
    // Name the note this recorder was opened for: with more than one tab open every
    // tile renders the same editor ids, and an unscoped insert lands in the first one.
    const ok = insertTextIntoActiveEditor(transcript.trim() + ' ', { noteUuid: note.uuid })
    if (ok) {
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('notes:audioRecorderInserted') }))
      close()
    } else {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('notes:audioRecorderEditorMissing') }))
    }
  }, [transcript, note, close, i18n])

  const copyTranscript = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(transcript)
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('notes:audioRecorderCopied') }))
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:copyToClipboardFailed') }))
    }
  }, [transcript, i18n])

  const canTranscribe = sttDecision.backend === 'model'
  const elapsedSeconds = Math.floor(elapsed / 1000)

  return (
    <Modal
      title={t('audioRecorderTitle')}
      className="p-4"
      close={close}
      actions={[
        {
          label: t('common:close'),
          type: 'cancel',
          onClick: () => {
            recorderRef.current?.cancel()
            abortRef.current?.abort()
            close()
          },
          mobileSlot: 'left',
        },
      ]}
    >
      <div className="flex flex-col gap-4">
        {!supported && (
          <div className="border-danger bg-danger-faded rounded border border-solid p-3 text-sm">
            {t('audioRecorderUnsupported')}
          </div>
        )}

        {/* Data-exposure notice for transcription. */}
        {canTranscribe && (
          <div className="border-warning bg-warning-faded rounded border border-solid p-3 text-sm">
            <div className="text-warning font-semibold">{t('audioRecorderPrivacyHeading')}</div>
            <p className="mt-1">{t('audioRecorderPrivacyHelp')}</p>
            <p>
              {transcriptionModel ? (
                <Trans
                  t={t}
                  i18nKey="audioRecorderModel"
                  components={{ modelId: <code dir="ltr">{transcriptionModel}</code> }}
                />
              ) : (
                t('audioRecorderModelDefault')
              )}
            </p>
          </div>
        )}

        {/* Recorder controls */}
        <div className="border-border flex flex-col items-center gap-3 rounded border p-4">
          <div className="font-mono text-3xl tabular-nums" dir="ltr">
            {minutesFormat.format(Math.floor(elapsedSeconds / 60))}:{secondsFormat.format(elapsedSeconds % 60)}
          </div>
          <div className="text-passive-0 text-xs" aria-live="polite">
            {t(phaseLabels[phase])}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {phase === 'idle' && (
              <button
                className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
                onClick={() => void startRecording()}
                disabled={!supported}
              >
                <Icon type="mic" size="small" />
                {t('audioRecorderRecord')}
              </button>
            )}
            {phase === 'recording' && (
              <>
                <button
                  className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm"
                  onClick={pauseRecording}
                >
                  <Icon type="menu-close" size="small" />
                  {t('audioRecorderPause')}
                </button>
                <button
                  className="bg-danger text-danger-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold"
                  onClick={() => void stopRecording()}
                >
                  <Icon type="close" size="small" />
                  {t('audioRecorderStop')}
                </button>
              </>
            )}
            {phase === 'paused' && (
              <>
                <button
                  className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold"
                  onClick={resumeRecording}
                >
                  <Icon type="forward-ios" size="small" />
                  {t('audioRecorderResume')}
                </button>
                <button
                  className="bg-danger text-danger-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold"
                  onClick={() => void stopRecording()}
                >
                  <Icon type="close" size="small" />
                  {t('audioRecorderStop')}
                </button>
              </>
            )}
            {phase === 'recorded' && (
              <button
                className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm"
                onClick={discard}
              >
                <Icon type="trash-filled" size="small" />
                {t('audioRecorderDiscard')}
              </button>
            )}
          </div>

          {microphoneError && (
            <p className="text-danger text-sm" role="alert">
              {t(microphoneError)}
            </p>
          )}
        </div>

        {/* Playback + actions for a finished recording */}
        {recorded && recordedUrl && (
          <div className="flex flex-col gap-3">
            <audio src={recordedUrl} controls className="w-full" />
            <div className="flex flex-wrap gap-2">
              <button
                className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold"
                onClick={() => void saveToNote()}
              >
                <Icon type="link" size="small" />
                {t('audioRecorderSave')}
              </button>
              <button
                className="border-border flex items-center gap-1 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
                onClick={() => void transcribe()}
                disabled={!canTranscribe || transcribing}
                aria-describedby={canTranscribe ? undefined : unavailableId}
              >
                <Icon type="dashboard" size="small" />
                {t(transcribing ? 'audioRecorderTranscribing' : 'audioRecorderTranscribe')}
              </button>
            </div>
            {!canTranscribe && (
              <p className="text-passive-0 text-xs" id={unavailableId}>
                <Trans
                  t={t}
                  i18nKey="audioRecorderUnavailable"
                  components={{ route: <code dir="ltr">/audio/transcriptions</code> }}
                />
              </p>
            )}
            {transcribeError && (
              <p className="text-danger text-sm" role="alert">
                {transcribeError.key === 'audioRecorderHttpError'
                  ? t(transcribeError.key, { status: transcribeError.status })
                  : t(transcribeError.key)}
              </p>
            )}
          </div>
        )}

        {/* Transcript view */}
        {(transcript || transcribing) && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold" htmlFor={transcriptId}>
                {t('audioRecorderTranscript')}
              </label>
              <button className="text-info text-xs hover:underline" onClick={() => void copyTranscript()}>
                {t('common:copy')}
              </button>
            </div>
            <textarea
              id={transcriptId}
              dir="auto"
              className="border-border bg-default max-h-48 w-full resize-y rounded border px-2 py-1.5 text-sm"
              rows={5}
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              placeholder={transcribing ? t('audioRecorderTranscribing') : ''}
            />
            <div>
              <button
                className="bg-info text-info-contrast mt-1 flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
                onClick={insertTranscript}
                disabled={!transcript.trim()}
              >
                <Icon type="add" size="small" />
                {t('audioRecorderInsert')}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
})

const AudioRecorderModal = ({ application, filesController, note, isOpen, close }: Props) => {
  return (
    <ModalOverlay isOpen={isOpen} close={close} className="md:max-w-[36rem]">
      <AudioRecorderContent application={application} filesController={filesController} note={note} close={close} />
    </ModalOverlay>
  )
}

export default observer(AudioRecorderModal)
