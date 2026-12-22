import { useExplorerShortcuts } from '../NotesExplorer/useExplorerShortcuts'
import { useEditorBehavior } from '@/View/editorBehavior'
import { PANEL_NAME_NAVIGATION, PANEL_NAME_NOTES } from '@/Constants/Constants'
import { ElementIds } from '@/Constants/ElementIDs'
import useIsTabletOrMobileScreen from '@/Hooks/useIsTabletOrMobileScreen'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import ComponentErrorBoundary from '@/Components/ComponentErrorBoundary/ComponentErrorBoundary'
import { useRecoveryCopy } from '@/Components/ComponentErrorBoundary/recoveryCopy'
import { ToastType } from '@standardrednotes/toast'
import { Translation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { ApplicationEvent, classNames, LocalPrefKey, PrefKey } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePrevious } from '../ContentListView/Calendar/usePrevious'
import ContentListView from '../ContentListView/ContentListView'
import PanelResizer, {
  clampPanelWidth,
  PanelResizeType,
  PanelSide,
  ResizeFinishCallback,
} from '../PanelResizer/PanelResizer'
import { NAVIGATION_MINI_RAIL_WIDTH, NAVIGATION_PANE_MINI_PREF_KEY } from '../Tags/navigationMini'
import { navigationPaneStateFrom, SidebarPaneState } from '@/Controllers/PaneController/sidebarPaneState'
import { AppPaneId, AppPaneIdToDivId } from './AppPaneMetadata'
import { useResponsiveAppPane } from './ResponsivePaneProvider'
import Navigation from '../Tags/Navigation'
import { useApplication } from '../ApplicationProvider'
import { animatePaneEntrance, animatePaneExit } from '@/Components/Panes/PaneAnimator'
import { isPanesChangeLeafDismiss, isPanesChangePush } from '@/Controllers/PaneController/panesForLayout'
import { log, LoggingDomain } from '@/Logging'
import { useMediaQuery } from '@/Hooks/useMediaQuery'
import { isInterfaceRTL } from '@/Hooks/useInterfaceRTL'
import EditorPane from '../NoteGroupView/EditorPane'
import PersistentAssistantPane from './PersistentAssistantPane'
import ConstellationView from '../Constellation/ConstellationView'
import DashboardView from '../Dashboard/DashboardView'
import HomeView from '../Home/HomeView'
import RemindersView from '../RemindersAggregate/RemindersView'
import CalendarAggregateView from '../CalendarAggregate/CalendarAggregateView'
import TodoView from '../TodoAggregate/TodoView'
import { TodoChecklistEditorOwnerHost } from '../TodoAggregate/TodoChecklistEditorOwner'
import ResearchView from '../Research/ResearchView'
import BookmarksView from '../Bookmarks/BookmarksView'
import usePreference, { useLocalPreference } from '@/Hooks/usePreference'
import {
  ASSISTANT_PANEL_DEFAULT_WIDTH,
  ASSISTANT_PANEL_MIN_WIDTH,
  clampAssistantPanelWidth,
  dockAssistantPaneToRight,
  maximumAssistantPanelWidth,
} from '@/Controllers/PaneController/assistantPaneLayout'

// The navigation pane's minimum IS the mini icon rail's width — the minimum
// already permitted a 48px column, the rail is what finally renders at it. One
// source for the number (owned by `navigationMini`) instead of two literals that
// can drift apart.
const NAVIGATION_PANEL_MIN_WIDTH = NAVIGATION_MINI_RAIL_WIDTH
const ITEMS_PANEL_MIN_WIDTH = 200
const NAVIGATION_PANEL_DEFAULT_WIDTH = 220
const ITEMS_PANEL_DEFAULT_WIDTH = 400
const ASSISTANT_RESIZE_KEYBOARD_STEP = 24
const ASSISTANT_RESIZE_KEYBOARD_LARGE_STEP = 64

/**
 * A navigation width read back out of storage, re-validated against the pane's
 * own minimum. See `clampPanelWidth`: nothing re-clamped a RESTORED width, so a
 * sub-minimum one (focus mode drives these columns to a literal `0`) could be
 * persisted and then handed straight back to the resizer on the next launch.
 */
