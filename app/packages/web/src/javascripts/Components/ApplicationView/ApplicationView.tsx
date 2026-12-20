import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { loadDeploymentBranding, setNativeBrandingServer } from '@/Branding/DeploymentBranding'
import { getPlatformString } from '@/Utils'
import {
  ApplicationEvent,
  Challenge,
  ChallengeReason,
  SessionStrings,
  WebAppEvent,
  PrefKey,
  PrefDefaults,
  LocalPrefKey,
  LocalPrefDefaults,
  ContentType,
} from '@standardrednotes/snjs'
import { applyEditorFont } from '@/Utils/editorFont'
import { achievements, METRICS } from '@/Achievements'
import { startAppUsageTimeTracking } from '@/Services/AppUsageTime/AppUsageTimeTracker'
import {
  handleCustomThemeApplicationEvent,
  removeCustomThemeOverride,
} from '@/Components/Preferences/Panes/Appearance/CustomThemes/CustomThemeManager'
import {
  alertDialog,
  confirmDialog,
  isIOS,
  OPEN_PREFERENCES_COMMAND,
  RootQueryParam,
  RouteType,
} from '@standardrednotes/ui-services'
import InviteLanding from '../AccountMenu/InviteLanding'
import { WebApplication } from '@/Application/WebApplication'
import Footer from '@/Components/Footer/Footer'
import SessionsModal from '@/Components/SessionsModal/SessionsModal'
import ChallengeModal from '@/Components/ChallengeModal/ChallengeModal'
import NotesContextMenu from '@/Components/NotesContextMenu/NotesContextMenu'
import PurchaseFlowWrapper from '@/Components/PurchaseFlow/PurchaseFlowWrapper'
import { FunctionComponent, useCallback, useEffect, useMemo, useState, Suspense, useRef } from 'react'
import { useActiveInterfaceLanguage } from '@/Internationalization/useInterfaceLanguage'
import i18n from 'i18next'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import SyncTroubleshooting from '@/Components/Preferences/Panes/Sync/SyncTroubleshooting'
import { lazyWithRetry } from '@/Utils/lazyWithRetry'
import ComponentErrorBoundary from '@/Components/ComponentErrorBoundary/ComponentErrorBoundary'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import RevisionHistoryModal from '@/Components/RevisionHistoryModal/RevisionHistoryModal'
import ConfirmSignoutContainer from '@/Components/ConfirmSignoutModal/ConfirmSignoutModal'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { LocalizedToastContainer } from './LocalizedToastContainer'
import {
  estimateStorage,
  formatBytes,
  maybeNotifyStorageCapExceeded,
  requestPersistentStorage,
} from '@/Utils/StorageQuota'
import { reportStorageEstimate, watchStoragePressure } from '@/Utils/LocalStorageHealth'
import { log, LoggingDomain } from '@/Logging'
import FilePreviewModalWrapper from '@/Components/FilePreview/FilePreviewModal'
import FileContextMenuWrapper from '@/Components/FileContextMenu/FileContextMenu'
import PermissionsModalWrapper from '@/Components/PermissionsModal/PermissionsModalWrapper'
import TagContextMenuWrapper from '@/Components/Tags/TagContextMenuWrapper'
import FolderContextMenuWrapper from '@/Components/Tags/FolderContextMenuWrapper'
import FileDragNDropProvider from '../FileDragNDropProvider'
import ResponsivePaneProvider from '../Panes/ResponsivePaneProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import ConfirmDeleteAccountContainer from '@/Components/ConfirmDeleteAccountModal/ConfirmDeleteAccountModal'
import ApplicationProvider from '../ApplicationProvider'
import { useUiScale } from '@/View/uiScale'
import KeyboardServiceProvider from '../KeyboardServiceProvider'
import PanesSystemComponent from '../Panes/PanesSystemComponent'
import LinkingControllerProvider from '@/Controllers/LinkingControllerProvider'
import ImportModal from '../ImportModal/ImportModal'
import ExportModal from '../ExportModal/ExportModal'
import IosKeyboardClose from '../IosKeyboardClose/IosKeyboardClose'
import EditorWidthSelectionModalWrapper from '../EditorWidthSelectionModal/EditorWidthSelectionModal'
import { ProtectionEvent } from '@standardrednotes/services'
import KeyboardShortcutsModal from '../KeyboardShortcutsHelpModal/KeyboardShortcutsHelpModal'
import CommandPalette from '../CommandPalette/CommandPalette'
import SuperExportModal from '../NotesOptions/SuperExportModal'
import { useClientHealth } from '@/Services/SyncTransport/ClientHealth'
import { useConflictWarnings } from '@/Hooks/useConflictWarnings'
import { useUnsavedChangesWarning } from '@/Hooks/useUnsavedChangesWarning'
import { usePreferenceSyncToast } from '@/Hooks/usePreferenceSyncToast'
import { useNativeTooltips } from '@/Components/StyledTooltip/useNativeTooltips'
import { useReminderChecker } from '@/Reminders/useReminderChecker'
import { useDiaryScheduler } from '@/Diary/useDiaryScheduler'
import RemindersButton from '@/Reminders/RemindersButton'
import FloatingNarrationPlayer from '../Narration/FloatingNarrationPlayer'
import AppLockPasskeyScreen from './AppLockPasskeyScreen'
import { isAppLockPasskeyRegistered } from '@/AppLockPasskey/appLockPasskeyService'
import { addChallengeToList, removeChallengeFromList } from './challengeList'
import { installNativeNotePrinting } from '../NoteView/Print/PrintNote'
import { resolveNativePrintOptions } from './nativePrintOptions'

