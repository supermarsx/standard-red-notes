import Spinner from '@/Components/Spinner/Spinner'
import { observer } from 'mobx-react-lite'
import Icon from '../Icon/Icon'
import { narrationPlayerStore } from './NarrationPlayerStore'

/** mm:ss for a number of seconds; '--:--' for non-finite/unknown durations. */
function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '--:--'
  }
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/**
 * Tasteful fixed-position mini audio player for an in-progress narration. Mounted
 * once at the app root; renders nothing unless a narration is active. Reads its
 * state from {@link narrationPlayerStore}.
 */
const FloatingNarrationPlayer = () => {
  const store = narrationPlayerStore

  if (!store.active) {
    return null
  }

  const isPlaying = store.state === 'playing'
  const isPaused = store.state === 'paused'
  const isLoading = store.state === 'loading'
  const canSeek = store.canSeek

  const languageSuffix = store.meta.language ? ` · ${store.meta.language}` : ''
  const title = `${store.meta.noteTitle || 'Note'} — Narration${languageSuffix}`

  return (
    <div
      role="region"
      aria-label="Narration player"
      className="z-footer-bar-item border-border bg-default shadow-main fixed right-4 bottom-4 w-80 max-w-[calc(100vw-2rem)] rounded-lg border p-3"
    >
      <div className="flex items-start gap-2">
        <Icon type="file-music" className="text-info mt-0.5 shrink-0" size="medium" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold" title={title}>
            {title}
          </div>
          <div className="text-passive-0 text-xs">
            {store.meta.backend === 'model' ? 'Model voice' : 'Device voice'}
            {isLoading && <Spinner className="ms-1 h-2.5 w-2.5 align-middle" label="Loading audio" />}
          </div>
        </div>
        <button
          className="text-passive-0 hover:bg-passive-3 hover:text-text shrink-0 rounded p-1"
          title="Stop narration"
          data-localize-tooltip=""
          aria-label="Stop narration"
          onClick={() => store.dismiss()}
        >
          <Icon type="close" size="small" />
        </button>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          className="bg-info text-info-contrast flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
          title={isPaused ? 'Resume' : 'Pause'}
          data-localize-tooltip=""
          aria-label={isPaused ? 'Resume narration' : 'Pause narration'}
          onClick={() => (isPaused ? store.resume() : store.pause())}
          disabled={isLoading || (!isPlaying && !isPaused)}
        >
          <Icon type={isPaused ? 'play' : 'pause'} size="small" />
        </button>

        <span className="text-passive-0 w-10 shrink-0 text-right text-xs tabular-nums">
          {formatTime(store.currentTime)}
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
          aria-label="Seek"
        />

        <span className="text-passive-0 w-10 shrink-0 text-xs tabular-nums">
          {canSeek ? formatTime(store.duration) : '--:--'}
        </span>
      </div>

      {store.errorMessage && <p className="text-danger mt-2 text-xs">{store.errorMessage}</p>}
    </div>
  )
}

export default observer(FloatingNarrationPlayer)
