import { FunctionComponent, ReactNode, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Switch from '@/Components/Switch/Switch'
import { AppNotification, NotificationLevel } from '@/Controllers/NotificationsController'
import type { NotificationCopyKey } from '@/Internationalization/Resources/notificationCopy'
import {
  NotificationReadTrigger,
  READ_AFTER_SECONDS_MAX,
  READ_AFTER_SECONDS_MIN,
  REMINDER_INTERVAL_MAX,
  REMINDER_INTERVAL_MIN,
} from '@/Notifications/notificationsSettings'

type Props = {
  application: WebApplication
  className?: string
  id?: string
}

const LEVEL_ICON: Record<NotificationLevel, 'info' | 'warning'> = {
  info: 'info',
  warning: 'warning',
  error: 'warning',
}

const LEVEL_ACCENT: Record<NotificationLevel, string> = {
  info: 'text-info',
  warning: 'text-warning',
  error: 'text-danger',
}

const READ_TRIGGER_OPTIONS: {
  value: NotificationReadTrigger
  label: NotificationCopyKey
  hint: NotificationCopyKey
}[] = [
  { value: 'popup', label: 'notificationOnPopup', hint: 'notificationOnPopupHelp' },
  { value: 'tab', label: 'notificationOnTab', hint: 'notificationOnTabHelp' },
  { value: 'time', label: 'notificationOnDelay', hint: 'notificationOnDelayHelp' },
]

const FullNotificationRow: FunctionComponent<{
  notification: AppNotification
  isRead: boolean
  onDismiss: (id: string) => void
}> = ({ notification, isRead, onDismiss }) => {
  const { t } = useTranslation('settings')
  return (
    <div className="border-border bg-default flex gap-3 rounded-md border p-3.5">
      {notification.icon ? (
        <div className="mt-0.5 flex-shrink-0">{notification.icon}</div>
      ) : (
        <Icon
          type={LEVEL_ICON[notification.level]}
          className={classNames('mt-0.5 flex-shrink-0', LEVEL_ACCENT[notification.level])}
        />
      )}
      <div className="min-w-0 flex-grow">
        <div className="flex items-center gap-2">
          <span className="text-text text-sm font-bold">{notification.title}</span>
          {!isRead && (
            <span
              className="bg-info h-2 w-2 flex-shrink-0 rounded-full"
              role="img"
              aria-label={t('notificationUnread')}
            />
          )}
        </div>
        {notification.subtitle && (
          <div className="text-passive-0 mt-0.5 text-xs font-semibold" dir="auto">
            {notification.subtitle}
          </div>
        )}
        <div className="text-neutral mt-0.5 text-sm">{notification.message}</div>
        {notification.action && (
          <button
            className="bg-info text-info-contrast mt-2 rounded px-2.5 py-1 text-xs font-semibold hover:brightness-110"
            onClick={() => notification.action?.run()}
          >
            {notification.action.label}
          </button>
        )}
      </div>
      {notification.dismissable && (
        <button
          className="text-neutral hover:bg-contrast flex h-6 w-6 flex-shrink-0 items-center justify-center rounded"
          onClick={() => onDismiss(notification.id)}
          aria-label={t('notificationDismiss')}
          title={t('notificationDismiss')}
        >
          <Icon type="close" size="small" />
        </button>
      )}
    </div>
  )
}

const SettingRow: FunctionComponent<{ title: string; description?: string; children: ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div className="min-w-0">
      <div className="text-text text-sm font-semibold">{title}</div>
      {description && <div className="text-passive-0 mt-0.5 text-xs">{description}</div>}
    </div>
    <div className="flex-shrink-0">{children}</div>
  </div>
)

/**
 * Standard Red Notes: full-column "Notifications" view surfaced as an editor
 * tab. Lists every active alert with its full message + actions, and exposes the
 * complete (web-local) configuration for the notifications feature. Opening this
 * tab marks alerts read when the user's read trigger is 'tab' (or 'popup'); the
 * 'time' trigger starts a delay while the tab is visible.
 */
const NotificationsView: FunctionComponent<Props> = ({ application, className, id }) => {
  const { t, i18n } = useTranslation('settings')
  const controller = application.notificationsController
  const { notifications, settings } = controller
  const [showSettings, setShowSettings] = useState(false)
  const currentReadTrigger = READ_TRIGGER_OPTIONS.find((option) => option.value === settings.readTrigger)

  useEffect(() => {
    controller.notifyViewOpened('tab')
    return () => controller.notifyViewClosed()
  }, [controller])

  return (
    <div id={id} className={classNames('bg-contrast flex flex-col overflow-hidden', className)}>
      <div className="border-border flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Icon type="info" className="text-info" />
          <span className="text-text text-base font-bold">{t('notifications')}</span>
          {controller.unreadCount > 0 && (
            <span className="bg-info text-info-contrast flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-xs font-bold">
              {new Intl.NumberFormat(i18n.resolvedLanguage).format(controller.unreadCount)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {notifications.length > 0 && controller.unreadCount > 0 && (
            <button
              className="text-info hover:bg-default rounded px-2 py-1 text-xs font-semibold"
              onClick={() => controller.markAllRead()}
            >
              {t('notificationMarkAllRead')}
            </button>
          )}
          <button
            className={classNames(
              'hover:bg-default flex items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold',
              showSettings ? 'text-info' : 'text-neutral',
            )}
            onClick={() => setShowSettings((value) => !value)}
            aria-pressed={showSettings}
          >
            <Icon type="settings" size="small" />
            {t('common:settings')}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-grow overflow-y-auto p-4">
        {showSettings && (
          <div className="border-border bg-default mb-4 rounded-lg border p-4">
            <div className="text-text mb-1 text-sm font-bold">{t('notificationSettings')}</div>
            <div className="divide-border divide-y">
              <SettingRow title={t('notifications')} description={t('notificationEnabledHelp')}>
                <Switch
                  aria-label={t('notifications')}
                  checked={settings.enabled}
                  onChange={(checked) => controller.updateSettings({ enabled: checked })}
                />
              </SettingRow>

              <div className="py-2.5">
                <div className="text-text text-sm font-semibold">{t('notificationMarkRead')}</div>
                <div className="text-passive-0 mt-0.5 text-xs">{currentReadTrigger && t(currentReadTrigger.hint)}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {READ_TRIGGER_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      onClick={() => controller.updateSettings({ readTrigger: option.value })}
                      aria-pressed={settings.readTrigger === option.value}
                      className={classNames(
                        'rounded-full border border-solid px-3 py-1 text-xs font-semibold',
                        settings.readTrigger === option.value
                          ? 'border-info bg-info text-info-contrast'
                          : 'border-border bg-default text-passive-0 hover:text-text',
                      )}
                    >
                      {t(option.label)}
                    </button>
                  ))}
                </div>
                {settings.readTrigger === 'time' && (
                  <label className="text-neutral mt-2 flex items-center gap-2 text-xs">
                    {t('notificationReadSeconds')}
                    <input
                      type="number"
                      min={READ_AFTER_SECONDS_MIN}
                      max={READ_AFTER_SECONDS_MAX}
                      value={settings.readAfterSeconds}
                      onChange={(event) => controller.updateSettings({ readAfterSeconds: Number(event.target.value) })}
                      className="border-border bg-default w-16 rounded border px-2 py-1 text-center"
                    />
                  </label>
                )}
              </div>

              <SettingRow title={t('notificationReminder')} description={t('notificationReminderHelp')}>
                <Switch
                  aria-label={t('notificationReminder')}
                  checked={settings.reminderEnabled}
                  onChange={(checked) => controller.updateSettings({ reminderEnabled: checked })}
                />
              </SettingRow>
              {settings.reminderEnabled && (
                <label className="text-neutral flex items-center gap-2 py-2.5 text-xs">
                  {t('notificationReminderMinutes')}
                  <input
                    type="number"
                    min={REMINDER_INTERVAL_MIN}
                    max={REMINDER_INTERVAL_MAX}
                    value={settings.reminderIntervalMinutes}
                    onChange={(event) =>
                      controller.updateSettings({ reminderIntervalMinutes: Number(event.target.value) })
                    }
                    className="border-border bg-default w-20 rounded border px-2 py-1 text-center"
                  />
                </label>
              )}

              <div className="py-2.5">
                <div className="text-text text-sm font-semibold">{t('notificationSources')}</div>
                <div className="mt-1">
                  <SettingRow title={t('notificationSourceBackup')} description={t('notificationSourceBackupHelp')}>
                    <Switch
                      aria-label={t('notificationSourceBackup')}
                      checked={settings.sources.backup}
                      onChange={(checked) => controller.updateSettings({ sources: { backup: checked } })}
                    />
                  </SettingRow>
                  <SettingRow
                    title={t('notificationSourceConnectivity')}
                    description={t('notificationSourceConnectivityHelp')}
                  >
                    <Switch
                      aria-label={t('notificationSourceConnectivity')}
                      checked={settings.sources.connectivity}
                      onChange={(checked) => controller.updateSettings({ sources: { connectivity: checked } })}
                    />
                  </SettingRow>
                  <SettingRow title={t('notificationSourceSync')} description={t('notificationSourceSyncHelp')}>
                    <Switch
                      aria-label={t('notificationSourceSync')}
                      checked={settings.sources.sync}
                      onChange={(checked) => controller.updateSettings({ sources: { sync: checked } })}
                    />
                  </SettingRow>
                  <SettingRow title={t('notificationSourceComments')} description={t('notificationSourceCommentsHelp')}>
                    <Switch
                      aria-label={t('notificationSourceComments')}
                      checked={settings.sources.comments}
                      onChange={(checked) => controller.updateSettings({ sources: { comments: checked } })}
                    />
                  </SettingRow>
                </div>
                <div className="text-passive-1 mt-1 text-xs">{t('notificationCriticalHelp')}</div>
              </div>
            </div>
          </div>
        )}

        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Icon type="check-circle-filled" size="large" className="text-success" />
            <div className="text-passive-1 mt-2 text-sm">{t('notificationEmpty')}</div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-2xl flex-col gap-2.5">
            {notifications.map((notification) => (
              <FullNotificationRow
                key={notification.id}
                notification={notification}
                isRead={controller.isRead(notification.id)}
                onDismiss={controller.dismiss}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default observer(NotificationsView)