type Props = {
  application: WebApplication
  mainApplicationGroup: WebApplicationGroup
}

const LazyLoadedClipperView = lazyWithRetry(() => import('../ClipperView/ClipperView'))
const LazyLoadedAssistantView = lazyWithRetry(() => import('../Assistant/AssistantView'))
const LazyLoadedConstellationView = lazyWithRetry(() => import('../Constellation/ConstellationView'))

const LazyViewLoadingFallback = <SkeletonList className="p-4" rowClassName="even:w-4/5" />

/**
 * Identifies the "your session became invalid, please re-enter your email and
 * password" challenge that snjs pops whenever an authenticated request gets a
 * 401/498 that isn't a clean server-side revoke. It is a `Custom` challenge
 * whose heading is the (stable) session-recovery copy. We special-case it so
 * that, once the user dismisses it, we stop letting it re-pop on every failed
 * sync and instead surface a clickable "Login needed" footer status.
 */
const isSessionReauthChallenge = (challenge: Challenge): boolean =>
  challenge.reason === ChallengeReason.Custom && challenge.heading === SessionStrings.EnterEmailAndPassword

/**
 * Standard Red Notes (achievements): record the "account age in years" metric on
 * launch. There is no account-creation date on the client User object, so we use
 * the oldest item's creation date as the account-age anchor (the same signal the
 * statistics/dashboard derive age from). Web-local + fire-and-forget.
 */
