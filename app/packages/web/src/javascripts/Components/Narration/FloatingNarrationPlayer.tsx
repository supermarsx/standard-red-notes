import Spinner from '@/Components/Spinner/Spinner'
import { observer } from 'mobx-react-lite'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'
import { narrationPlayerStore } from './NarrationPlayerStore'

/** mm:ss for a number of seconds; '--:--' for non-finite/unknown durations. */
function formatTime(seconds: number, minutesFormat: Intl.NumberFormat, secondsFormat: Intl.NumberFormat): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '--:--'
  }
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${minutesFormat.format(m)}:${secondsFormat.format(s)}`
}

/**
 * Tasteful fixed-position mini audio player for an in-progress narration. Mounted
 * once at the app root; renders nothing unless a narration is active. Reads its
 * state from {@link narrationPlayerStore}.
 */
const FloatingNarrationPlayer = () => {
  const { t, i18n } = useTranslation(['notes', 'settings'])
  const locale = i18n.resolvedLanguage
  const [minutesFormat, secondsFormat] = useMemo(
    () => [
      new Intl.NumberFormat(locale, { useGrouping: false }),
      new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 2 }),
    ],
    [locale],
  )
  const store = narrationPlayerStore

  if (!store.active) {
    return null
  }

  const isPlaying = store.state === 'playing'
  const isPaused = store.state === 'paused'
  const isLoading = store.state === 'loading'
  const canSeek = store.canSeek

  const noteTitle = store.meta.noteTitle || t('narrationUntitledNote')
  const title = t(store.meta.language ? 'narrationPlayerTitleWithLanguage' : 'narrationPlayerTitle', {
    title: `\u2068${noteTitle}\u2069`,
    language: `\u2068${store.meta.language}\u2069`,
  })
  const currentTime = formatTime(store.currentTime, minutesFormat, secondsFormat)

  return (
    <div
      role="region"
      aria-label={t('narrationPlayer')}
      className="z-footer-bar-item border-border bg-default shadow-main fixed end-4 bottom-4 w-80 max-w-[calc(100vw-2rem)] rounded-lg border p-3"
    >
      <div className="flex items-start gap-2">
        <Icon type="file-music" className="text-info mt-0.5 shrink-0" size="medium" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold" title={title}>
            {title}
          </div>
          <div className="text-passive-0 text-xs">
            {t(store.meta.backend === 'model' ? 'settings:assistantVoiceModel' : 'settings:assistantVoiceDevice')}
            {isLoading && <Spinner className="ms-1 h-2.5 w-2.5 align-middle" label={t('narrationLoadingAudio')} />}
          </div>
        </div>
        <button
          className="text-passive-0 hover:bg-passive-3 hover:text-text shrink-0 rounded p-1"
          title={t('narrationStop')}
          aria-label={t('narrationStop')}
          onClick={() => store.dismiss()}
        >
          <Icon type="close" size="small" />
        </button>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          className="bg-info text-info-contrast flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
          title={t(isPaused ? 'narrationResume' : 'narrationPause')}
          aria-label={t(isPaused ? 'narrationResume' : 'narrationPause')}
          onClick={() => (isPaused ? store.resume() : store.pause())}
          disabled={isLoading || (!isPlaying && !isPaused)}
        >
          <Icon type={isPaused ? 'play' : 'pause'} size="small" />
        </button>

        <span className="text-passive-0 w-10 shrink-0 text-end text-xs tabular-nums" dir="ltr">
          {currentTime}
        </span>

        <input
          type="range"
          className="min-w-0 flex-1"
          min={0}
          max={canSeek ? store.duration : 1}
          step="any"
          value={canSeek ? Math.min(store.currentTime, store.duration) : 0}
          onChange={(event) => store.seek(Number(event.target.value))}
          disabled={!canSeek}
          aria-label={t('narrationSeek')}
          aria-valuetext={canSeek ? currentTime : undefined}
        />

        <span className="text-passive-0 w-10 shrink-0 text-xs tabular-nums" dir="ltr">
          {canSeek ? formatTime(store.duration, minutesFormat, secondsFormat) : '--:--'}
        </span>
      </div>

      {store.error && (
        <p className="text-danger mt-2 text-xs" role="status">
          {t(store.error.key)} {store.error.providerError && <bdi>{store.error.providerError.describe()}</bdi>}
        </p>
      )}
    </div>
  )
}

export default observer(FloatingNarrationPlayer)
