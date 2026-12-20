import { ApplicationEvent, ContentType, SNNote, VaultLockServiceEvent } from '@standardrednotes/snjs'
import { dismissToast, ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { action, computed, makeObservable, observable, observableShallow, reaction, runInAction } from 'mobx'
import type { ReactNode } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { ACHIEVEMENTS } from '@/Achievements/achievementDefinitions'
import { achievementDescription, achievementName } from '@/Achievements/achievementCopy'
import { achievementUnlockToastIcon } from '@/Achievements/AchievementTrophy'
import {
  listAchievementNotifications,
  removeAchievementNotification,
  subscribeAchievementNotifications,
} from '@/Notifications/achievementNotifications'
import {
  loadNotificationsSettings,
  NotificationsSettings,
  saveNotificationsSettings,
} from '@/Notifications/notificationsSettings'
import { AbstractViewController } from './Abstract/AbstractViewController'
import { CommentNotificationReader } from '@/Notifications/commentNotifications'
import { notificationText } from '@/Notifications/notificationText'
import i18n from 'i18next'
import achievementSettings from '@/Internationalization/Resources/en/achievementSettings'

export type NotificationLevel = 'info' | 'warning' | 'error'

export type NotificationAction = {
  label: string
  run: () => void
}

export type AppNotification = {
  /** Stable id for a given *condition* (e.g. 'no-account'), so dismissals stick. */
  id: string
  title: string
  /**
   * Optional one-line subtitle rendered directly under the title, before the
   * message. Carries the *specific* subject of a generic title — e.g. an
   * "Achievement unlocked" entry names the achievement here, so the compact
   * popover row (which shows titles only) still says WHICH one was earned.
   */
  subtitle?: string
  message: string
  level: NotificationLevel
  action?: NotificationAction
  /** Whether the user may dismiss this notification with the X button. */
  dismissable?: boolean
  /** Optional custom icon (e.g. the tier-colored achievement trophy). */
  icon?: ReactNode
}

const READ_STORAGE_KEY = 'standardnotes.notifications.read.v1'

/** Notification-id prefix for unlocked-achievement entries. */
const ACHIEVEMENT_NOTIFICATION_PREFIX = 'achievement:'

/**
 * Standard Red Notes: centralizes the app's scattered alerts/warnings into one
 * observable list surfaced by the "Notifications" sidebar item AND a full
 * "Notifications" editor tab.
 *
 * Sources aggregated (each gated by a per-source setting, except the critical
 * "Sign in needed" re-auth alert which always shows):
 *  - "Data not backed up" — signed-out state.
 *  - "Sign in needed" — involuntary re-auth (always shown).
 *  - "You're offline" — `navigator.onLine` loss.
 *  - "Sync problem" / "Syncing paused" — sync failure / rate limiting.
 *  - "Achievement unlocked" — persisted unlock feed (see
 *    achievementNotifications.ts), rendered with the tier-colored trophy and
 *    subtitled with the achievement's name; dismissing removes the record
 *    permanently. One entry per unlock, so a simultaneous multi-unlock lists
 *    each achievement by name rather than collapsing into one vague row.
 *
 * Read/unread: notifications carry a persisted read flag (keyed by their stable
 * condition id). The count bubble reflects UNREAD only. When/how a shown alert
 * becomes read is user-configurable (on popup open, on tab open, or after a
 * visible delay) via {@link NotificationsSettings}. A configurable reminder
 * toast nudges the user when unread alerts are waiting.
 *
 * Recomputation is event-driven (discrete ApplicationEvents) — never a tight
 * poll. Dismissed/read ids whose condition has cleared are forgotten so the
 * alert re-surfaces (and reads as new) next time.
 */
export class NotificationsController extends AbstractViewController {
  notifications: AppNotification[] = []
  settings: NotificationsSettings = loadNotificationsSettings()

  /** Ids the user has dismissed; cleared when the underlying condition clears. */
  private dismissedIds = new Set<string>()
  /**
   * Ids the user has read; persisted; cleared when the condition clears.
   * An observable set so `unreadCount` (and the unread badge) reacts to reads
   * without needing to touch the notifications array.
   */
  private readIds = observable.set<string>(this.loadReadIds())

  private syncFailing = false
  private syncRateLimited = false
  private commentReader = new CommentNotificationReader()
  private commentNotifications: Map<string, AppNotification[]> | undefined
  private commentPrincipal: string | undefined

  private invalidateComments(): void {
    this.commentReader.invalidate()
    this.commentNotifications = undefined
    this.commentPrincipal = undefined
  }

  private reminderTimer: ReturnType<typeof setInterval> | null = null
  private readTimer: ReturnType<typeof setTimeout> | null = null
  /** Id of the currently-outstanding "unread notifications" reminder toast. */
  private reminderToastId: string | null = null

  constructor(private application: WebApplication) {
    super(application.events)

    makeObservable(this, {
      // SHALLOW on purpose: entries are immutable snapshots rebuilt wholesale by
      // recompute(), and one carries a React element (`icon`). Deep observability
      // would convert that element's props — React then freezes the style object
      // while rendering it, which MobX rejects ("observable objects cannot be
      // frozen"), taking the whole notifications surface down with it.
      notifications: observableShallow,
      settings: observable,
      count: computed,
      unreadCount: computed,
      dismiss: action,
      markAllRead: action,
      reloadSettings: action,
    })

    this.disposers.push(
      this.application.addEventObserver(async (event) => {
        switch (event) {
          case ApplicationEvent.FailedSync:
          case ApplicationEvent.EnteredOutOfSync:
            this.syncFailing = true
            this.recompute()
            break
          case ApplicationEvent.SyncTooManyRequests:
            this.syncRateLimited = true
            this.recompute()
            break
          case ApplicationEvent.ExitedOutOfSync:
          case ApplicationEvent.CompletedFullSync:
            this.syncFailing = false
            this.syncRateLimited = false
            this.recompute()
            break
          case ApplicationEvent.SignedIn:
          case ApplicationEvent.SignedOut:
          case ApplicationEvent.KeyStatusChanged:
          case ApplicationEvent.UnprotectedSessionBegan:
          case ApplicationEvent.UnprotectedSessionExpired:
          case ApplicationEvent.PreferencesChanged:
          case ApplicationEvent.Started:
          case ApplicationEvent.LocalDataLoaded:
            this.invalidateComments()
            this.recompute()
            break
          default:
            break
        }
      }),
    )

    if (application.items?.streamItems) {
      this.disposers.push(
        application.items.streamItems(ContentType.TYPES.Note, (change) => {
          const selfUuid = !application.sessions.isSignedOut() ? application.sessions.getUser?.()?.uuid : undefined
          if (!change || !selfUuid || selfUuid !== this.commentPrincipal || !this.commentNotifications) {
            this.invalidateComments()
          } else {
            for (const note of change.removed) {
              this.commentNotifications.delete(note.uuid)
            }
            for (const note of [...change.changed, ...change.inserted]) {
              const notifications = this.commentReader.read(application, note as SNNote, selfUuid)
              if (notifications.length) {
                this.commentNotifications.set(note.uuid, notifications)
              } else {
                this.commentNotifications.delete(note.uuid)
              }
            }
          }
          this.recompute()
        }),
      )
      this.disposers.push(
        application.items.streamItems(ContentType.TYPES.TrustedContact, () => {
          this.invalidateComments()
          this.recompute()
        }),
      )
      this.disposers.push(
        application.items.streamItems(ContentType.TYPES.VaultListing, () => {
          this.invalidateComments()
          this.recompute()
        }),
      )
    }

    if (application.vaultLocks?.addEventObserver) {
      this.disposers.push(
        application.vaultLocks.addEventObserver((event) => {
          if (event === VaultLockServiceEvent.VaultLocked || event === VaultLockServiceEvent.VaultUnlocked) {
            this.invalidateComments()
            this.recompute()
          }
        }),
      )
    }

    // React to the re-login-dismissed flag flipping (drives "Sign in needed").
    this.disposers.push(
      reaction(
        () => this.application.accountMenuController.reloginPromptDismissed,
        () => this.recompute(),
      ),
    )

    // New achievement unlocks land in the persisted feed; fold them in live.
    this.disposers.push(subscribeAchievementNotifications(() => this.recompute()))
    const localize = () => {
      // Rebuild labels without re-verifying the signed comments or resetting their read state.
      this.commentNotifications = undefined
      this.recompute()
    }
    i18n.on('initialized', localize)
    i18n.on('languageChanged', localize)
    this.disposers.push(() => {
      i18n.off('initialized', localize)
      i18n.off('languageChanged', localize)
    })
    this.disposers.push(
      reaction(
        () => this.application.autoVaultRulesService?.problems.length ?? 0,
        () => this.recompute(),
      ),
    )

    // A reminder toast must never outlive the unread items it advertises: as
    // soon as everything is read/dismissed/cleared, retract it.
    this.disposers.push(
      reaction(
        () => this.unreadCount,
        (unread) => {
          if (unread === 0) {
            this.retractReminderToast()
          }
        },
      ),
    )

    const onOnline = () => this.recompute()
    const onOffline = () => this.recompute()
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    this.disposers.push(() => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    })

    this.disposers.push(() => this.clearTimers())

    this.recompute()
    this.restartReminderTimer()
  }

  /** Total active notifications (read + unread). */
  get count(): number {
    return this.notifications.length
  }

  /** Unread active notifications — drives the sidebar count bubble. */
  get unreadCount(): number {
    return this.notifications.filter((notification) => !this.readIds.has(notification.id)).length
  }

  isRead(id: string): boolean {
    return this.readIds.has(id)
  }

  /**
   * Builds the current notification list from live app signals, then prunes
   * dismissals/reads whose condition no longer holds (so the alert re-surfaces,
   * and reads as new, next time) and filters out the still-active dismissals.
   */
  private recompute = (): void => {
    const candidates = this.buildCandidates()
    const candidateIds = new Set(candidates.map((notification) => notification.id))

    runInAction(() => {
      // Forget dismissals/reads whose condition has cleared.
      for (const dismissedId of Array.from(this.dismissedIds)) {
        if (!candidateIds.has(dismissedId)) {
          this.dismissedIds.delete(dismissedId)
        }
      }
      let readChanged = false
      for (const readId of Array.from(this.readIds)) {
        // Comment ids identify immutable events, not transient conditions. Their
        // encrypted notes may load after this controller or be locked temporarily;
        // preserve read state so startup, unlock and source toggles do not re-alert.
        if (readId.startsWith('comment:')) {
          continue
        }
        if (!candidateIds.has(readId)) {
          this.readIds.delete(readId)
          readChanged = true
        }
      }
      if (readChanged) {
        this.persistReadIds()
      }

      this.notifications = candidates.filter((notification) => !this.dismissedIds.has(notification.id))
    })
  }

  private buildCandidates(): AppNotification[] {
    const notifications: AppNotification[] = []
    const application = this.application

    if (!this.settings.enabled) {
      return notifications
    }

    const signedOut = application.sessions.isSignedOut()
    const loginNeeded = application.accountMenuController.reloginPromptDismissed === true
    const offline = typeof navigator !== 'undefined' ? !navigator.onLine : false
    const openSyncRecovery = () => {
      if (application.accountMenuController.reloginPromptDismissed || application.sessions.isSignedOut()) {
        application.accountMenuController.openSignIn()
      } else {
        application.openPreferences('sync')
      }
    }

    // Re-auth needed takes precedence over the generic "not backed up" nag. This
    // critical alert always shows (it is not gated by a source toggle).
    if (loginNeeded) {
      notifications.push({
        id: 'login-needed',
        title: notificationText('notificationSignInTitle'),
        message: notificationText('notificationSignInMessage'),
        level: 'warning',
        action: {
          label: notificationText('notificationSignInAction'),
          run: () => application.accountMenuController.openSignIn(),
        },
        dismissable: false,
      })
    } else if (signedOut && this.settings.sources.backup) {
      notifications.push({
        id: 'no-account',
        title: notificationText('notificationBackupTitle'),
        message: notificationText('notificationBackupMessage'),
        level: 'warning',
        action: {
          label: notificationText('notificationBackupAction'),
          run: () => application.accountMenuController.setShow(true),
        },
        dismissable: true,
      })
    }

    if (offline && this.settings.sources.connectivity) {
      notifications.push({
        id: 'offline',
        title: notificationText('notificationOfflineTitle'),
        message: notificationText('notificationOfflineMessage'),
        level: 'info',
        action: { label: notificationText('notificationOfflineAction'), run: openSyncRecovery },
        dismissable: true,
      })
    }

    if (this.settings.sources.sync) {
      if (this.syncRateLimited) {
        notifications.push({
          id: 'sync-rate-limited',
          title: notificationText('notificationPausedTitle'),
          message: notificationText('notificationPausedMessage'),
          level: 'warning',
          action: { label: notificationText('notificationPausedAction'), run: openSyncRecovery },
          dismissable: true,
        })
      } else if (this.syncFailing) {
        notifications.push({
          id: 'sync-failed',
          title: notificationText('notificationFailedTitle'),
          message: notificationText('notificationFailedMessage'),
          level: 'error',
          action: { label: notificationText('notificationFailedAction'), run: openSyncRecovery },
          dismissable: true,
        })
      }
    }
    if (application.autoVaultRulesService?.problems.length) {
      notifications.push({
        id: 'vault-rule-problems',
        title: notificationText('notificationVaultTitle'),
        message: notificationText('notificationVaultMessage'),
        level: 'warning',
        action: {
          label: notificationText('notificationVaultAction'),
          run: () => application.openPreferences('vaults'),
        },
        dismissable: true,
      })
    }

    const selfUuid = !signedOut ? application.sessions.getUser?.()?.uuid : undefined
    if (!selfUuid) {
      this.invalidateComments()
    }
    if (selfUuid && this.settings.sources.comments && application.items?.getItems) {
      if (!this.commentNotifications || this.commentPrincipal !== selfUuid) {
        this.commentNotifications = new Map()
        this.commentPrincipal = selfUuid
        for (const note of application.items.getItems<SNNote>(ContentType.TYPES.Note)) {
          const entries = this.commentReader.read(application, note, selfUuid)
          if (entries.length) {
            this.commentNotifications.set(note.uuid, entries)
          }
        }
      }
      for (const entries of this.commentNotifications.values()) {
        notifications.push(...entries)
      }
    }

    // Unlocked achievements (persisted event feed; newest first, after alerts).
    // Dismissing one removes its record — see dismiss().
    const achievementRecords = listAchievementNotifications()
    for (let i = achievementRecords.length - 1; i >= 0; i--) {
      const record = achievementRecords[i]
      const definition = ACHIEVEMENTS.find((achievement) => achievement.id === record.achievementId)
      if (!definition) {
        continue
      }
      notifications.push({
        id: `${ACHIEVEMENT_NOTIFICATION_PREFIX}${definition.id}`,
        title: i18n.isInitialized
          ? i18n.t('settings:achievementUnlockedTitle')
          : achievementSettings.achievementUnlockedTitle,
        // The achievement's NAME is the subtitle (shown on every surface,
        // including the titles-only popover); the description stays in the
        // message so the name is never repeated twice in the same row.
        subtitle: achievementName(definition),
        message: achievementDescription(definition) || achievementName(definition),
        level: 'info',
        icon: achievementUnlockToastIcon(definition),
        action: {
          label: i18n.isInitialized ? i18n.t('settings:achievementView') : achievementSettings.achievementView,
          run: () => application.openPreferences('achievements'),
        },
        dismissable: true,
      })
    }

    return notifications
  }

  dismiss = (id: string): void => {
    if (id.startsWith(ACHIEVEMENT_NOTIFICATION_PREFIX)) {
      // Achievement entries are backed by a persisted record — remove it so the
      // dismissal survives reloads (the feed subscription then recomputes).
      removeAchievementNotification(id.slice(ACHIEVEMENT_NOTIFICATION_PREFIX.length))
    }
    this.dismissedIds.add(id)
    this.notifications = this.notifications.filter((notification) => notification.id !== id)
  }

  /** Mark every currently-shown notification read (persisted). */
  markAllRead = (): void => {
    let changed = false
    for (const notification of this.notifications) {
      if (!this.readIds.has(notification.id)) {
        this.readIds.add(notification.id)
        changed = true
      }
    }
    if (changed) {
      this.persistReadIds()
    }
  }

  /**
   * Called by the popup/tab when it becomes visible. Applies the configured read
   * trigger: 'popup' marks read from either surface, 'tab' only from the tab, and
   * 'time' starts a delay after which the shown alerts are marked read.
   */
  notifyViewOpened = (source: 'popup' | 'tab'): void => {
    const trigger = this.settings.readTrigger
    if (trigger === 'time') {
      this.startReadTimer()
      return
    }
    if (trigger === 'tab' && source !== 'tab') {
      return
    }
    // 'popup' trigger is satisfied by either surface; 'tab' only by the tab.
    this.markAllRead()
  }

  notifyViewClosed = (): void => {
    this.cancelReadTimer()
  }

  /** Opens the full Notifications tab in the editor tab bar. */
  openTab = (): void => {
    this.application.paneController.openPaneTab(AppPaneId.Notifications)
  }

  /** Re-read persisted settings (after the settings UI saves) and re-apply. */
  reloadSettings = (): void => {
    runInAction(() => {
      this.settings = loadNotificationsSettings()
    })
    this.recompute()
    this.restartReminderTimer()
  }

  /** Persist a settings patch from the in-tab settings UI and re-apply. */
  updateSettings = (
    patch: Partial<Omit<NotificationsSettings, 'sources'>> & { sources?: Partial<NotificationsSettings['sources']> },
  ): void => {
    const next: NotificationsSettings = {
      ...this.settings,
      ...patch,
      sources: { ...this.settings.sources, ...(patch.sources ?? {}) },
    }
    saveNotificationsSettings(next)
    runInAction(() => {
      this.settings = next
    })
    this.recompute()
    this.restartReminderTimer()
  }

  private startReadTimer(): void {
    this.cancelReadTimer()
    this.readTimer = setTimeout(() => {
      this.markAllRead()
    }, this.settings.readAfterSeconds * 1000)
  }

  private cancelReadTimer(): void {
    if (this.readTimer) {
      clearTimeout(this.readTimer)
      this.readTimer = null
    }
  }

  private restartReminderTimer(): void {
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer)
      this.reminderTimer = null
    }
    if (!this.settings.enabled || !this.settings.reminderEnabled) {
      return
    }
    const intervalMs = this.settings.reminderIntervalMinutes * 60 * 1000
    this.reminderTimer = setInterval(() => this.maybeRemind(), intervalMs)
  }

  private maybeRemind(): void {
    const unread = this.unreadCount
    if (unread <= 0) {
      this.retractReminderToast()
      return
    }
    // Never stack reminders: retract any outstanding one before raising anew.
    this.retractReminderToast()
    this.reminderToastId = addLocalizedToast({ type: ToastType.Regular }, () => ({
      message: notificationText('notificationReminderMessage', {
        count: unread,
        total: new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language).format(unread),
      }),
      actions: [
        {
          label: notificationText('notificationReminderAction'),
          handler: (toastId) => {
            dismissToast(toastId)
            if (this.reminderToastId === toastId) {
              this.reminderToastId = null
            }
            this.openTab()
          },
        },
      ],
    }))
  }

  /** Dismiss the outstanding unread-reminder toast, if any. */
  private retractReminderToast(): void {
    if (this.reminderToastId) {
      dismissToast(this.reminderToastId)
      this.reminderToastId = null
    }
  }

  private clearTimers(): void {
    this.cancelReadTimer()
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer)
      this.reminderTimer = null
    }
    this.retractReminderToast()
  }

  private loadReadIds(): string[] {
    try {
      const raw = localStorage.getItem(READ_STORAGE_KEY)
      const parsed = raw ? (JSON.parse(raw) as unknown) : null
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
    } catch {
      return []
    }
  }

  private persistReadIds(): void {
    try {
      localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(Array.from(this.readIds)))
    } catch {
      /* ignore */
    }
  }

  override deinit(): void {
    super.deinit()
    this.clearTimers()
    this.invalidateComments()
    ;(this.application as unknown) = undefined
  }
}