const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365
const recordAccountAgeAchievement = (application: WebApplication): void => {
  // This scans EVERY note (O(n)) to find the oldest creation date. Running it
  // inline during onAppLaunch would block the most latency-sensitive moment of
  // startup — and that cost grows with the note count. It is a fire-and-forget
  // achievement metric with no UI dependency, so defer it to browser idle time
  // (with a setTimeout fallback) to keep launch off the main-thread hot path.
  const run = () => {
    try {
      const items = application.items.getItems(ContentType.TYPES.Note)
      let oldest = Number.POSITIVE_INFINITY
      for (const item of items) {
        const created = item.created_at?.getTime?.()
        if (typeof created === 'number' && created > 0 && created < oldest) {
          oldest = created
        }
      }
      if (!Number.isFinite(oldest)) {
        return
      }
      const years = Math.floor((Date.now() - oldest) / MS_PER_YEAR)
      if (years > 0) {
        achievements.setAtLeast(METRICS.accountAgeYears, years)
      }
    } catch {
      // Fire-and-forget.
    }
  }

  const ric = (window as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
    .requestIdleCallback
  if (typeof ric === 'function') {
    ric(run, { timeout: 5000 })
  } else {
    setTimeout(run, 2000)
  }
}

/**
 * Standard Red Notes: large-vault storage robustness. Requests persistent storage
 * (so the browser won't evict our IndexedDB under pressure) and surfaces the quota,
 * warning the user via a toast when usage is a high fraction of quota so they can
 * act before writes start silently failing mid-load. Fully best-effort and
 * feature-detected — any failure is swallowed and never affects launch.
 */
const ensureRobustStorage = async (application: WebApplication): Promise<void> => {
  try {
    await requestPersistentStorage()

    const estimate = await estimateStorage()
    if (estimate) {
      log(
        LoggingDomain.Storage,
        `[StorageQuota] Using ${formatBytes(estimate.usage)} of ${formatBytes(estimate.quota)} ` +
          `(${Math.round(estimate.usedFraction * 100)}%).`,
      )

      reportStorageEstimate(estimate)

      // Standard Red Notes: also check the USER-configured soft cap (Preferences →
      // Storage → Maximum usage; 0 == Unlimited) so the user learns they're over it
      // even without opening the pane. Advisory only (never blocks writes) and at
      // most one toast per session.
      const userCapBytes = application.getPreference(
        PrefKey.StorageMaxUsageBytes,
        PrefDefaults[PrefKey.StorageMaxUsageBytes],
      )
      maybeNotifyStorageCapExceeded(estimate, userCapBytes, (usage, limit) => {
        addLocalizedToast({ type: ToastType.Error }, () => {
          const locale = i18n.resolvedLanguage
          return {
            message: i18n.t('settings:storageHealthCapExceeded', {
              usage: formatBytes(usage, locale),
              limit: formatBytes(limit, locale),
            }),
          }
        })
      })
    }
  } catch (error) {
    console.error('[StorageQuota] Robust storage setup failed', error)
  }
}

const ApplicationView: FunctionComponent<Props> = ({ application, mainApplicationGroup }) => {
  const { t } = useTranslation('settings')
  const [showStartupSupport, setShowStartupSupport] = useState(false)
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState(false)
  const closeSyncDiagnostics = useCallback(() => setShowSyncDiagnostics(false), [])
  useUiScale(application)
  const platformString = getPlatformString()
  const [launched, setLaunched] = useState(false)
  useActiveInterfaceLanguage(application, launched)
  useClientHealth(application)
  useEffect(() => {
    if (!window.electronRemoteBridge && !window.ReactNativeWebView) {
      return
    }
    const syncNativeServer = () => {
      const host = application.getHost.execute().getValue()
      if (setNativeBrandingServer(host)) {
        void loadDeploymentBranding()
      }
    }
    if (launched || application.isLaunched()) {
      syncNativeServer()
    }
    return application.addEventObserver(async () => syncNativeServer(), ApplicationEvent.SignedIn)
  }, [application, launched])
  const [inviteForm, setInviteForm] = useState<{ token: string } | 'sign-in'>()
  const signInFromInvite = useCallback(() => {
    application.routeService.removeQueryParameterFromURL(RootQueryParam.Invite)
    setInviteForm('sign-in')
  }, [application])
  const leaveInvite = useCallback(() => {
    application.routeService.removeQueryParameterFromURL(RootQueryParam.Invite)
    setInviteForm(undefined)
  }, [application])
  useEffect(() => (launched ? watchStoragePressure(estimateStorage) : undefined), [launched])
  const [needsUnlock, setNeedsUnlock] = useState(true)
  const [challenges, setChallenges] = useState<Challenge[]>([])
  // Local passkey app-lock gate: when a passkey is registered, the app stays
  // gated (after the existing passcode/biometric unlock) until a successful
  // WebAuthn assertion. This gates LOCAL UI access on this device only; it does
  // not affect the E2E encryption keys.
  const [passkeyUnlockPending, setPasskeyUnlockPending] = useState(false)

  const currentWriteErrorDialog = useRef<Promise<void> | null>(null)
  const currentLoadErrorDialog = useRef<Promise<void> | null>(null)

  // App-wide watcher: warn the user in real time when a new sync conflict
  // (conflicted copy) appears, deep-linking them to Preferences → Conflicts.
  useConflictWarnings(application)

  // App-wide watcher: show a single debounced "Settings saved and synced" toast
  // when the user changes a preference and that change reaches the server.
  usePreferenceSyncToast(application)
  useNativeTooltips()

  useEffect(() => {
    return application.commands.addWithShortcut(
      OPEN_PREFERENCES_COMMAND,
      'General',
      'Open preferences',
      () => application.preferencesController.openPreferences(),
      'tune',
      'settings:commandTitle_global-open-preferences',
    )
  }, [application.commands, application.preferencesController])

  // App-wide guard: prompt the browser's native "Leave site?" confirmation if
  // the user closes/reloads the tab while there are un-synced/dirty changes or a
  // sync/local-save is in progress, preventing data loss. Silent when clean.
  useUnsavedChangesWarning(application)

  // App-wide watcher: periodically scan notes for due reminders and fire a
  // notification + in-app toast (opt-in; nothing fires until the user sets one).
  useReminderChecker(application)

  // App-wide watcher: when Diary mode is enabled, fire a single once-a-day
  // notification (at the configured time) prompting the user to write today's
  // diary entry. Opt-in; nothing fires until the user enables it.
  useDiaryScheduler(application)

  // Standard Red Notes: accumulate active (foreground) usage time and unlock the
  // app-hours achievements. Fire-and-forget; persists across reloads.
  useEffect(() => {
    const stop = startAppUsageTimeTracking()
    return stop
  }, [])

  // Browser-menu Print and Ctrl/Cmd+P must use the same title/body-only
  // snapshot as the in-editor Print action. Install once at the application
  // boundary; persisted fallbacks are projected by note type, and unknown
  // structured/custom formats fail closed instead of printing serialization.
  useEffect(
    () =>
      installNativeNotePrinting(
        () => resolveNativePrintOptions(application),
        (reason) => {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: reason() }))
        },
      ),
    [application],
  )

  useEffect(() => {
    const desktopService = application.desktopManager

    if (desktopService) {
      application.componentManager.setDesktopManager(desktopService)
    }

    application.clientSyncDiagnostics.record('startup-began')
    let active = true
    const supportTimer = setTimeout(() => setShowStartupSupport(true), 12_000)
    application
      .prepareForLaunch({
        receiveChallenge: async (challenge) => {
          // If the user has already dismissed the invalid-session re-login
          // prompt, do NOT keep re-popping it on every subsequent failed sync.
          // Leave this re-auth challenge PENDING (do NOT cancel it): snjs guards
          // re-auth with an internal "challenge presented" flag that stays set
          // while a challenge is unresolved, which suppresses further re-auth
          // attempts AND the failed-sync retries behind them. Cancelling here
          // resets that guard, so the next 401 immediately re-presents → cancel
          // → a ~30ms `/v1/items` 401 storm that breaks the tab. We stash it and
          // settle it only once the user signs in again. The footer surfaces a
          // clickable "Login needed" and openSignIn() lets them re-auth.
          if (isSessionReauthChallenge(challenge) && application.accountMenuController.reloginPromptDismissed) {
            application.accountMenuController.pendingReauthChallenge = challenge
            return
          }
          // Append via a FUNCTIONAL updater (see challengeList.ts) so we derive
          // from the latest state instead of the empty snapshot this once-
          // registered handler closed over — otherwise a second challenge arriving
          // while a first is still open would replace, not stack on, that first
          // (possibly gating unlock/2FA) challenge and could wedge the app.
          setChallenges((prev) => addChallengeToList(prev, challenge))
        },
      })
      .then(() => application.launch())
      .catch((error: unknown) => {
        if (active) {
          application.clientSyncDiagnostics.record('startup-failed', error)
          setShowStartupSupport(true)
        }
        console.error(error)
      })
    return () => {
      active = false
      clearTimeout(supportTimer)
    }
  }, [application])

  const removeChallenge = useCallback((challenge: Challenge) => {
    // Remove via a FUNCTIONAL updater (identity match) so this callback does not
    // depend on `challenges`. A `[challenges]`-based version would be recreated
    // on every add/remove and could dismiss based on a stale snapshot; deriving
    // from `prev` removes only the dismissed challenge and keeps the others.
    setChallenges((prev) => removeChallengeFromList(prev, challenge))
  }, [])

  const onAppStart = useCallback(() => {
    setNeedsUnlock(application.hasPasscode())
  }, [application])

  const handleDemoSignInFromParamsIfApplicable = useCallback(() => {
    const route = application.routeService.getRoute()
    if (route.type !== RouteType.Demo) {
      return
    }

    const token = route.demoParams.token
    if (!token || application.hasAccount()) {
      return
    }

    let status = application.status.addMessage(i18n.t('settings:demoPreparing'))
    const refreshStatus = () => {
      application.status.removeMessage(status)
      status = application.status.addMessage(i18n.t('settings:demoPreparing'))
    }
    i18n.on('languageChanged', refreshStatus)
    void application.user
      .populateSessionFromDemoShareToken(token)
      .then(() => {
        application.hideAccountMenu()
      })
      .catch((error) => {
        console.error('[ApplicationView] Failed to prepare demo session', error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:demoPreparationFailed'),
        }))
      })
      .finally(() => {
        i18n.off('languageChanged', refreshStatus)
        application.status.removeMessage(status)
      })
  }, [application])

  // Engage the local passkey gate iff a passkey is registered on this device.
  // Called whenever the existing local unlock (passcode/biometric/launch) clears,
  // so the passkey assertion is required on each fresh unlock.
  const engagePasskeyGateIfRegistered = useCallback(() => {
    setPasskeyUnlockPending(isAppLockPasskeyRegistered(application))
  }, [application])

  const onAppLaunch = useCallback(() => {
    const launchRoute = application.routeService.getRoute()
    if (launchRoute.type === RouteType.Invite && !application.sessions.getUser()) {
      // Registration can establish an identity before encrypted setup finishes.
      // Keep the form mounted until registration itself settles.
      setInviteForm({ token: launchRoute.inviteParams.token })
    }
    setLaunched(true)
    setNeedsUnlock(false)
    engagePasskeyGateIfRegistered()
    handleDemoSignInFromParamsIfApplicable()
    recordAccountAgeAchievement(application)
    // Standard Red Notes: make IndexedDB robust for large (multi-GB) vaults.
    // Request PERSISTENT storage so the browser won't evict our local DB under
    // storage pressure, then surface quota and warn the user if storage is nearly
    // full so they don't hit silent write failures mid-load. Best-effort + fully
    // feature-detected; never blocks launch.
    void ensureRobustStorage(application)
  }, [application, engagePasskeyGateIfRegistered, handleDemoSignInFromParamsIfApplicable])

  useEffect(() => {
    if (application.isStarted()) {
      onAppStart()
    }

    if (application.isLaunched()) {
      onAppLaunch()
    }

    const removeAppObserver = application.addEventObserver(async (eventName) => {
      try {
        if (eventName === ApplicationEvent.Started) {
          onAppStart()
        } else if (eventName === ApplicationEvent.Launched) {
          onAppLaunch()
        } else if (eventName === ApplicationEvent.LocalDatabaseReadError) {
          if (!currentLoadErrorDialog.current) {
            currentLoadErrorDialog.current = confirmDialog({
              text: () => i18n.t('settings:localDatabaseLoadFailed'),
              confirmButtonText: () => i18n.t('settings:syncTroubleshooting'),
              cancelButtonText: () => i18n.t('common:close'),
            })
              .then((showReport) => {
                if (showReport) {
                  setShowSyncDiagnostics(true)
                }
              })
              .catch(console.error)
              .finally(() => {
                currentLoadErrorDialog.current = null
              })
          }
        } else if (eventName === ApplicationEvent.LocalDatabaseWriteError) {
          if (!currentWriteErrorDialog.current) {
            currentWriteErrorDialog.current = alertDialog({
              text: () => i18n.t('settings:localDatabaseWriteFailed'),
            })
              .then(() => {
                currentWriteErrorDialog.current = null
              })
              .catch(console.error)
          }
        } else if (eventName === ApplicationEvent.SyncTooManyRequests) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: i18n.t('settings:syncRateLimited'),
          }))
        } else if (eventName === ApplicationEvent.SignedIn || eventName === ApplicationEvent.CompletedFullSync) {
          // The session is valid again (the user signed in, or a full sync
          // succeeded after re-auth). Settle the re-auth challenge we left pending
          // so snjs's internal guard resets for the future (safe now — there is no
          // active 401 loop to restart), and clear the "login needed" state so the
          // footer returns to its normal connection status.
          const pendingChallenge = application.accountMenuController.pendingReauthChallenge
          if (pendingChallenge) {
            application.accountMenuController.pendingReauthChallenge = undefined
            application.cancelChallenge(pendingChallenge)
          }
          if (application.accountMenuController.reloginPromptDismissed) {
            application.accountMenuController.setReloginPromptDismissed(false)
          }
        }
      } catch (error) {
        // Never let a throw inside an event handler kill the observer (which
        // would silently stop all subsequent app-lifecycle handling). Log with
        // the event for context and surface a toast so a failed
        // start/launch/challenge step isn't invisible to the user.
        console.error('[ApplicationView] Error handling application event', eventName, error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: i18n.t('settings:applicationEventFailed'),
        }))
      }
    })

    return () => {
      removeAppObserver()
    }
  }, [application, onAppLaunch, onAppStart])

  // Standard Red Notes (achievements): count sync conflicts. The sync layer
  // creates a "conflicted copy" item carrying `conflictOf` whenever a conflict is
  // detected; each such newly-INSERTED note is one conflict. streamItems fires
  // `inserted` once per genuinely new item, so this counts each conflict once.
  useEffect(() => {
    const removeObserver = application.items.streamItems(ContentType.TYPES.Note, ({ inserted }) => {
      let conflicts = 0
      for (const note of inserted) {
        if ((note as { conflictOf?: string }).conflictOf) {
          conflicts += 1
        }
      }
      if (conflicts > 0) {
        achievements.increment(METRICS.syncConflictsTotal, conflicts)
      }
    })
    return () => {
      removeObserver()
    }
  }, [application])

  useEffect(() => {
    const applyFont = () => {
      const customFont = application.getPreference(PrefKey.EditorFontFamily, PrefDefaults[PrefKey.EditorFontFamily])
      const monospace = application.preferences.getLocalValue(
        LocalPrefKey.EditorMonospaceEnabled,
        LocalPrefDefaults[LocalPrefKey.EditorMonospaceEnabled],
      )
      applyEditorFont(customFont, monospace)
    }

    if (application.isLaunched()) {
      applyFont()
    }

    const removeSyncedObserver = application.addEventObserver(async () => {
      applyFont()
    }, ApplicationEvent.PreferencesChanged)

    const removeLaunchObserver = application.addEventObserver(async () => {
      applyFont()
    }, ApplicationEvent.Launched)

    const removeLocalObserver = application.addEventObserver(async () => {
      applyFont()
    }, ApplicationEvent.LocalPreferencesChanged)

    return () => {
      removeSyncedObserver()
      removeLaunchObserver()
      removeLocalObserver()
    }
  }, [application])

  // Keep exactly one account-local custom override alive. Local preference
  // changes are deferred until the base theme link has been appended; sign-out
  // and workspace switches synchronously scrub the previous account's CSS.
  useEffect(() => {
    let reapplyTimer: ReturnType<typeof setTimeout> | undefined
    const scheduleReapply = () => {
      if (reapplyTimer !== undefined) {
        clearTimeout(reapplyTimer)
      }
      reapplyTimer = setTimeout(() => {
        handleCustomThemeApplicationEvent(application.preferences, ApplicationEvent.LocalPreferencesChanged)
        reapplyTimer = undefined
      }, 50)
    }

    if (application.isLaunched()) {
      handleCustomThemeApplicationEvent(application.preferences, ApplicationEvent.Launched)
    }

    const removeLaunchObserver = application.addEventObserver(async () => {
      handleCustomThemeApplicationEvent(application.preferences, ApplicationEvent.Launched)
    }, ApplicationEvent.Launched)

    const removeLocalObserver = application.addEventObserver(async () => {
      scheduleReapply()
    }, ApplicationEvent.LocalPreferencesChanged)

    const removeSignOutObserver = application.addEventObserver(async () => {
      if (reapplyTimer !== undefined) {
        clearTimeout(reapplyTimer)
        reapplyTimer = undefined
      }
      handleCustomThemeApplicationEvent(application.preferences, ApplicationEvent.SignedOut)
    }, ApplicationEvent.SignedOut)

    return () => {
      if (reapplyTimer !== undefined) {
        clearTimeout(reapplyTimer)
      }
      removeLaunchObserver()
      removeLocalObserver()
      removeSignOutObserver()
      removeCustomThemeOverride()
    }
  }, [application])

  useEffect(() => {
    const disposer = application.protections.addEventObserver(async (eventName) => {
      if (eventName === ProtectionEvent.BiometricsSoftLockEngaged) {
        setNeedsUnlock(true)
        // Re-arm the passkey gate so it is required again on the next unlock.
        setPasskeyUnlockPending(isAppLockPasskeyRegistered(application))
      } else if (eventName === ProtectionEvent.BiometricsSoftLockDisengaged) {
        setNeedsUnlock(false)
        engagePasskeyGateIfRegistered()
      }
    })

    return disposer
  }, [application, engagePasskeyGateIfRegistered])

  useEffect(() => {
    const removeObserver = application.addWebEventObserver(async (eventName) => {
      if (eventName === WebAppEvent.WindowDidFocus || eventName === WebAppEvent.WindowDidBlur) {
        if (!(await application.protections.isLocked())) {
          application.sync.sync().catch(console.error)
        }
      }
    })

    return () => {
      removeObserver()
    }
  }, [application])

  // The passkey lock screen shows once the existing local unlock has cleared
  // (passcode/biometric/launch) but the registered passkey assertion is still
  // pending. It is never shown before the existing unlock, so the passcode lock
  // continues to gate first and remains the fallback.
  const showPasskeyLockScreen = useMemo(() => {
    return !needsUnlock && launched && passkeyUnlockPending
  }, [needsUnlock, launched, passkeyUnlockPending])

  const renderAppContents = useMemo(() => {
    return !needsUnlock && launched && !passkeyUnlockPending
  }, [needsUnlock, launched, passkeyUnlockPending])

  const onPasskeyUnlocked = useCallback(() => {
    setPasskeyUnlockPending(false)
  }, [])

  const renderChallenges = useCallback(() => {
    return challenges.map((challenge) => (
      <div className="sk-modal" key={`${challenge.id}${application.ephemeralIdentifier}`}>
        <ChallengeModal
          key={`${challenge.id}${application.ephemeralIdentifier}`}
          application={application}
          mainApplicationGroup={mainApplicationGroup}
          challenge={challenge}
          onDismiss={removeChallenge}
        />
      </div>
    ))
  }, [challenges, mainApplicationGroup, removeChallenge, application])

  const syncDiagnosticsModal = showSyncDiagnostics && (
    <ModalOverlay isOpen close={closeSyncDiagnostics} aria-label={t('syncTroubleshooting')}>
      <Modal
        title={t('syncTroubleshooting')}
        close={closeSyncDiagnostics}
        actions={[{ label: t('common:done'), type: 'cancel', onClick: closeSyncDiagnostics }]}
      >
        <SyncTroubleshooting key={application.identifier} application={application} />
      </Modal>
    </ModalOverlay>
  )

  if (!renderAppContents) {
    return (
      <ApplicationProvider application={application}>
        <AndroidBackHandlerProvider application={application}>
          {renderChallenges()}
          {showPasskeyLockScreen && <AppLockPasskeyScreen application={application} onUnlocked={onPasskeyUnlocked} />}
          {!launched && showStartupSupport && challenges.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p>{t('syncDiagStartupWaiting')}</p>
              <Button onClick={() => setShowSyncDiagnostics(true)}>{t('syncTroubleshooting')}</Button>
            </div>
          )}
          {syncDiagnosticsModal}
        </AndroidBackHandlerProvider>
      </ApplicationProvider>
    )
  }

  const route = application.routeService.getRoute()

  if (inviteForm !== undefined) {
    return (
      <ApplicationProvider application={application}>
        <AndroidBackHandlerProvider application={application}>
          <InviteLanding
            mainApplicationGroup={mainApplicationGroup}
            token={inviteForm === 'sign-in' ? undefined : inviteForm.token}
            onSignIn={signInFromInvite}
            onLeave={leaveInvite}
          />
          <LocalizedToastContainer />
          {renderChallenges()}
        </AndroidBackHandlerProvider>
      </ApplicationProvider>
    )
  }

  if (route.type === RouteType.AppViewRoute && route.appViewRouteParam === 'assistant') {
    return (
      <ApplicationProvider application={application}>
        <KeyboardServiceProvider service={application.keyboardService}>
          <AndroidBackHandlerProvider application={application}>
            <ResponsivePaneProvider paneController={application.paneController}>
              <LinkingControllerProvider controller={application.linkingController}>
                <FileDragNDropProvider application={application}>
                  <div className={platformString + ' main-ui-view sn-component h-full'}>
                    <ComponentErrorBoundary region="assistant">
                      <Suspense fallback={LazyViewLoadingFallback}>
                        <LazyLoadedAssistantView
                          id="assistant-standalone"
                          application={application}
                          className="h-full"
                          standalone
                        />
                      </Suspense>
                    </ComponentErrorBoundary>
                  </div>
                  <LocalizedToastContainer />
                  <FilePreviewModalWrapper application={application} />
                  {renderChallenges()}
                </FileDragNDropProvider>
              </LinkingControllerProvider>
            </ResponsivePaneProvider>
          </AndroidBackHandlerProvider>
        </KeyboardServiceProvider>
      </ApplicationProvider>
    )
  }

  if (route.type === RouteType.AppViewRoute && route.appViewRouteParam === 'constellation') {
    return (
      <ApplicationProvider application={application}>
        <KeyboardServiceProvider service={application.keyboardService}>
          <AndroidBackHandlerProvider application={application}>
            <ResponsivePaneProvider paneController={application.paneController}>
              <LinkingControllerProvider controller={application.linkingController}>
                <FileDragNDropProvider application={application}>
                  <div className={platformString + ' main-ui-view sn-component h-full'}>
                    <ComponentErrorBoundary region="constellation">
                      <Suspense fallback={LazyViewLoadingFallback}>
                        <LazyLoadedConstellationView
                          id="constellation-standalone"
                          application={application}
                          className="h-full"
                          standalone
                        />
                      </Suspense>
                    </ComponentErrorBoundary>
                  </div>
                  <LocalizedToastContainer />
                  <FilePreviewModalWrapper application={application} />
                  {renderChallenges()}
                </FileDragNDropProvider>
              </LinkingControllerProvider>
            </ResponsivePaneProvider>
          </AndroidBackHandlerProvider>
        </KeyboardServiceProvider>
      </ApplicationProvider>
    )
  }

  if (route.type === RouteType.AppViewRoute && route.appViewRouteParam === 'extension') {
    return (
      <ApplicationProvider application={application}>
        <KeyboardServiceProvider service={application.keyboardService}>
          <AndroidBackHandlerProvider application={application}>
            <ResponsivePaneProvider paneController={application.paneController}>
              <LinkingControllerProvider controller={application.linkingController}>
                <FileDragNDropProvider application={application}>
                  <ComponentErrorBoundary region="clipper">
                    <Suspense fallback={LazyViewLoadingFallback}>
                      <LazyLoadedClipperView applicationGroup={mainApplicationGroup} />
                    </Suspense>
                  </ComponentErrorBoundary>
                  <LocalizedToastContainer />
                  <FilePreviewModalWrapper application={application} />
                  {renderChallenges()}
                </FileDragNDropProvider>
              </LinkingControllerProvider>
            </ResponsivePaneProvider>
          </AndroidBackHandlerProvider>
        </KeyboardServiceProvider>
      </ApplicationProvider>
    )
  }

  return (
    <ApplicationProvider application={application}>
      <KeyboardServiceProvider service={application.keyboardService}>
        <AndroidBackHandlerProvider application={application}>
          <ResponsivePaneProvider paneController={application.paneController}>
            <LinkingControllerProvider controller={application.linkingController}>
              <div className={platformString + ' main-ui-view sn-component h-full'}>
                <FileDragNDropProvider application={application}>
                  <PanesSystemComponent />
                </FileDragNDropProvider>
                <>
                  <Footer application={application} applicationGroup={mainApplicationGroup} />
                  <SessionsModal application={application} />
                  <RevisionHistoryModal application={application} />
                </>
                {renderChallenges()}
                {syncDiagnosticsModal}
                <>
                  <NotesContextMenu />
                  <TagContextMenuWrapper
                    navigationController={application.navigationController}
                    featuresController={application.featuresController}
                  />
                  <FolderContextMenuWrapper
                    navigationController={application.navigationController}
                    featuresController={application.featuresController}
                  />
                  <FileContextMenuWrapper
                    filesController={application.filesController}
                    itemListController={application.itemListController}
                  />
                  <PurchaseFlowWrapper application={application} />
                  <ConfirmSignoutContainer applicationGroup={mainApplicationGroup} application={application} />
                  <LocalizedToastContainer />
                  <FilePreviewModalWrapper application={application} />
                  <PermissionsModalWrapper application={application} />
                  <EditorWidthSelectionModalWrapper />
                  <ConfirmDeleteAccountContainer application={application} />
                  <ImportModal importModalController={application.importModalController} />
                  <ExportModal exportModalController={application.exportModalController} />
                  <KeyboardShortcutsModal keyboardService={application.keyboardService} />
                  <SuperExportModal />
                  <CommandPalette />
                  <div className="z-footer-bar-item pointer-events-none fixed right-4 bottom-14">
                    <RemindersButton application={application} />
                  </div>
                  <FloatingNarrationPlayer />
                </>
                {isIOS() && <IosKeyboardClose />}
              </div>
            </LinkingControllerProvider>
          </ResponsivePaneProvider>
        </AndroidBackHandlerProvider>
      </KeyboardServiceProvider>
    </ApplicationProvider>
  )
}

export default ApplicationView