const restoredNavigationPanelWidth = (width: number | undefined | null) =>
  clampPanelWidth(width, NAVIGATION_PANEL_MIN_WIDTH, NAVIGATION_PANEL_DEFAULT_WIDTH)

/** As above, for the items (notes list) pane. */
const restoredItemsPanelWidth = (width: number | undefined | null) =>
  clampPanelWidth(width, ITEMS_PANEL_MIN_WIDTH, ITEMS_PANEL_DEFAULT_WIDTH)

const PaneUnavailable = ({ className, region }: { className: string; region: 'navigation' | 'notes' }) => {
  const tRecovery = useRecoveryCopy()
  return (
    <div className={classNames(className, 'text-passive-0 flex items-center justify-center')}>
      {tRecovery(region === 'navigation' ? 'recoveryNavigationUnavailable' : 'recoveryListUnavailable')}
    </div>
  )
}

const PanesSystemComponent = () => {
  const application = useApplication()
  const isTabletOrMobileScreenWrapped = useIsTabletOrMobileScreen()
  const { isTabletOrMobile, isTablet, isMobile } = isTabletOrMobileScreenWrapped
  const { notesPanelEnabled } = useEditorBehavior(application)
  useExplorerShortcuts(application)
  useEffect(() => {
    application.paneController.refreshNotesPresentation()
  }, [application, notesPanelEnabled, isTabletOrMobile])

  const previousIsTabletOrMobileWrapped = usePrevious(isTabletOrMobileScreenWrapped)

  const paneController = useResponsiveAppPane()
  const previousPaneController = usePrevious(paneController)
  const [renderPanes, setRenderPanes] = useState<AppPaneId[]>([])
  const [panesPendingEntrance, setPanesPendingEntrance] = useState<AppPaneId[]>([])
  const [panesPendingExit, setPanesPendingExit] = useState<AppPaneId[]>([])

  const [navigationPanelWidth, setNavigationPanelWidth] = useState<number>(
    restoredNavigationPanelWidth(application.getPreference(PrefKey.TagsPanelWidth, NAVIGATION_PANEL_DEFAULT_WIDTH)),
  )
  const [navigationRef, setNavigationRef] = useState<HTMLDivElement | null>(null)

  /**
   * Standard Red Notes: which of collapsed / mini / expanded the Navigation
   * sidebar is in. Derived HERE because this is the component that sizes its grid
   * column, and derived with the SAME pure function the pane controller derives
   * `PaneController.navigationPaneState` with — one rule, not two. So the
   * established invariants hold at the width too: collapsed wins over mini, mini
   * is suppressed below the desktop breakpoint, and only a literal `true` is mini.
   *
   * Why not read `paneController.navigationPaneState` directly. That getter reads
   * `PaneController.navigationPaneMini`, which is a plain preference MIRROR and
   * deliberately not a mobx observable — its own comment says so, and points React
   * consumers at `useLocalPreference` instead. An `observer` reading the getter
   * would therefore NOT re-render when the switch is flipped, and the column would
   * keep whatever width it already had: a 220px column of centred glyphs, which is
   * precisely the defect being fixed. `useLocalPreference` re-renders on the same
   * `LocalPreferencesChanged` event that refreshes that mirror, and it is what
   * `Navigation.tsx` — the thing that actually draws the rail — already reads, so
   * the column and its contents cannot disagree about which mode is on.
   */
  const [navigationPaneCollapsedPreference] = useLocalPreference(LocalPrefKey.NavigationPaneCollapsed)
  const [navigationPaneMiniPreference] = useLocalPreference(NAVIGATION_PANE_MINI_PREF_KEY)
  const navigationPaneState = navigationPaneStateFrom({
    collapsedPreference: navigationPaneCollapsedPreference,
    miniPreference: navigationPaneMiniPreference,
    isTabletOrMobile,
  })
  const isNavigationMini = navigationPaneState === SidebarPaneState.Mini

  /**
   * The width the Navigation column is ACTUALLY rendered at, and the only value
   * any site describing that column may read — so nothing can report 48 while the
   * grid renders 220, or the reverse.
   *
   * `navigationPanelWidth` stays the user's stored EXPANDED width and is left
   * untouched by mini: turning mini off gives back exactly the column they had,
   * and `PrefKey.TagsPanelWidth` is never overwritten with 48.
   */
  const renderedNavigationPanelWidth = isNavigationMini ? NAVIGATION_MINI_RAIL_WIDTH : navigationPanelWidth

  const [itemsPanelWidth, setItemsPanelWidth] = useState<number>(
    restoredItemsPanelWidth(application.getPreference(PrefKey.NotesPanelWidth, ITEMS_PANEL_DEFAULT_WIDTH)),
  )
  const [listRef, setListRef] = useState<HTMLDivElement | null>(null)

  const occupiedAssistantSidePaneWidth =
    (paneController.panes.includes(AppPaneId.Navigation) ? renderedNavigationPanelWidth : 0) +
    (paneController.panes.includes(AppPaneId.Items) ? itemsPanelWidth : 0)

  const [assistantPanelWidth, setAssistantPanelWidth] = useState<number>(
    clampAssistantPanelWidth(
      application.getPreference(PrefKey.AssistantPanelWidth, ASSISTANT_PANEL_DEFAULT_WIDTH),
      window.innerWidth,
      occupiedAssistantSidePaneWidth,
    ),
  )
  const assistantResizeCleanupRef = useRef<(() => void) | null>(null)

  const persistAssistantPanelWidth = useCallback(
    (width: number) => {
      void application.setPreference(PrefKey.AssistantPanelWidth, width).catch((error) => {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:panelControlsAssistantSaveFailed'),
        }))
      })
    },
    [application],
  )

  const startAssistantResize = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      assistantResizeCleanupRef.current?.()
      const startX = event.clientX
      const sign = isInterfaceRTL() ? -1 : 1
      const startWidth = assistantPanelWidth
      let latest = startWidth
      let cleaned = false

      const cleanup = (persist: boolean) => {
        if (cleaned) {
          return
        }
        cleaned = true
        document.removeEventListener('pointermove', onMove)
        document.removeEventListener('pointerup', onUp)
        document.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('blur', onCancel)
        document.body.classList.remove('select-none', 'cursor-col-resize')
        assistantResizeCleanupRef.current = null
        if (persist) {
          persistAssistantPanelWidth(latest)
        }
      }

      const onMove = (moveEvent: PointerEvent) => {
        try {
          const delta = (startX - moveEvent.clientX) * sign
          latest = clampAssistantPanelWidth(startWidth + delta, window.innerWidth, occupiedAssistantSidePaneWidth)
          setAssistantPanelWidth(latest)
        } catch (error) {
          console.error('Assistant panel resize failed', error)
          cleanup(false)
        }
      }

      const onUp = () => {
        cleanup(true)
      }

      const onCancel = () => cleanup(true)

      document.body.classList.add('select-none', 'cursor-col-resize')
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onCancel)
      window.addEventListener('blur', onCancel)
      assistantResizeCleanupRef.current = () => cleanup(false)
    },
    [assistantPanelWidth, occupiedAssistantSidePaneWidth, persistAssistantPanelWidth],
  )

  useEffect(
    () => () => {
      assistantResizeCleanupRef.current?.()
    },
    [],
  )

  useEffect(() => {
    const clampToViewport = () => {
      setAssistantPanelWidth((current) =>
        clampAssistantPanelWidth(current, window.innerWidth, occupiedAssistantSidePaneWidth),
      )
    }
    clampToViewport()
    window.addEventListener('resize', clampToViewport)
    return () => window.removeEventListener('resize', clampToViewport)
  }, [occupiedAssistantSidePaneWidth])

  const onAssistantResizeKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const maximumWidth = maximumAssistantPanelWidth(window.innerWidth, occupiedAssistantSidePaneWidth)
      const step = event.shiftKey ? ASSISTANT_RESIZE_KEYBOARD_LARGE_STEP : ASSISTANT_RESIZE_KEYBOARD_STEP
      let nextWidth: number | undefined

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const grows = (event.key === 'ArrowLeft') !== isInterfaceRTL()
        nextWidth = assistantPanelWidth + (grows ? step : -step)
      } else if (event.key === 'Home') {
        nextWidth = ASSISTANT_PANEL_MIN_WIDTH
      } else if (event.key === 'End') {
        nextWidth = maximumWidth
      }

      if (nextWidth === undefined) {
        return
      }

      event.preventDefault()
      const clampedWidth = clampAssistantPanelWidth(nextWidth, window.innerWidth, occupiedAssistantSidePaneWidth)
      setAssistantPanelWidth(clampedWidth)
      persistAssistantPanelWidth(clampedWidth)
    },
    [assistantPanelWidth, occupiedAssistantSidePaneWidth, persistAssistantPanelWidth],
  )

  const showPanelResizers = !isTabletOrMobile

  /**
   * The Navigation resizer is NOT rendered while the sidebar is a rail.
   *
   * The rail has exactly ONE width — 48px is what the mode is — so a drag handle
   * on it cannot change the rendered column. Left mounted it would be worse than
   * merely useless: `widthEventCallback` would move `navigationPanelWidth` while
   * the column stayed at 48 (a control that visibly does nothing), and the
   * `mouseup` would publish a panel-resize event that `Navigation.tsx` persists to
   * `PrefKey.TagsPanelWidth` — silently destroying the expanded width the user
   * gets back when they turn mini off. Its double-click collapse and "Expand
   * panel" chevron would be inert for the same reason: `expandPanel` sets a width
   * that mini then overrides.
   *
   * The two alternatives were considered and rejected. Clamping the drag minimum
   * to the rail width is today's behaviour and is exactly the inert-handle case
   * above. Letting a drag EXIT mini cannot be hooked honestly: the only per-move
   * signal `PanelResizer` offers is `widthEventCallback`, which also fires with no
   * user gesture at all — the deferred initial clamp on `window.load`, and every
   * `props.width` change — so mini would switch itself off during a page load.
   *
   * Nothing is stranded by this. Mini is turned on from the "Mini Tags Panel"
   * switch in the Quick Settings menu and from Preferences → Appearance, both
   * outside the sidebar and unaffected by its width, so it is turned off from
   * exactly where it was turned on; and "Show Tags Panel" plus its keyboard
   * shortcut still collapse the pane entirely.
   */
  const showNavigationPanelResizer = showPanelResizers && !isNavigationMini

  const constellationPosition = usePreference(PrefKey.ConstellationPosition)

  const orderPanesForConstellation = (list: AppPaneId[]): AppPaneId[] => {
    if (isMobile || !list.includes(AppPaneId.Constellation)) {
      return list
    }
    const others = list.filter((pane) => pane !== AppPaneId.Constellation)
    const ordered =
      constellationPosition === 'left' ? [AppPaneId.Constellation, ...others] : [...others, AppPaneId.Constellation]
    return dockAssistantPaneToRight(ordered, list.includes(AppPaneId.Assistant))
  }

  const [_editorRef, setEditorRef] = useState<HTMLDivElement | null>(null)

  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const animationsSupported = isMobile && !prefersReducedMotion

  useEffect(() => {
    if (!animationsSupported) {
      return
    }

    const panes = paneController.panes
    const previousPanes = previousPaneController?.panes
    if (!previousPanes) {
      setPanesPendingEntrance([])
      return
    }

    const isPush = isPanesChangePush(previousPanes, panes)
    if (isPush) {
      setPanesPendingEntrance([panes[panes.length - 1]])
    }
  }, [paneController.panes, previousPaneController?.panes, animationsSupported])

  useEffect(() => {
    if (!animationsSupported) {
      return
    }

    const panes = paneController.panes
    const previousPanes = previousPaneController?.panes
    if (!previousPanes) {
      setPanesPendingExit([])
      return
    }

    const isExit = isPanesChangeLeafDismiss(previousPanes, panes)
    if (isExit) {
      setPanesPendingExit([previousPanes[previousPanes.length - 1]])
    }
  }, [paneController.panes, previousPaneController?.panes, animationsSupported])

  useEffect(() => {
    setRenderPanes(paneController.panes)
  }, [paneController.panes])

  useEffect(() => {
    if (!panesPendingEntrance || panesPendingEntrance?.length === 0) {
      return
    }

    if (panesPendingEntrance.length > 1) {
      console.warn('More than one pane pending entrance. This is not supported.')
      return
    }

    void animatePaneEntrance(AppPaneIdToDivId[panesPendingEntrance[0]]).then(() => {
      setPanesPendingEntrance([])
    })
  }, [panesPendingEntrance])

  useEffect(() => {
    if (!panesPendingExit || panesPendingExit?.length === 0) {
      return
    }

    if (panesPendingExit.length > 1) {
      console.warn('More than one pane pending exit. This is not supported.')
      return
    }

    void animatePaneExit(AppPaneIdToDivId[panesPendingExit[0]]).then(() => {
      setPanesPendingExit([])
    })
  }, [panesPendingExit])

  useEffect(() => {
    const removeObserver = application.addEventObserver(async () => {
      const width = application.getPreference(PrefKey.TagsPanelWidth, NAVIGATION_PANEL_DEFAULT_WIDTH)
      setNavigationPanelWidth(restoredNavigationPanelWidth(width))
    }, ApplicationEvent.PreferencesChanged)

    return () => {
      removeObserver()
    }
  }, [application])

  const navigationPanelResizeWidthChangeCallback = useCallback((width: number) => {
    setNavigationPanelWidth(width)
  }, [])

  const itemsPanelResizeWidthChangeCallback = useCallback((width: number) => {
    setItemsPanelWidth(width)
  }, [])

  // The ONLY read-side entry point for a persisted items width (the per-tag
  // override, else PrefKey.NotesPanelWidth) — so it is where a restored width is
  // re-clamped. The live resize callbacks above deliberately are NOT clamped:
  // `setWidth` has already applied the floor appropriate to the current state,
  // and re-flooring at the minimum here would make an explicit collapse to the
  // sliver impossible.
  const handleInitialItemsListPanelWidthLoad = useCallback((width: number) => {
    setItemsPanelWidth(restoredItemsPanelWidth(width))
  }, [])

  const navigationPanelResizeFinishCallback: ResizeFinishCallback = useCallback(
    (width, _lastLeft, _isMaxWidth, isCollapsed) => {
      application.publishPanelDidResizeEvent(PANEL_NAME_NAVIGATION, width, isCollapsed)
    },
    [application],
  )

  const itemsPanelResizeFinishCallback: ResizeFinishCallback = useCallback(
    (width, _lastLeft, _isMaxWidth, isCollapsed) => {
      application.publishPanelDidResizeEvent(PANEL_NAME_NOTES, width, isCollapsed)
    },
    [application],
  )

  useEffect(() => {
    if (isTablet && !previousIsTabletOrMobileWrapped?.isTablet) {
      if (paneController.selectedPane !== AppPaneId.Navigation) {
        paneController.removePane(AppPaneId.Navigation)
      }
    } else if (
      !isTablet &&
      previousIsTabletOrMobileWrapped?.isTablet &&
      !paneController.panes.includes(AppPaneId.Navigation)
    ) {
      paneController.insertPaneAtIndex(AppPaneId.Navigation, 0)
    }
  }, [isTablet, paneController, previousIsTabletOrMobileWrapped])

  const computeStylesForContainer = (): React.CSSProperties => {
    const panes = paneController.panes
    const hasAssistant = panes.includes(AppPaneId.Assistant)
    const hasConstellation = panes.includes(AppPaneId.Constellation)
    const hasDashboard =
      panes.includes(AppPaneId.Dashboard) ||
      panes.includes(AppPaneId.Home) ||
      panes.includes(AppPaneId.Reminders) ||
      panes.includes(AppPaneId.Calendar) ||
      panes.includes(AppPaneId.Todos) ||
      panes.includes(AppPaneId.Research) ||
      panes.includes(AppPaneId.Bookmarks)

    if (isMobile) {
      return {}
    }

    const columnFor = (pane: AppPaneId) => {
      if (pane === AppPaneId.Assistant) {
        return `${assistantPanelWidth}px`
      }
      if (pane === AppPaneId.Navigation) {
        return `${renderedNavigationPanelWidth}px`
      }
      if (pane === AppPaneId.Items) {
        return `${itemsPanelWidth}px`
      }
      return 'minmax(0, 1fr)'
    }

    // Constellation docked to the bottom: it spans all columns in a second row
    // (placed explicitly per-pane), so the columns only describe the other panes.
    if (hasConstellation && constellationPosition === 'bottom') {
      const columns = panes.filter((pane) => pane !== AppPaneId.Constellation).map(columnFor)
      return { gridTemplateColumns: columns.join(' '), gridTemplateRows: '1fr minmax(0, 40vh)' }
    }

    if (hasAssistant || hasConstellation || hasDashboard) {
      // Render fixed-width side panes (navigation/items/assistant) at their set
      // widths, and let the editor / constellation graph / dashboard share the rest.
      const columns = orderPanesForConstellation(panes).map(columnFor)
      return { gridTemplateColumns: columns.join(' ') }
    }

    const numPanes = panes.length

    switch (numPanes) {
      case 1: {
        return {
          gridTemplateColumns: 'auto',
        }
      }
      case 2: {
        if (paneController.focusModeEnabled) {
          return {
            gridTemplateColumns: '0 1fr',
          }
        }
        if (isTablet) {
          return {
            gridTemplateColumns: '1fr 2fr',
          }
        } else {
          if (panes[0] === AppPaneId.Navigation) {
            return {
              gridTemplateColumns: `${renderedNavigationPanelWidth}px auto`,
            }
          } else {
            return {
              gridTemplateColumns: `${itemsPanelWidth}px auto`,
            }
          }
        }
      }
      case 3: {
        if (paneController.focusModeEnabled) {
          return {
            gridTemplateColumns: '0 0 1fr',
          }
        }
        return {
          gridTemplateColumns: `${renderedNavigationPanelWidth}px ${itemsPanelWidth}px 2fr`,
        }
      }
      default:
        return {}
    }
  }

  const computeClassesForPane = (_paneId: AppPaneId, isPendingEntrance: boolean, index: number): string => {
    const common = `app-pane app-pane-${index + 1} h-full content`

    if (isMobile) {
      return `absolute top-0 left-0 w-full flex flex-col ${common} ${
        isPendingEntrance ? 'translate-x-full rtl:-translate-x-full' : 'translate-x-0 '
      }`
    } else {
      return `flex flex-col relative overflow-hidden ${common}`
    }
  }

  const computeClassesForContainer = (): string => {
    if (isMobile) {
      return 'w-full'
    }

    return 'grid'
  }

  const renderPanesWithPendingExit = orderPanesForConstellation([...renderPanes, ...panesPendingExit])
  const assistantPaneVisible = renderPanesWithPendingExit.includes(AppPaneId.Assistant)
  // Keep one keyed Assistant host in the child list after it has first opened.
  // When a desktop dismissal or mobile layout replacement omits Assistant, the
  // retained host moves to the end and hides instead of unmounting active work.
  // PersistentAssistantPane itself avoids creating AssistantView before first use.
  const renderPanesWithRetainedAssistant = assistantPaneVisible
    ? renderPanesWithPendingExit
    : [...renderPanesWithPendingExit, AppPaneId.Assistant]

  log(LoggingDomain.Panes, 'Rendering panes', renderPanesWithPendingExit)

  return (
    <div id="app" className={`app ${computeClassesForContainer()}`} style={{ ...computeStylesForContainer() }}>
      <TodoChecklistEditorOwnerHost application={application} />
      {renderPanesWithRetainedAssistant.map((pane, index) => {
        const isPendingEntrance = panesPendingEntrance?.includes(pane)

        const constellationBottomPlacement =
          pane === AppPaneId.Constellation && constellationPosition === 'bottom' && !isMobile
            ? '[grid-column:1/-1] [grid-row:2]'
            : ''
        const className = classNames(
          computeClassesForPane(pane, isPendingEntrance ?? false, index),
          constellationBottomPlacement,
        )

        if (pane === AppPaneId.Navigation) {
          return (
            <ComponentErrorBoundary
              key="navigation-pane"
              region="navigation"
              fallback={() => <PaneUnavailable className={className} region="navigation" />}
            >
              <Navigation
                id={ElementIds.NavigationColumn}
                ref={setNavigationRef}
                className={classNames(className, isTabletOrMobile ? 'w-full' : '')}
                application={application}
              >
                {showNavigationPanelResizer && navigationRef && (
                  <PanelResizer
                    collapsable={true}
                    defaultWidth={navigationPanelWidth}
                    hoverable={true}
                    left={0}
                    minWidth={NAVIGATION_PANEL_MIN_WIDTH}
                    modifyElementWidth={false}
                    panel={navigationRef}
                    resizeFinishCallback={navigationPanelResizeFinishCallback}
                    side={PanelSide.InlineEnd}
                    type={PanelResizeType.WidthOnly}
                    width={navigationPanelWidth}
                    widthEventCallback={navigationPanelResizeWidthChangeCallback}
                  />
                )}
              </Navigation>
            </ComponentErrorBoundary>
          )
        } else if (pane === AppPaneId.Items) {
          if (!application.paneController.notesPanelEnabled) {
            return null
          }
          return (
            <ComponentErrorBoundary
              key="content-list-view"
              region="notes"
              fallback={() => <PaneUnavailable className={className} region="notes" />}
            >
              <ContentListView
                id={ElementIds.ItemsColumn}
                className={className}
                ref={setListRef}
                application={application}
                onPanelWidthLoad={handleInitialItemsListPanelWidthLoad}
              >
                {showPanelResizers && listRef && (
                  <PanelResizer
                    collapsable={true}
                    defaultWidth={ITEMS_PANEL_DEFAULT_WIDTH}
                    hoverable={true}
                    left={0}
                    minWidth={ITEMS_PANEL_MIN_WIDTH}
                    modifyElementWidth={false}
                    panel={listRef}
                    resizeFinishCallback={itemsPanelResizeFinishCallback}
                    side={PanelSide.InlineEnd}
                    type={PanelResizeType.WidthOnly}
                    width={itemsPanelWidth}
                    widthEventCallback={itemsPanelResizeWidthChangeCallback}
                  />
                )}
              </ContentListView>
            </ComponentErrorBoundary>
          )
        } else if (pane === AppPaneId.Editor) {
          return (
            <ErrorBoundary key="editor-pane" region="editor">
              <EditorPane
                id={ElementIds.EditorColumn}
                ref={setEditorRef}
                className={className}
                application={application}
              />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Assistant) {
          return (
            <ErrorBoundary key="assistant-pane" region="assistant">
              <PersistentAssistantPane visible={assistantPaneVisible} className={className} application={application}>
                {showPanelResizers && (
                  <Translation ns="settings">
                    {(t) => {
                      const label = t('panelControlsAssistantResize')
                      return (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={label}
                          title={label}
                          aria-valuemin={ASSISTANT_PANEL_MIN_WIDTH}
                          aria-valuemax={maximumAssistantPanelWidth(window.innerWidth, occupiedAssistantSidePaneWidth)}
                          aria-valuenow={assistantPanelWidth}
                          tabIndex={0}
                          onPointerDown={startAssistantResize}
                          onKeyDown={onAssistantResizeKeyDown}
                          className="z-panel-resizer absolute start-0 top-0 hidden h-full w-[7px] cursor-col-resize touch-none bg-[color:var(--panel-resizer-background-color)] opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none md:block"
                        />
                      )
                    }}
                  </Translation>
                )}
              </PersistentAssistantPane>
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Constellation) {
          return (
            <ErrorBoundary key="constellation-pane" region="constellation">
              <ConstellationView id={ElementIds.ConstellationColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Dashboard) {
          return (
            <ErrorBoundary key="dashboard-pane" region="dashboard">
              <DashboardView id={ElementIds.DashboardColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Home) {
          return (
            <ErrorBoundary key="home-pane" region="home">
              <HomeView id={ElementIds.HomeColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Reminders) {
          return (
            <ErrorBoundary key="reminders-pane" region="reminders">
              <RemindersView id={ElementIds.RemindersColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Calendar) {
          return (
            <ErrorBoundary key="calendar-aggregate-pane" region="calendar">
              <CalendarAggregateView id={ElementIds.CalendarColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Todos) {
          return (
            <ErrorBoundary key="todos-pane" region="todos">
              <TodoView id={ElementIds.TodosColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Research) {
          return (
            <ErrorBoundary key="research-pane" region="research">
              <ResearchView id={ElementIds.ResearchColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        } else if (pane === AppPaneId.Bookmarks) {
          return (
            <ErrorBoundary key="bookmarks-pane" region="bookmarks">
              <BookmarksView id={ElementIds.BookmarksColumn} className={className} application={application} />
            </ErrorBoundary>
          )
        }
      })}
    </div>
  )
}

export default observer(PanesSystemComponent)
