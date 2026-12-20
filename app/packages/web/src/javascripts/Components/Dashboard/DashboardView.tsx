import { forwardRef, ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent, ContentType, IconType, SNNote } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import PlainNotePreview from '@/Components/ContentListView/PlainNotePreview'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { AccountStatistics, computeAccountStatistics, deriveLastLoginFromSessions } from './Statistics'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1500

function formatAccountAge(firstItemCreated: number | undefined, locale: string | undefined, today: string): string {
  if (!firstItemCreated) {
    return '—'
  }
  const formatUnit = (value: number, unit: 'day' | 'month' | 'year') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value)
  const days = Math.max(0, Math.floor((Date.now() - firstItemCreated) / (1000 * 60 * 60 * 24)))
  if (days < 1) {
    return today
  }
  if (days < 30) {
    return formatUnit(days, 'day')
  }
  if (days < 365) {
    return formatUnit(Math.floor(days / 30), 'month')
  }
  const years = Math.floor(days / 365)
  const remainingMonths = Math.floor((days - years * 365) / 30)
  const yearLabel = formatUnit(years, 'year')
  return remainingMonths > 0
    ? new Intl.ListFormat(locale).format([yearLabel, formatUnit(remainingMonths, 'month')])
    : yearLabel
}

type StatCardProps = {
  icon: IconType
  label: string
  value: string
  hint?: string
}

const StatCard = ({ icon, label, value, hint }: StatCardProps) => (
  <div className="border-border bg-default flex flex-col rounded-md border p-2.5 shadow-sm">
    <div className="text-neutral flex items-center gap-1.5">
      <Icon type={icon} className="text-info flex-shrink-0" size="small" />
      <span className="text-xs font-semibold tracking-wide uppercase">{label}</span>
    </div>
    <div className="text-text mt-1 text-lg font-bold break-words">{value}</div>
    {hint && <div className="text-passive-1 mt-0.5 text-xs">{hint}</div>}
  </div>
)

