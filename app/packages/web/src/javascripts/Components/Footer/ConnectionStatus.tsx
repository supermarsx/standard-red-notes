import Spinner from '@/Components/Spinner/Spinner'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { classNames } from '@standardrednotes/snjs'
import { FunctionComponent, memo } from 'react'
import { useConnectionStatus, ConnectionStatusKind } from '@/Hooks/useConnectionStatus'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

type Props = {
  application: WebApplication
}

const DOT_CLASS: Record<ConnectionStatusKind, string> = {
  online: 'bg-success',
  reconnecting: 'bg-warning',
  offline: 'bg-neutral',
  'login-needed': 'bg-warning',
  // Neutral (not success/warning): signed-out local-only is an expected resting
  // state, not a connection error and not a false "Connected".
  'local-only': 'bg-neutral',
}

const labelKeys: Record<ConnectionStatusKind, string> = {
  online: 'connected',
  reconnecting: 'reconnecting',
  offline: 'auth:offline',
  'login-needed': 'loginNeeded',
  'local-only': 'localOnly',
}

function formatLastSync(date: Date, locale: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000))
  const formatter = new Intl.RelativeTimeFormat(locale, { style: 'short' })
  if (seconds < 60) {
    return formatter.format(-seconds, 'second')
  }
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? formatter.format(-minutes, 'minute') : formatter.format(-Math.round(minutes / 60), 'hour')
}

const ConnectionStatusIndicator: FunctionComponent<Props> = ({ application }) => {
  const status = useConnectionStatus(application)
  const { t, i18n } = useTranslation('settings')
  const label = t(labelKeys[status.kind])

  let tooltip: string
  switch (status.kind) {
    case 'offline':
      tooltip = t('statusOffline')
      break
    case 'reconnecting':
      tooltip = t('statusReconnect')
      break
    case 'login-needed':
      tooltip = t('statusLoginNeeded')
      break
    case 'local-only':
      tooltip = t('statusLocal')
      break
    default:
      // `online` means signed in AND recently reached the server, so this is a
      // genuine connection (the signed-out case is now `local-only`, above).
      tooltip = status.lastSyncDate
        ? t('statusLastSynced', { time: formatLastSync(status.lastSyncDate, i18n.resolvedLanguage || 'en') })
        : t('statusConnected')
      break
  }

  const dot =
    status.kind === 'reconnecting' ? (
      <Spinner className="me-1.5 h-2 w-2" />
    ) : (
      <span className={classNames('me-1.5 inline-block h-2 w-2 flex-shrink-0 rounded-full', DOT_CLASS[status.kind])} />
    )

  // When the session needs re-authentication, the indicator becomes an
  // actionable button that reopens the sign-in window (instead of the app
  // force-reopening the re-login prompt). Other kinds stay non-interactive.
  if (status.kind === 'login-needed') {
    return (
      <StyledTooltip label={tooltip} side="top" type="description" localizeLabel={false}>
        <button
          type="button"
          onClick={() => application.accountMenuController.openSignIn()}
          className="text-warning flex cursor-pointer items-center text-xs font-bold select-none hover:underline"
          aria-label={label}
        >
          {dot}
          <span className="hidden lg:inline">{label}</span>
        </button>
      </StyledTooltip>
    )
  }

  return (
    <StyledTooltip label={tooltip} side="top" type="description" localizeLabel={false}>
      <div
        className="text-neutral flex items-center text-xs font-bold select-none"
        role="status"
        aria-label={`${label} — ${tooltip}`}
      >
        {dot}
        <span className="hidden lg:inline">{label}</span>
      </div>
    </StyledTooltip>
  )
}

/**
 * Memoized so the chip only re-renders when the resolved status object actually
 * changes (the hook already de-dupes by status kind / lastSyncDate), not on
 * every footer render triggered by unrelated state.
 */
export default memo(ConnectionStatusIndicator)
