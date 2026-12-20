import { FunctionComponent, RefObject, useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import { AppNotification, NotificationLevel, NotificationsController } from '@/Controllers/NotificationsController'

type Props = {
  controller: NotificationsController
  open: boolean
  anchorElement: RefObject<HTMLButtonElement | null>
  togglePopover: () => void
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

/**
 * Compact popover row: the level icon + title (the "basics"), an optional
 * one-line subtitle naming the entry's subject (e.g. WHICH achievement was
 * unlocked — a bare "Achievement unlocked" says nothing on its own), plus a
 * dismiss affordance. The full message + actions live in the Notifications tab,
 * reached via "View all" — keeping the popup lightweight. Both lines truncate
 * (with a title tooltip) so a long name can never widen or wrap the row.
 */
const CompactRow: FunctionComponent<{
  notification: AppNotification
  isRead: boolean
  onDismiss: (id: string) => void
  onAction: () => void
}> = ({ notification, isRead, onDismiss, onAction }) => {
  const { t } = useTranslation('settings')
  return (
    <div className="border-border flex items-center gap-2.5 border-b px-3.5 py-2.5 last:border-b-0">
      {notification.icon ? (
        <div className="flex flex-shrink-0 items-center">{notification.icon}</div>
      ) : (
        <Icon
          type={LEVEL_ICON[notification.level]}
          className={classNames('flex-shrink-0', LEVEL_ACCENT[notification.level])}
        />
      )}
      <div className="min-w-0 flex-grow">
        <div className="text-text truncate text-sm font-semibold" title={notification.title}>
          {notification.title}
        </div>
        {notification.subtitle && (
          <div className="text-passive-0 truncate text-xs" title={notification.subtitle} dir="auto">
            {notification.subtitle}
          </div>
        )}
        {notification.action && (
          <button
            className="text-info hover:bg-contrast mt-1 rounded px-1 py-0.5 text-xs font-semibold"
            onClick={() => {
              onAction()
              notification.action?.run()
            }}
          >
            {notification.action.label}
          </button>
        )}
      </div>
      {!isRead && (
        <span className="bg-info h-2 w-2 flex-shrink-0 rounded-full" role="img" aria-label={t('notificationUnread')} />
      )}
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

/**
 * Standard Red Notes: lightweight popover listing notification titles only. The
 * full detail + per-feature configuration live in the Notifications editor tab,
 * opened via "View all". Opening the popover applies the user's read trigger.
 */
const NotificationsPanel: FunctionComponent<Props> = ({ controller, open, anchorElement, togglePopover }) => {
  const { t } = useTranslation('settings')
  const notifications = controller.notifications

  useEffect(() => {
    if (open) {
      controller.notifyViewOpened('popup')
    } else {
      controller.notifyViewClosed()
    }
  }, [open, controller])

  const openTab = () => {
    controller.openTab()
    togglePopover()
  }

  return (
    <Popover
      title={t('notifications')}
      open={open}
      anchorElement={anchorElement}
      togglePopover={togglePopover}
      side="inline-end"
      align="start"
      className="w-[18rem] max-w-[90vw]"
    >
      <div className="border-border flex items-center justify-between border-b px-3.5 py-2.5">
        <span className="text-text text-sm font-bold">{t('notifications')}</span>
        <button
          className="text-neutral hover:bg-contrast flex h-6 w-6 items-center justify-center rounded"
          onClick={togglePopover}
          aria-label={t('notificationClose')}
          title={t('notificationClose')}
        >
          <Icon type="close" size="small" />
        </button>
      </div>
      <div className="max-h-[50vh] overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="text-passive-1 px-3.5 py-8 text-center text-sm">{t('notificationEmpty')}</div>
        ) : (
          notifications.map((notification) => (
            <CompactRow
              key={notification.id}
              notification={notification}
              isRead={controller.isRead(notification.id)}
              onDismiss={controller.dismiss}
              onAction={togglePopover}
            />
          ))
        )}
      </div>
      <button
        className="border-border text-info hover:bg-contrast flex w-full items-center justify-center gap-1.5 border-t px-3.5 py-2.5 text-sm font-semibold"
        onClick={openTab}
      >
        {t('notificationViewAll')}
        <Icon type="chevron-right" size="small" className="rtl:-scale-x-100" />
      </button>
    </Popover>
  )
}

export default observer(NotificationsPanel)