const DashboardView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { presentPane } = useResponsiveAppPane()
  const { t, i18n } = useTranslation('settings')
  const headingId = useId()
  const locale = i18n.resolvedLanguage
  const number = new Intl.NumberFormat(locale)
  const formatDate = (epochMs?: number) =>
    formatDateForContextMenu(epochMs ? new Date(epochMs) : undefined, locale) ?? '—'

  // The last-login value comes from a SINGLE sessions fetch, cached for the life
  // of this pane. We never poll it.
  const [lastLogin, setLastLogin] = useState<number | undefined>(undefined)
  const lastLoginRef = useRef<number | undefined>(undefined)
  lastLoginRef.current = lastLogin

  const [stats, setStats] = useState<AccountStatistics>(() =>
    computeAccountStatistics(application, { lastLogin: undefined }),
  )

  const isSignedIn = application.sessions.getUser() !== undefined

  // --- one-shot sessions fetch (cached) ----------------------------------
  useEffect(() => {
    let cancelled = false
    if (!isSignedIn) {
      return
    }
    void (async () => {
      try {
        const response = await application.getSessions()
        if (cancelled) {
          return
        }
        const data = (response as { data?: unknown }).data
        if (Array.isArray(data)) {
          const derived = deriveLastLoginFromSessions(data)
          setLastLogin(derived)
        }
      } catch (error) {
        console.error('Failed to load sessions for dashboard', error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [application, isSignedIn])

  // --- throttled recompute from local item state -------------------------
  // We recompute at most once per RECOMPUTE_THROTTLE_MS, driven by item streams
  // and sync completion. No server polling — purely derived from synced state.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setStats(computeAccountStatistics(application, { lastLogin: lastLoginRef.current }))
    }

    const scheduleRecompute = () => {
      if (throttleTimeout) {
        pending = true
        return
      }
      recompute()
      throttleTimeout = setTimeout(() => {
        throttleTimeout = undefined
        if (pending) {
          recompute()
        }
      }, RECOMPUTE_THROTTLE_MS)
    }

    const removeItemObserver = application.items.streamItems(
      [ContentType.TYPES.Note, ContentType.TYPES.Tag, ContentType.TYPES.File],
      () => scheduleRecompute(),
    )

    const removeSyncObserver = application.addEventObserver(async () => {
      scheduleRecompute()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application])

  // Re-derive once the cached login lands, without re-running the heavy counts.
  useEffect(() => {
    setStats((previous) => ({ ...previous, lastLogin }))
  }, [lastLogin])

  const openNote = useCallback(
    (uuid: string) => {
      const note = application.items.findItem<SNNote>(uuid)
      if (!note) {
        return
      }
      application.itemListController.keepActiveItemOpenForSystemView(note.uuid)
      void application.itemListController.selectItemUsingInstance(note, true)
      presentPane(AppPaneId.Editor)
    },
    [application, presentPane],
  )

  const countCards: StatCardProps[] = [
    { icon: 'notes', label: t('navigation:notes'), value: number.format(stats.noteCount) },
    { icon: 'hashtag', label: t('navigation:tags'), value: number.format(stats.tagCount) },
    { icon: 'file', label: t('navigation:files'), value: number.format(stats.fileCount) },
    { icon: 'pin', label: t('dashboardPinned'), value: number.format(stats.pinnedCount) },
    { icon: 'archive', label: t('navigation:archived'), value: number.format(stats.archivedCount) },
    { icon: 'trash', label: t('notes:trashed'), value: number.format(stats.trashedCount) },
    {
      icon: 'pencil',
      label: t('dashboardNotesEdited'),
      value: number.format(stats.editedNoteCount),
      hint: t('dashboardNotesEditedHint'),
    },
    {
      icon: 'text',
      label: t('dashboardTotalWords'),
      value: number.format(stats.totalWords),
      hint: t('dashboardTotalWordsHint'),
    },
  ]
  const activityCards: StatCardProps[] = [
    { icon: 'clock', label: t('dashboardLastChange'), value: formatDate(stats.lastChange) },
    {
      icon: 'user',
      label: t('dashboardLastLogin'),
      value: isSignedIn ? formatDate(stats.lastLogin) : t('auth:offline'),
    },
    {
      icon: 'info',
      label: t('dashboardAccountAge'),
      value: formatAccountAge(stats.firstItemCreated, locale, t('dashboardToday')),
    },
  ]

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-s')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="dashboard" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('navigation:dashboard')}</span>
        </div>
        <button
          className="hover:bg-default rounded p-1"
          onClick={() => application.paneController.closeViewTab(AppPaneId.Dashboard)}
          aria-label={t('dashboardClose')}
          title={t('common:close')}
        >
          <Icon type="close" />
        </button>
      </div>

      <div className="flex-grow overflow-y-auto p-4">
        <section aria-labelledby={`${headingId}-library`}>
          <h2 id={`${headingId}-library`} className="text-text mb-2 text-sm font-bold">
            {t('dashboardLibrary')}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {countCards.map((card) => (
              <StatCard key={card.icon} {...card} />
            ))}
          </div>
        </section>

        <section aria-labelledby={`${headingId}-activity`} className="mt-6">
          <h2 id={`${headingId}-activity`} className="text-text mb-2 text-sm font-bold">
            {t('dashboardActivity')}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {activityCards.map((card) => (
              <StatCard key={card.icon} {...card} />
            ))}
          </div>
        </section>

        <section aria-labelledby={`${headingId}-recent`} className="mt-6">
          <h2 id={`${headingId}-recent`} className="text-text mb-2 flex items-center gap-2 text-sm font-bold">
            <Icon type="history" className="text-neutral" size="small" />
            {t('dashboardRecentActivity')}
          </h2>
          <div className="border-border bg-default overflow-hidden rounded-md border">
            {stats.recentNotes.length === 0 ? (
              <div className="text-passive-1 px-4 py-6 text-center text-sm">{t('dashboardNoRecentNotes')}</div>
            ) : (
              <ul>
                {stats.recentNotes.map((note) => (
                  <li key={note.uuid} className="border-border border-b last:border-b-0">
                    <button
                      className="hover:bg-contrast flex w-full flex-col items-start gap-0.5 px-4 py-3 text-start"
                      onClick={() => openNote(note.uuid)}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <bdi className="text-text truncate text-sm font-semibold">
                          {note.title || t('recentNotesUntitled')}
                        </bdi>
                        <span className="text-passive-1 flex-shrink-0 text-xs">{formatDate(note.modified)}</span>
                      </div>
                      {note.preview && (
                        <bdi className="text-neutral line-clamp-1 text-xs">
                          <PlainNotePreview preview={note.preview} editorIdentifier={note.editorIdentifier} />
                        </bdi>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
      {children}
    </div>
  )
})

DashboardView.displayName = 'DashboardView'

export default observer(DashboardView)
