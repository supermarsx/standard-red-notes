import { forwardRef, ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent, ContentType, isNote, PrefKey, SNNote, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { BrandMark } from '@/Branding/BrandMark'
import usePreference from '@/Hooks/usePreference'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { HomeCard, HomeConfig, loadHomeConfig, pruneMissingTargets, saveHomeConfig } from './homeConfigStorage'
import { defaultIconForCard, openHomeNote, resolveHomeCardTarget, runHomeCard } from './runHomeCard'
import HomeCustomizeEditor from './HomeCustomizeEditor'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1000

/** A single themed tile in the cards grid. Skips rendering if its target is gone. */
const HomeCardTile = observer(
  ({
    application,
    card,
    onActivate,
  }: {
    application: WebApplication
    card: HomeCard
    onActivate: (card: HomeCard) => void
  }) => {
    const { t } = useTranslation('settings')
    const target = resolveHomeCardTarget(application, card)
    if (!target) {
      // Deleted-target handling: silently skip so the grid stays clean.
      return null
    }
    const icon = (card.icon as VectorIconNameOrEmoji) || defaultIconForCard(card)
    const label =
      card.label || target.title || t(card.kind === 'note' ? 'recentNotesUntitled' : 'commandPaletteUntitled')
    return (
      <button
        className="border-border bg-default hover:bg-contrast focus:bg-contrast flex flex-col items-start gap-2 rounded-md border p-4 text-start shadow-sm focus:outline-none"
        onClick={() => onActivate(card)}
      >
        <Icon type={icon} className="text-info flex-shrink-0" size="medium" />
        <span className="text-text truncate text-sm font-semibold" dir="auto">
          {label}
        </span>
        <span className="text-passive-1 text-xs">{t(card.kind === 'note' ? 'homeKindNote' : 'homeKindTopic')}</span>
      </button>
    )
  },
)
HomeCardTile.displayName = 'HomeCardTile'

const HomeView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { t } = useTranslation('settings')
  const { presentPane } = useResponsiveAppPane()
  const showBranding = usePreference(PrefKey.ShowInAppBranding) === true

  const [config, setConfig] = useState<HomeConfig>(() => loadHomeConfig())
  const [isEditing, setIsEditing] = useState(false)
  // Bumps to force a re-derive of resolved targets when items change.
  const [, setItemsRevision] = useState(0)

  // Persist any change live + keep local state in sync.
  const updateConfig = useCallback((next: HomeConfig) => {
    setConfig(next)
    saveHomeConfig(next)
  }, [])

  // Recompute derived data (and prune deleted targets) on item/sync changes, throttled.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setItemsRevision((revision) => revision + 1)
    }

    const schedule = () => {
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
      [ContentType.TYPES.Note, ContentType.TYPES.Tag, ContentType.TYPES.SmartView],
      () => schedule(),
    )
    const removeSyncObserver = application.addEventObserver(async () => {
      schedule()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application])

  const homeNote = useMemo<SNNote | undefined>(() => {
    if (config.mode !== 'note' || !config.noteUuid) {
      return undefined
    }
    const item = application.items.findItem(config.noteUuid)
    return item && isNote(item) ? item : undefined
  }, [application, config.mode, config.noteUuid])

  const activateCard = useCallback(
    (card: HomeCard) => {
      // runHomeCard handles navigation + pane layout itself:
      // - note cards open the note (PaneLayout.Editing)
      // - tag cards select the tag/folder/view (PaneLayout.ItemSelection)
      // The Home pane is the rightmost main column, so it is naturally replaced.
      void runHomeCard(application, card)
    },
    [application],
  )

  const openHomeNoteInEditor = useCallback(
    (note: SNNote) => {
      void openHomeNote(application, note)
      presentPane(AppPaneId.Editor)
    },
    [application, presentPane],
  )

  const renderBody = () => {
    if (isEditing) {
      return (
        <HomeCustomizeEditor
          application={application}
          config={config}
          onChange={updateConfig}
          onDone={() => {
            // Prune any cards / home note whose target vanished while editing.
            const exists = (uuid: string) => application.items.findItem(uuid) !== undefined
            updateConfig(pruneMissingTargets(config, exists))
            setIsEditing(false)
          }}
        />
      )
    }

    if (config.mode === 'note') {
      if (!homeNote) {
        return (
          <div className="border-border bg-default text-passive-1 rounded-md border px-4 py-8 text-center text-sm">
            {t('homeMissingNote')}
          </div>
        )
      }
      const text = homeNote.text || ''
      return (
        <article className="border-border bg-default rounded-md border p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h1 className="text-text truncate text-xl font-bold" dir="auto">
              {homeNote.title || t('recentNotesUntitled')}
            </h1>
            <button
              className="bg-info text-info-contrast flex flex-shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-sm font-semibold hover:brightness-125"
              onClick={() => openHomeNoteInEditor(homeNote)}
            >
              <Icon type="pencil" size="small" />
              {t('homeOpenEditor')}
            </button>
          </div>
          {text.trim().length === 0 ? (
            <div className="text-passive-1 text-sm">{t('homeEmptyNote')}</div>
          ) : (
            <pre className="text-text font-sans text-sm break-words whitespace-pre-wrap" dir="auto">
              {text}
            </pre>
          )}
        </article>
      )
    }

    if (config.mode === 'cards') {
      if (config.cards.length === 0) {
        return (
          <div className="border-border bg-default text-passive-1 rounded-md border px-4 py-8 text-center text-sm">
            {t('homeEmptyCards')}
          </div>
        )
      }
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {config.cards.map((card) => (
            <HomeCardTile key={card.id} application={application} card={card} onActivate={activateCard} />
          ))}
        </div>
      )
    }

    // default mode
    return (
      <div className="border-border bg-default flex flex-col items-center justify-center rounded-md border px-4 py-16 text-center">
        {showBranding && <BrandMark size={48} className="mb-3" />}
        <h1 className="text-text text-lg font-bold">{t('homeWelcome')}</h1>
        <p className="text-passive-1 mt-1 max-w-md text-sm">{t('homeWelcomeHelp')}</p>
        <button
          className="bg-info text-info-contrast mt-4 rounded px-4 py-2 text-sm font-semibold hover:brightness-125"
          onClick={() => setIsEditing(true)}
        >
          {t('homeCustomize')}
        </button>
      </div>
    )
  }

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-s')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="window" className="text-info flex-shrink-0" />
          <span className="text-base font-bold">{t('home')}</span>
        </div>
        <div className="flex items-center gap-1">
          {!isEditing && (
            <button
              className="hover:bg-default flex items-center gap-1.5 rounded px-2 py-1 text-sm"
              onClick={() => setIsEditing(true)}
              title={t('homeCustomize')}
            >
              <Icon type="tune" size="small" />
              {t('homeCustomizeAction')}
            </button>
          )}
          <button
            className="hover:bg-default rounded p-1"
            onClick={() => application.paneController.closeViewTab(AppPaneId.Home)}
            aria-label={t('homeClose')}
            title={t('homeClose')}
          >
            <Icon type="close" />
          </button>
        </div>
      </div>

      <div className="flex-grow overflow-y-auto p-4">{renderBody()}</div>
      {children}
    </div>
  )
})

HomeView.displayName = 'HomeView'

export default observer(HomeView)
