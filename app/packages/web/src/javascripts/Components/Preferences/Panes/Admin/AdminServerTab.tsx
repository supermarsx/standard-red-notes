import { AdminNotice } from './AdminNotice'
import { Trans, useTranslation } from 'react-i18next'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { FunctionComponent, ReactNode, useCallback, useEffect, useState } from 'react'
import { buildHealthReport } from './healthReport'
import { isErrorResponse } from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Switch from '@/Components/Switch/Switch'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Dropdown from '@/Components/Dropdown/Dropdown'
import Spinner from '@/Components/Spinner/Spinner'
import Icon from '@/Components/Icon/Icon'
import TabList from '@/Components/Tabs/TabList'
import Tab from '@/Components/Tabs/Tab'
import TabPanel from '@/Components/Tabs/TabPanel'
import { useTabState } from '@/Components/Tabs/useTabState'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import adminI18n from '@/Internationalization/i18n'
import { resolveWorkflowsPublicUrl } from '@/Components/Workflows/workflowsStatus'
import englishIntegrations from '@/Internationalization/Resources/en/adminIntegrationDetails'
import englishRegistration from '@/Internationalization/Resources/en/adminRegistrationDetails'
import englishServerCopy from '@/Internationalization/Resources/en/adminServerShell'
import AdminEmailDeliveryTab from './AdminEmailDeliveryTab'
import AdminRevisionPolicy from './AdminRevisionPolicy'
import AdminEditorBehavior from './AdminEditorBehavior'
import AdminBranding from './AdminBranding'
import {
  AdminInviteLinkCreated,
  AdminInviteLinkView,
  AdminPendingUserRow,
  AdminServerSettings,
  AdminServerSettingsResponse,
  CreateInviteLinkForm,
  DockerControl,
  AdminServiceText,
  LOG_LEVEL_OPTIONS,
  ServerService,
  ServiceControlAction,
  WS_GATEWAY_SERVICE,
  buildCreateInviteLinkBody,
  buildInvitesPerUserUpdate,
  buildMaxTotalAccountsUpdate,
  buildSignupCapUpdate,
  buildSignupWindowUpdate,
  buildUrlSettingUpdate,
  datetimeLocalUtcToISO,
  dockerContainerLabel,
  dockerRestartDialogCopy,
  emptyCreateInviteLinkForm,
  englishAdminServiceText,
  formatInviteLinkDate,
  formatServiceLatency,
  formatUtcClock,
  inviteLinkAbsoluteUrl,
  inviteLinkStatusChipClass,
  inviteLinkUsesLabel,
  isoToDatetimeLocalUtc,
  serviceActionDialogCopy,
  serviceActionIsSelfInterrupting,
  serviceControlProgramFor,
  serviceLatencyClass,
  serviceStatusChipClass,
  serviceStatusLabel,
} from './adminHelpers'
import SettingSourceChip from './SettingSourceChip'
import { canonicalRoleLabel } from './adminRolesUi'

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

const serviceActionFeedback = {
  start: { failed: 'adminServiceStartFailed', succeeded: 'adminServiceStarted' },
  stop: { failed: 'adminServiceStopFailed', succeeded: 'adminServiceStopped' },
  restart: { failed: 'adminServiceRestartFailed', succeeded: 'adminServiceRestarted' },
} as const

function inviteCreationFailureKey(status: number, message?: string) {
  if (status === 403) {
    return 'adminUserActionRequiresAdmin'
  }
  if (message === 'Signup invite links are not available.') {
    return 'adminSignupInviteUnavailable'
  }
  if (message?.startsWith('maxUses must be an integer between ')) {
    return 'adminSignupMaxUsesInvalid'
  }
  if (message?.startsWith('expiresInHours must be a positive number')) {
    return 'adminSignupExpiryInvalid'
  }
  if (message?.startsWith('Invalid allowed domain ')) {
    return 'adminSignupInviteDomainInvalid'
  }
  if (message?.startsWith('Invalid default role ')) {
    return 'adminSignupInviteRoleInvalid'
  }
  return 'adminSignupInviteCreateFailed'
}

// The snjs client's PUT param type for /v1/admin/server-settings.
type AdminSetServerSettingsPartial = Parameters<WebApplication['legacyApi']['adminSetServerSettings']>[0]

// Standard Red Notes (t69): the invite-URL signup-control registration overlay keys
// the gateway already accepts but the snjs param type (a different executor's
// package) does not yet enumerate. We widen the local save-partial with them and
// cast at the adminSetServerSettings boundary.
type ServerSettingsPatch = AdminSetServerSettingsPartial & {
  registration?: {
    inviteOnly?: boolean | null
    approvalRequired?: boolean | null
    maxTotalAccounts?: number | null
    signupsOpenAt?: string | null
    signupsCloseAt?: string | null
    invitesPerUser?: number | null
  }
  workflows?: {
    enabled?: boolean | null
    publicUrl?: string | null
  }
}

// Standard Red Notes: friendly labels for the assignable default-registration
// roles (must match the server's canonical role labels). Any unknown role name
// falls back to the raw value so a server revision cannot blank the selector.
const registrationDefaults = {
  ...englishRegistration,
  'account:email': 'Email',
  'common:save': 'Save',
  adminProfilesRetry: 'Retry',
  adminProfilesSaving: 'Saving…',
}

const REGISTRATION_DOMAIN_MODE_ITEMS = [
  { key: 'adminSignupAnyDomain', value: 'off' },
  { key: 'adminSignupAllowedDomains', value: 'allowlist' },
  { key: 'adminSignupBlockedDomains', value: 'blocklist' },
] as const
const INVITE_STATUS_KEYS = {
  active: 'adminSignupActive',
  revoked: 'adminSignupRevoked',
  expired: 'adminSignupExpired',
  exhausted: 'adminSignupExhausted',
} as const

type ServerStatus = {
  services?: ServerService[]
  masterSwitches?: {
    ocrServerEnabled?: boolean
    workflowsEnabled?: boolean
    assistantConfigured?: boolean
    assistantProviders?: string[]
    updateCheckConfigured?: boolean
    currentVersion?: string | null
    currentRevision?: string
  }
  health?: {
    gateway?: { redis?: boolean | null }
    auth?: { reachable?: boolean; status?: string; checks?: Record<string, boolean> }
  }
  // Standard Red Notes: read-only forwarded-client-IP config (boot settings). null =
  // built-in default (trust proxy: loopback/linklocal/uniquelocal) / no trusted header.
  network?: {
    trustProxy?: string | null
    clientIpHeader?: string | null
  }
}

type EnvFlags = {
  registrationDisabled: boolean | null
  nextcloudBackupsEnabled: boolean | null
}

/** Small colored state chip: green = healthy/on, red = down/off, neutral = unknown. */
const StateChip: FunctionComponent<{
  state: boolean | null | undefined
  on?: string
  off?: string
  unknown?: string
}> = ({ state, on, off, unknown }) => {
  const { t } = useTranslation('settings')
  const className =
    state === true
      ? 'bg-success text-success-contrast'
      : state === false
        ? 'bg-danger text-danger-contrast'
        : 'bg-passive-4 text-foreground'
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${className}`}>
      {state === true
        ? (on ?? t('adminServerHealthy'))
        : state === false
          ? (off ?? t('adminServerUnavailable'))
          : (unknown ?? t('adminProfilesUnknown'))}
    </span>
  )
}

/**
 * One status row in a vertical list: name (with optional small subtext) on the
 * left, a colored status chip on the right. Rows are stacked one per line and
 * separated by dividers via the parent's `divide-y`.
 */
const StatusRow: FunctionComponent<{ name: ReactNode; detail?: ReactNode; chip: ReactNode; indent?: boolean }> = ({
  name,
  detail,
  chip,
  indent,
}) => (
  <div className={`flex items-center justify-between gap-4 py-2 ${indent ? 'pl-4' : ''}`}>
    <div className="flex min-w-0 flex-col">
      <Text>{name}</Text>
      {detail ? <Text className="text-passive-1 text-xs">{detail}</Text> : null}
    </div>
    <div className="shrink-0">{chip}</div>
  </div>
)

const notificationText = adminI18n.getFixedT(null, 'settings')
const serviceNotificationText: AdminServiceText = (key, values) =>
  notificationText(key, { ...values, defaultValue: englishAdminServiceText(key, values) })

const AdminServerTab: FunctionComponent<Props> = ({ application, noteIfForbidden }) => {
  // Second-level tabs inside the Server pane (§2 IA): split the long single
  // scroll into General / Registration / Health / Integrations / Email / Logging.
  const { t: settingsText, i18n } = useTranslation(['settings', 'preferences', 'notes', 'common', 'sharing', 'files'])
  const serviceText = useCallback<AdminServiceText>(
    (key, values) => settingsText(key, { ...values, defaultValue: englishAdminServiceText(key, values) }),
    [settingsText],
  )
  const integrationText = useCallback(
    (key: keyof typeof englishIntegrations) => settingsText(key, { defaultValue: englishIntegrations[key] }),
    [settingsText],
  )
  const registrationText = useCallback(
    (key: keyof typeof registrationDefaults, values?: Record<string, string>) => {
      const defaultValue = values
        ? registrationDefaults[key].replace(
            /\{\{(\w+)\}\}/g,
            (placeholder, name: string) => values[name] ?? placeholder,
          )
        : registrationDefaults[key]
      return settingsText(key, { ...values, defaultValue })
    },
    [settingsText],
  )
  const registrationRoleLabel = (role: string): string => canonicalRoleLabel(role, settingsText)
  const locale = i18n.resolvedLanguage ?? i18n.language
  const subTab = useTabState({ defaultTab: 'general' })

  // Instance-wide switches. Loaded lazily: this component only mounts when the
  // Server tab is opened.
  const [registrationDisabled, setRegistrationDisabled] = useState(false)
  const [registrationLoading, setRegistrationLoading] = useState(false)
  // Read-only env master switches held by the auth server, riding along on the
  // registration read. null = the server did not report them (older server).
  const [envFlags, setEnvFlags] = useState<EnvFlags>({ registrationDisabled: null, nextcloudBackupsEnabled: null })

  // Read-only gateway status: env master switches + gateway/auth health.
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [statusError, setStatusError] = useState<
    'adminServerStatusEndpointError' | 'adminServerStatusLoadError' | null
  >(null)
  // Standard Red Notes: "Copy report" for Health & Services. The report is built
  // on demand rather than held in state so it always reflects the transport and
  // deployment marker AT THE MOMENT OF THE CLICK, which is the only moment the
  // person reading it cares about.
  const [healthReportCopied, setHealthReportCopied] = useState(false)

  // Service lifecycle control (restart/stop/start). `supported` is false when the
  // endpoint 404s (older image without the feature); `available` is false when the
  // endpoint exists but supervisorctl cannot reach supervisord (image predates the
  // supervisord socket conf). Controls are only shown for programs in `programs`.
  const [controllablePrograms, setControllablePrograms] = useState<string[]>([])
  const [serviceControlAvailable, setServiceControlAvailable] = useState(false)
  const [serviceControlSupported, setServiceControlSupported] = useState(true)
  // Key of the in-flight action, `${name}:${action}`, or null. Disables that row.
  const [serviceActionInFlight, setServiceActionInFlight] = useState<string | null>(null)
  // Standard Red Notes: OPT-IN, off-by-default container restart (Redis/DB via the
  // docker-socket-proxy). null until the /services call returns; controls appear
  // only when `available` is true. `container:${name}` is the in-flight key.
  const [dockerControl, setDockerControl] = useState<DockerControl | null>(null)
  const [containerActionInFlight, setContainerActionInFlight] = useState<string | null>(null)

  // Editable server settings (update-check URL, Nextcloud backups master
  // switch) from /v1/admin/server-settings. A 404 (older server) hides the
  // whole section behind a "not available" note.
  const [serverSettings, setServerSettings] = useState<AdminServerSettings | null>(null)
  const [settingsSources, setSettingsSources] = useState<Record<string, string> | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [settingsNotAvailable, setSettingsNotAvailable] = useState(false)
  const [settingsLoadFailed, setSettingsLoadFailed] = useState(false)
  const settingsError = settingsLoadFailed ? settingsText('adminServerSettingsLoadFailed') : null
  const [updateCheckUrl, setUpdateCheckUrl] = useState('')
  // Standard Red Notes: PLUGINS gallery repo base URL. The gateway proxies the
  // repo server-side so the browse-plugins gallery loads same-origin under the
  // strict CSP; empty clears the override (falls back to env/default).
  const [pluginsRepoUrl, setPluginsRepoUrl] = useState('')
  // Standard Red Notes: editable registration policy. The default role + mode are
  // saved immediately on change; the domain list is edited free-form (one per
  // line or comma-separated) and saved with its own button.
  const [domainListText, setDomainListText] = useState('')
  // Standard Red Notes: EMAIL CONFIRMATION (part 2) editable fields. The subject /
  // body / base URL are edited free-form and saved with a button; enable + gating
  // save immediately on change.
  const [confirmationSubject, setConfirmationSubject] = useState('')
  const [confirmationBody, setConfirmationBody] = useState('')
  const [confirmationBaseUrl, setConfirmationBaseUrl] = useState('')
  // OCR + the external n8n discovery URL. Booleans save immediately; free-form
  // values use explicit Save buttons.
  const [ocrDefaultLanguage, setOcrDefaultLanguage] = useState('')
  const [ocrMaxPages, setOcrMaxPages] = useState('')
  const [ocrMaxImageBytes, setOcrMaxImageBytes] = useState('')
  const [ocrClientDefaultLanguage, setOcrClientDefaultLanguage] = useState('')
  const [workflowsPublicUrl, setWorkflowsPublicUrl] = useState('')
  // Standard Red Notes: SIGNUP CAPS (t50). Save-on-button text rows; blank/0 max =
  // unlimited (clears the cap), windows in hours. per-device is a soft, per-browser
  // cap (see the copy on that row). Populated from the server view below.
  const [signupsPerIpMax, setSignupsPerIpMax] = useState('')
  const [signupsPerIpWindowHours, setSignupsPerIpWindowHours] = useState('')
  const [signupsPerWeekMax, setSignupsPerWeekMax] = useState('')
  const [signupsPerDeviceMax, setSignupsPerDeviceMax] = useState('')
  const [signupsPerDeviceWindowHours, setSignupsPerDeviceWindowHours] = useState('')
  const [settingsSaving, setSettingsSaving] = useState(false)

  // Standard Red Notes: INVITE-URL signup control (t69). Extra config-field inputs
  // (global total cap, signup window bounds, per-user invite quota) — save-on-button
  // text rows, populated from the server view below. The window bounds are entered
  // and displayed in UTC (see the live UTC clock note by those controls).
  const [maxTotalAccounts, setMaxTotalAccounts] = useState('')
  const [signupsOpenAt, setSignupsOpenAt] = useState('')
  const [signupsCloseAt, setSignupsCloseAt] = useState('')
  const [invitesPerUser, setInvitesPerUser] = useState('')

  // Live UTC clock for the signup-window note (ticks each second while mounted). The
  // window is evaluated on the SERVER clock in UTC — this shows the current UTC
  // instant so the admin sets the bounds unambiguously.
  const [utcNowMs, setUtcNowMs] = useState(() => Date.now())

  // Standard Red Notes: INVITE LINKS management. The list is loaded on mount; a
  // create returns the raw token+path EXACTLY ONCE, held in `createdInviteLink`
  // until the admin dismisses it (it can never be re-listed).
  const [inviteLinks, setInviteLinks] = useState<AdminInviteLinkView[]>([])
  const [inviteLinksLoading, setInviteLinksLoading] = useState(false)
  const [inviteLinksNotAvailable, setInviteLinksNotAvailable] = useState(false)
  const [inviteForm, setInviteForm] = useState<CreateInviteLinkForm>(emptyCreateInviteLinkForm)
  const [creatingInviteLink, setCreatingInviteLink] = useState(false)
  const [createdInviteLink, setCreatedInviteLink] = useState<AdminInviteLinkCreated | null>(null)
  // uuid of the link whose revoke is in flight, or null.
  const [revokingInviteUuid, setRevokingInviteUuid] = useState<string | null>(null)

  // Standard Red Notes: APPROVAL QUEUE. Pending (approved=false) users loaded on
  // mount; Approve/Reject act per row and refresh the list.
  const [pendingUsers, setPendingUsers] = useState<AdminPendingUserRow[]>([])
  const [pendingUsersLoading, setPendingUsersLoading] = useState(false)
  const [pendingUsersNotAvailable, setPendingUsersNotAvailable] = useState(false)
  // `${action}:${uuid}` of an in-flight approve/reject, or null.
  const [pendingActionInFlight, setPendingActionInFlight] = useState<string | null>(null)

  const loadRegistrationFlag = useCallback(async () => {
    setRegistrationLoading(true)
    try {
      const response = await application.legacyApi.adminGetRegistrationFlag()
      if (!isErrorResponse(response)) {
        const data = (
          response as {
            data?: {
              registrationDisabled?: boolean
              env?: { registrationDisabled?: boolean | null; nextcloudBackupsEnabled?: boolean | null }
            }
          }
        ).data
        setRegistrationDisabled(Boolean(data?.registrationDisabled))
        setEnvFlags({
          registrationDisabled: data?.env?.registrationDisabled ?? null,
          nextcloudBackupsEnabled: data?.env?.nextcloudBackupsEnabled ?? null,
        })
      } else {
        noteIfForbidden(response)
      }
    } catch (error) {
      console.error(error)
    } finally {
      setRegistrationLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadServerStatus = useCallback(async () => {
    setStatusLoading(true)
    setStatusError(null)
    try {
      const response = await application.legacyApi.adminGetServerStatus()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setStatusError('adminServerStatusEndpointError')
        return
      }
      setServerStatus((response as { data?: ServerStatus }).data ?? null)
    } catch (error) {
      console.error(error)
      setStatusError('adminServerStatusLoadError')
    } finally {
      setStatusLoading(false)
    }
  }, [application, noteIfForbidden])

  /**
   * Standard Red Notes: the whole Health & Services readout as one pasteable
   * block. `buildHealthReport` admits every value by shape, so nothing free-form
   * the server sent — a probe's failure detail, a trust-proxy CIDR, an auth status
   * line — can reach the clipboard. See its header for the full rule.
   */
  const copyHealthReport = useCallback(async () => {
    setHealthReportCopied(false)
    // The marker is a same-origin static file beside the bundle, not an API route,
    // so it is fetched directly rather than through the authenticated helpers.
    let deploymentMarker: unknown
    try {
      const markerResponse = await fetch('/.well-known/srn-deployment.json', {
        headers: { Accept: 'application/json' },
      })
      deploymentMarker = markerResponse.ok ? await markerResponse.json() : undefined
    } catch {
      deploymentMarker = undefined
    }

    const transportStatus = application.syncTransportStatus
    const reportText = i18n.getFixedT(null, 'settings')
    const report = buildHealthReport({
      serverStatus,
      dockerControl,
      transport: transportStatus ? { ...transportStatus, operations: [...transportStatus.operations] } : undefined,
      deploymentMarker,
      statusError: statusError && englishServerCopy[statusError],
      isAdmin: true,
      locale: i18n.resolvedLanguage ?? i18n.language,
      copy: (key, values) => reportText(key, { ...values }),
      transportCopy: (key, values) => reportText(key, { ...values }),
    })

    try {
      await navigator.clipboard.writeText(report)
      setHealthReportCopied(true)
    } catch {
      setHealthReportCopied(false)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('sharing:failedToCopyToClipboard'),
      }))
    }
  }, [application, serverStatus, dockerControl, statusError, i18n])

  const loadControllableServices = useCallback(async () => {
    try {
      const response = await application.legacyApi.adminListServices()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        // A 404 means the server predates the feature — hide controls entirely.
        if (Number(response.status) === 404) {
          setServiceControlSupported(false)
          setServiceControlAvailable(false)
          setControllablePrograms([])
        }
        return
      }
      const data = (
        response as {
          data?: {
            available?: boolean
            programs?: string[]
            docker?: { enabled?: boolean; available?: boolean; containers?: string[] }
          }
        }
      ).data
      setServiceControlSupported(true)
      setServiceControlAvailable(Boolean(data?.available))
      setControllablePrograms(Array.isArray(data?.programs) ? (data?.programs as string[]) : [])
      // The docker block is optional (older servers omit it) — default to off.
      setDockerControl({
        enabled: Boolean(data?.docker?.enabled),
        available: Boolean(data?.docker?.available),
        containers: Array.isArray(data?.docker?.containers) ? (data?.docker?.containers as string[]) : [],
      })
    } catch (error) {
      console.error(error)
    }
  }, [application, noteIfForbidden])

  const runServiceAction = useCallback(
    async (name: string, action: ServiceControlAction) => {
      const copy = () => serviceActionDialogCopy(escapeHtmlString(name), action, serviceNotificationText)
      const confirmed = await confirmDialog({
        title: () => copy().title,
        text: () => copy().text,
        confirmButtonText: () => copy().confirmButtonText,
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }

      const selfInterrupt = serviceActionIsSelfInterrupting(name, action)
      // The in-process WebSocket gateway maps to the api-gateway PROGRAM under the
      // hood (it runs inside that process); every other row is identity.
      const program = serviceControlProgramFor(name)
      const feedback = serviceActionFeedback[action]
      const key = `${name}:${action}`
      setServiceActionInFlight(key)
      try {
        const response = await application.legacyApi.adminControlService(program, action, {
          confirmSelfInterrupt: selfInterrupt,
        })
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          if (Number(response.status) === 404) {
            setServiceControlSupported(false)
            addLocalizedToast({ type: ToastType.Error }, () => ({
              message: notificationText('adminServiceUnavailable'),
            }))
            return
          }
          const failureKey =
            response.status === 403
              ? 'adminUserActionRequiresAdmin'
              : response.status === 503
                ? 'adminServiceUnavailable'
                : feedback.failed
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText(failureKey, { name }),
          }))
          return
        }

        if (selfInterrupt) {
          addLocalizedToast({ type: ToastType.Success }, () => ({
            message: notificationText('adminServiceGatewayRequested'),
          }))
        } else {
          addLocalizedToast({ type: ToastType.Success }, () => ({
            message: notificationText(feedback.succeeded, { name }),
          }))
          // Refresh the status + availability now that the process changed state.
          void loadServerStatus()
          void loadControllableServices()
        }
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText(feedback.failed, { name }) }))
      } finally {
        setServiceActionInFlight(null)
      }
    },
    [application, noteIfForbidden, loadServerStatus, loadControllableServices],
  )

  // Standard Red Notes: restart an infrastructure CONTAINER (Redis/DB) through the
  // opt-in docker-socket-proxy. Danger-confirmed; a 503 (capability disabled or
  // proxy unreachable) degrades to a clear toast, never a crash.
  const runContainerRestart = useCallback(
    async (name: string) => {
      const copy = () => dockerRestartDialogCopy(escapeHtmlString(name), serviceNotificationText)
      const confirmed = await confirmDialog({
        title: () => copy().title,
        text: () => copy().text,
        confirmButtonText: () => copy().confirmButtonText,
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }

      const key = `container:${name}`
      const containerLabel = () => dockerContainerLabel(name, serviceNotificationText)

      setContainerActionInFlight(key)
      try {
        const response = await application.legacyApi.adminRestartContainer(name)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message:
              response.status === 403
                ? notificationText('adminUserActionRequiresAdmin')
                : serviceNotificationText(
                    response.status === 503 ? 'adminServiceDockerRestartUnavailable' : 'adminServiceRestartFailed',
                    { name: containerLabel() },
                  ),
          }))
          // Re-sync capability so a now-unreachable proxy hides the controls.
          void loadControllableServices()
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: serviceNotificationText('adminServiceRestarted', { name: containerLabel() }),
        }))
        void loadServerStatus()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: serviceNotificationText('adminServiceRestartFailed', {
            name: containerLabel(),
          }),
        }))
      } finally {
        setContainerActionInFlight(null)
      }
    },
    [application, noteIfForbidden, loadServerStatus, loadControllableServices],
  )

  const applySettingsView = useCallback((data: AdminServerSettingsResponse | undefined) => {
    setServerSettings(data?.settings ?? null)
    setSettingsSources(data?.sources ?? null)
    setUpdateCheckUrl(data?.settings?.updateCheck?.url ?? '')
    setPluginsRepoUrl(data?.settings?.plugins?.repoUrl ?? '')
    setDomainListText((data?.settings?.registration?.domainList ?? []).join('\n'))
    setConfirmationSubject(data?.settings?.registration?.emailConfirmationSubject ?? '')
    setConfirmationBody(data?.settings?.registration?.emailConfirmationBody ?? '')
    setConfirmationBaseUrl(data?.settings?.registration?.emailConfirmationBaseUrl ?? '')
    setOcrDefaultLanguage(data?.settings?.ocr?.defaultLanguage ?? '')
    setOcrMaxPages(data?.settings?.ocr?.maxPages != null ? String(data.settings.ocr.maxPages) : '')
    setOcrMaxImageBytes(data?.settings?.ocr?.maxImageBytes != null ? String(data.settings.ocr.maxImageBytes) : '')
    setOcrClientDefaultLanguage(data?.settings?.ocr?.clientDefaultLanguage ?? '')
    setWorkflowsPublicUrl(data?.settings?.workflows?.publicUrl ?? '')
    // Signup caps: show a positive max as its number, unlimited (0/absent) as blank;
    // windows always carry a resolved value, shown as-is.
    const reg = data?.settings?.registration
    const capToInput = (value: number | null | undefined): string => (value != null && value > 0 ? String(value) : '')
    const windowToInput = (value: number | null | undefined): string => (value != null ? String(value) : '')
    setSignupsPerIpMax(capToInput(reg?.signupsPerIpMax))
    setSignupsPerIpWindowHours(windowToInput(reg?.signupsPerIpWindowHours))
    setSignupsPerWeekMax(capToInput(reg?.signupsPerWeekMax))
    setSignupsPerDeviceMax(capToInput(reg?.signupsPerDeviceMax))
    setSignupsPerDeviceWindowHours(windowToInput(reg?.signupsPerDeviceWindowHours))
    // t69 invite-URL signup control config fields. maxTotalAccounts/invitesPerUser
    // show 0 as blank (0 = unlimited/disabled); the window bounds convert the stored
    // UTC instant back into a UTC datetime-local value for the picker.
    setMaxTotalAccounts(capToInput(reg?.maxTotalAccounts))
    setInvitesPerUser(capToInput(reg?.invitesPerUser))
    setSignupsOpenAt(isoToDatetimeLocalUtc(reg?.signupsOpenAt))
    setSignupsCloseAt(isoToDatetimeLocalUtc(reg?.signupsCloseAt))
  }, [])

  const loadServerSettings = useCallback(async () => {
    setSettingsLoading(true)
    setSettingsLoadFailed(false)
    try {
      const response = await application.legacyApi.adminGetServerSettings()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        // The snjs HttpStatusCode enum has no NotFound member; compare numerically.
        if (Number(response.status) === 404) {
          setSettingsNotAvailable(true)
        } else {
          setSettingsLoadFailed(true)
        }
        return
      }
      setSettingsNotAvailable(false)
      applySettingsView((response as { data?: AdminServerSettingsResponse }).data)
    } catch (error) {
      console.error(error)
      setSettingsLoadFailed(true)
    } finally {
      setSettingsLoading(false)
    }
  }, [application, noteIfForbidden, applySettingsView])

  // Standard Red Notes: INVITE LINKS list loader (t69). A 404/500 (older server
  // without the feature) hides the section behind a "not available" note rather
  // than erroring.
  const loadInviteLinks = useCallback(async () => {
    setInviteLinksLoading(true)
    try {
      const response = await application.legacyApi.adminListInviteLinks()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        if (Number(response.status) === 404 || Number(response.status) === 500) {
          setInviteLinksNotAvailable(true)
        }
        return
      }
      setInviteLinksNotAvailable(false)
      const data = (response as { data?: { inviteLinks?: AdminInviteLinkView[] } }).data
      setInviteLinks(Array.isArray(data?.inviteLinks) ? (data?.inviteLinks as AdminInviteLinkView[]) : [])
    } catch (error) {
      console.error(error)
    } finally {
      setInviteLinksLoading(false)
    }
  }, [application, noteIfForbidden])

  // Standard Red Notes: APPROVAL QUEUE list loader (t69). Same graceful-degrade as
  // the invite links when the endpoint is missing.
  const loadPendingUsers = useCallback(async () => {
    setPendingUsersLoading(true)
    try {
      const response = await application.legacyApi.listPendingUsers({ limit: 100 })
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        if (Number(response.status) === 404 || Number(response.status) === 500) {
          setPendingUsersNotAvailable(true)
        }
        return
      }
      setPendingUsersNotAvailable(false)
      const data = (response as { data?: { users?: AdminPendingUserRow[] } }).data
      setPendingUsers(Array.isArray(data?.users) ? (data?.users as AdminPendingUserRow[]) : [])
    } catch (error) {
      console.error(error)
    } finally {
      setPendingUsersLoading(false)
    }
  }, [application, noteIfForbidden])

  useEffect(() => {
    void loadRegistrationFlag()
    void loadServerStatus()
    void loadServerSettings()
    void loadControllableServices()
    void loadInviteLinks()
    void loadPendingUsers()
  }, [
    loadRegistrationFlag,
    loadServerStatus,
    loadServerSettings,
    loadControllableServices,
    loadInviteLinks,
    loadPendingUsers,
  ])

  // Tick the UTC clock shown by the signup-window controls once a second.
  useEffect(() => {
    const id = window.setInterval(() => setUtcNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  /** PUT a partial server-settings update and re-apply the returned view. */
  const saveServerSettings = useCallback(
    async (partial: ServerSettingsPatch, successMessage: () => string): Promise<boolean> => {
      setSettingsSaving(true)
      try {
        // t69: the snjs client's adminSetServerSettings param type (owned by the
        // snjs package) does not yet list the invite-URL signup-control registration
        // keys, though the gateway validator already accepts them. Widen locally
        // (ServerSettingsPatch) and cast at the boundary rather than reach across
        // into another executor's package.
        const response = await application.legacyApi.adminSetServerSettings(partial as AdminSetServerSettingsPartial)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminServerSettingsSaveFailed'),
          }))
          return false
        }
        applySettingsView((response as { data?: AdminServerSettingsResponse }).data)
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: successMessage() }))
        return true
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminServerSettingsSaveFailed'),
        }))
        return false
      } finally {
        setSettingsSaving(false)
      }
    },
    [application, noteIfForbidden, applySettingsView],
  )

  const saveUpdateCheckUrl = useCallback(async () => {
    const update = buildUrlSettingUpdate(updateCheckUrl)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminServerEnterUrl') }))
      return
    }
    await saveServerSettings({ updateCheck: { url: update.value } }, () =>
      notificationText(update.value === null ? 'adminServerSettingCleared' : 'adminServerSettingSaved', {
        setting: notificationText('adminServerUpdateCheckUrl'),
      }),
    )
  }, [updateCheckUrl, saveServerSettings])

  const savePluginsRepoUrl = useCallback(async () => {
    const update = buildUrlSettingUpdate(pluginsRepoUrl)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminServerEnterUrl') }))
      return
    }
    await saveServerSettings({ plugins: { repoUrl: update.value } }, () =>
      notificationText(update.value === null ? 'adminServerSettingCleared' : 'adminServerSettingSaved', {
        setting: notificationText('adminServerPluginsRepo'),
      }),
    )
  }, [pluginsRepoUrl, saveServerSettings])

  const togglePluginsSameOriginRendering = useCallback(
    async (nextValue: boolean) => {
      await saveServerSettings({ plugins: { sameOriginRendering: nextValue } }, () =>
        notificationText(nextValue ? 'adminServerSettingEnabled' : 'adminServerSettingDisabled', {
          setting: notificationText('adminServerPluginSameOrigin'),
        }),
      )
    },
    [saveServerSettings],
  )

  const toggleNextcloudBackups = useCallback(
    async (nextValue: boolean) => {
      await saveServerSettings({ nextcloudBackups: { enabled: nextValue } }, () =>
        notificationText(nextValue ? 'adminServerSettingEnabled' : 'adminServerSettingDisabled', {
          setting: notificationText('adminServerNextcloudBackups'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveRegistrationDefaultRole = useCallback(
    async (role: string) => {
      await saveServerSettings({ registration: { defaultRole: role } }, () =>
        notificationText('adminSignupSaved', { setting: notificationText('adminSignupRole') }),
      )
    },
    [saveServerSettings],
  )

  const saveRegistrationDomainMode = useCallback(
    async (mode: string) => {
      await saveServerSettings({ registration: { domainMode: mode as 'off' | 'allowlist' | 'blocklist' } }, () =>
        notificationText('adminSignupSaved', { setting: notificationText('adminSignupEmailDomainMode') }),
      )
    },
    [saveServerSettings],
  )

  const saveRegistrationDomainList = useCallback(async () => {
    const list = domainListText
      .split(/[\s,]+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
    await saveServerSettings({ registration: { domainList: list } }, () =>
      notificationText('adminSignupSaved', { setting: notificationText('adminSignupDomains') }),
    )
  }, [domainListText, saveServerSettings])

  // Standard Red Notes: EMAIL CONFIRMATION (part 2) save handlers.
  const saveEmailConfirmationEnabled = useCallback(
    async (enabled: boolean) => {
      await saveServerSettings({ registration: { emailConfirmationEnabled: enabled } }, () =>
        notificationText(enabled ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminSignupEmailConfirmation'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveEmailConfirmationGating = useCallback(
    async (mode: string) => {
      await saveServerSettings({ registration: { emailConfirmationGating: mode as 'block_signin' | 'warn' } }, () =>
        notificationText('adminSignupSaved', { setting: notificationText('adminSignupConfirmationGatingMode') }),
      )
    },
    [saveServerSettings],
  )

  const saveEmailConfirmationTemplates = useCallback(async () => {
    await saveServerSettings(
      {
        registration: {
          emailConfirmationSubject: confirmationSubject,
          emailConfirmationBody: confirmationBody,
          emailConfirmationBaseUrl: confirmationBaseUrl.trim(),
        },
      },
      () => notificationText('adminSignupSaved', { setting: notificationText('adminSignupEmailConfirmation') }),
    )
  }, [confirmationSubject, confirmationBody, confirmationBaseUrl, saveServerSettings])

  // Standard Red Notes: SIGNUP CAPS (t50) save handlers. Each is its own
  // save-on-button row PUTting a partial registration patch (blank/0 max =
  // unlimited → null clears the cap; windows blank → null resets to env/default).
  const saveSignupsPerIpMax = useCallback(async () => {
    const update = buildSignupCapUpdate(signupsPerIpMax)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupCapInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsPerIpMax: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupCapCleared' : 'adminSignupSaved', {
        setting: notificationText('adminSignupIpCap'),
      }),
    )
  }, [signupsPerIpMax, saveServerSettings])

  const saveSignupsPerIpWindow = useCallback(async () => {
    const update = buildSignupWindowUpdate(signupsPerIpWindowHours)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupWindowInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsPerIpWindowHours: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupReset' : 'adminSignupSaved', {
        setting: notificationText('adminSignupIpWindow'),
      }),
    )
  }, [signupsPerIpWindowHours, saveServerSettings])

  const saveSignupsPerWeekMax = useCallback(async () => {
    const update = buildSignupCapUpdate(signupsPerWeekMax)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupCapInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsPerWeekMax: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupCapCleared' : 'adminSignupSaved', {
        setting: notificationText('adminSignupWeekCap'),
      }),
    )
  }, [signupsPerWeekMax, saveServerSettings])

  const saveSignupsPerDeviceMax = useCallback(async () => {
    const update = buildSignupCapUpdate(signupsPerDeviceMax)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupCapInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsPerDeviceMax: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupCapCleared' : 'adminSignupSaved', {
        setting: notificationText('adminSignupDeviceCap'),
      }),
    )
  }, [signupsPerDeviceMax, saveServerSettings])

  const saveSignupsPerDeviceWindow = useCallback(async () => {
    const update = buildSignupWindowUpdate(signupsPerDeviceWindowHours)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupWindowInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsPerDeviceWindowHours: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupReset' : 'adminSignupSaved', {
        setting: notificationText('adminSignupDeviceWindow'),
      }),
    )
  }, [signupsPerDeviceWindowHours, saveServerSettings])

  // Standard Red Notes: INVITE-URL signup control (t69) toggles + config saves.
  const saveInviteOnly = useCallback(
    async (enabled: boolean) => {
      await saveServerSettings({ registration: { inviteOnly: enabled } }, () =>
        notificationText(enabled ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminSignupInviteOnly'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveApprovalRequired = useCallback(
    async (enabled: boolean) => {
      await saveServerSettings({ registration: { approvalRequired: enabled } }, () =>
        notificationText(enabled ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminSignupQueue'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveMaxTotalAccounts = useCallback(async () => {
    const update = buildMaxTotalAccountsUpdate(maxTotalAccounts)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupTotalInvalid') }))
      return
    }
    await saveServerSettings({ registration: { maxTotalAccounts: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupReset' : 'adminSignupSaved', {
        setting: notificationText('adminSignupMaxAccounts'),
      }),
    )
  }, [maxTotalAccounts, saveServerSettings])

  const saveInvitesPerUser = useCallback(async () => {
    const update = buildInvitesPerUserUpdate(invitesPerUser)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupInvitesInvalid') }))
      return
    }
    await saveServerSettings({ registration: { invitesPerUser: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupReset' : 'adminSignupSaved', {
        setting: notificationText('adminSignupInvitesPerUser'),
      }),
    )
  }, [invitesPerUser, saveServerSettings])

  const saveSignupsOpenAt = useCallback(async () => {
    const update = datetimeLocalUtcToISO(signupsOpenAt)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupDateInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsOpenAt: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminSignupOpenTime'),
      }),
    )
  }, [signupsOpenAt, saveServerSettings])

  const saveSignupsCloseAt = useCallback(async () => {
    const update = datetimeLocalUtcToISO(signupsCloseAt)
    if (!update.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupDateInvalid') }))
      return
    }
    await saveServerSettings({ registration: { signupsCloseAt: update.value } }, () =>
      notificationText(update.value === null ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminSignupCloseTime'),
      }),
    )
  }, [signupsCloseAt, saveServerSettings])

  // Standard Red Notes: create an invite link. On success the raw token + path are
  // shown EXACTLY ONCE (held in createdInviteLink) and the list is refreshed.
  const createInviteLink = useCallback(async () => {
    const body = buildCreateInviteLinkBody(inviteForm)
    if (!body.ok) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText(
          body.error === englishRegistration.adminSignupMaxUsesInvalid
            ? 'adminSignupMaxUsesInvalid'
            : 'adminSignupExpiryInvalid',
        ),
      }))
      return
    }
    setCreatingInviteLink(true)
    try {
      const response = await application.legacyApi.adminCreateInviteLink(body.value)
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        const key = inviteCreationFailureKey(response.status, response.data?.error?.message)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText(key),
        }))
        return
      }
      const created = (response as { data?: { inviteLink?: AdminInviteLinkCreated } }).data?.inviteLink ?? null
      setCreatedInviteLink(created)
      setInviteForm(emptyCreateInviteLinkForm())
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: notificationText('adminSignupInviteCreated') }))
      void loadInviteLinks()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminSignupInviteCreateFailed'),
      }))
    } finally {
      setCreatingInviteLink(false)
    }
  }, [application, inviteForm, noteIfForbidden, loadInviteLinks])

  const copyCreatedInviteUrl = useCallback(async () => {
    if (!createdInviteLink) {
      return
    }
    const url = inviteLinkAbsoluteUrl(window.location.origin, createdInviteLink.path)
    try {
      await navigator.clipboard.writeText(url)
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: notificationText('adminSignupInviteCopied') }))
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminSignupInviteCopyFailed') }))
    }
  }, [createdInviteLink])

  const revokeInviteLink = useCallback(
    async (link: AdminInviteLinkView) => {
      const label = link.label ? escapeHtmlString(link.label) : undefined
      const confirmed = await confirmDialog({
        title: () => notificationText('adminSignupRevokeTitle'),
        text: label
          ? () => notificationText('adminSignupRevokeNamedPrompt', { label })
          : () => notificationText('adminSignupRevokePrompt'),
        confirmButtonText: () => notificationText('adminSignupRevokeLabel'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      setRevokingInviteUuid(link.uuid)
      try {
        const response = await application.legacyApi.adminRevokeInviteLink(link.uuid)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminSignupInviteRevokeFailed'),
          }))
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText('adminSignupInviteRevoked'),
        }))
        void loadInviteLinks()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminSignupInviteRevokeFailed'),
        }))
      } finally {
        setRevokingInviteUuid(null)
      }
    },
    [application, noteIfForbidden, loadInviteLinks],
  )

  // Standard Red Notes: APPROVAL QUEUE actions. Approve flips the access gate;
  // Reject hard-deletes the pending row (confirmed). Both refresh the list.
  const approvePendingUser = useCallback(
    async (row: AdminPendingUserRow) => {
      setPendingActionInFlight(`approve:${row.uuid}`)
      try {
        const response = await application.legacyApi.approveUser(row.uuid)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminSignupApprovalFailed', { email: row.email }),
          }))
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText('adminSignupApproved', { email: row.email }),
        }))
        void loadPendingUsers()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminSignupApprovalFailed', { email: row.email }),
        }))
      } finally {
        setPendingActionInFlight(null)
      }
    },
    [application, noteIfForbidden, loadPendingUsers],
  )

  const rejectPendingUser = useCallback(
    async (row: AdminPendingUserRow) => {
      const confirmed = await confirmDialog({
        title: () => notificationText('adminSignupRejectTitle'),
        text: () => notificationText('adminSignupRejectPrompt', { email: escapeHtmlString(row.email) }),
        confirmButtonText: () => notificationText('adminSignupRejectSignup'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      setPendingActionInFlight(`reject:${row.uuid}`)
      try {
        const response = await application.legacyApi.rejectUser(row.uuid)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminSignupRejectionFailed', { email: row.email }),
          }))
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText('adminSignupRejected', { email: row.email }),
        }))
        void loadPendingUsers()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminSignupRejectionFailed', { email: row.email }),
        }))
      } finally {
        setPendingActionInFlight(null)
      }
    },
    [application, noteIfForbidden, loadPendingUsers],
  )

  // Standard Red Notes: runtime LOG VERBOSITY (t50). Saves immediately on change;
  // the server applies it to the gateway + auth loggers within the poll interval.
  const saveLoggingLevel = useCallback(
    async (level: string) => {
      await saveServerSettings({ logging: { level } }, () => notificationText('adminLoggingSaved', { level }))
    },
    [saveServerSettings],
  )

  // Standard Red Notes: OCR + workflows save handlers. A blank text/number field
  // saves as `null` (clear the override → fall back to env/default); a non-empty
  // number field must be an integer.
  const parseIntegerOrClear = useCallback((raw: string): number | null | undefined => {
    const trimmed = raw.trim()
    if (trimmed === '') {
      return null
    }
    const value = Number(trimmed)
    return Number.isInteger(value) ? value : undefined
  }, [])

  const toggleOcrServerEnabled = useCallback(
    async (nextValue: boolean) => {
      await saveServerSettings({ ocr: { serverEnabled: nextValue } }, () =>
        notificationText(nextValue ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminSecurityOcr'),
        }),
      )
    },
    [saveServerSettings],
  )

  const toggleOcrClientEnabled = useCallback(
    async (nextValue: boolean) => {
      await saveServerSettings({ ocr: { clientEnabled: nextValue } }, () =>
        notificationText(nextValue ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminIntegrationBrowser'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveOcrDefaultLanguage = useCallback(async () => {
    const trimmed = ocrDefaultLanguage.trim()
    await saveServerSettings({ ocr: { defaultLanguage: trimmed === '' ? null : trimmed } }, () =>
      notificationText(trimmed === '' ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminIntegrationServerLanguage'),
      }),
    )
  }, [ocrDefaultLanguage, saveServerSettings])

  const saveOcrClientDefaultLanguage = useCallback(async () => {
    const trimmed = ocrClientDefaultLanguage.trim()
    await saveServerSettings({ ocr: { clientDefaultLanguage: trimmed === '' ? null : trimmed } }, () =>
      notificationText(trimmed === '' ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminIntegrationBrowserLanguage'),
      }),
    )
  }, [ocrClientDefaultLanguage, saveServerSettings])

  const saveOcrMaxPages = useCallback(async () => {
    const value = parseIntegerOrClear(ocrMaxPages)
    if (value === undefined) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminIntegrationMaxPagesError'),
      }))
      return
    }
    await saveServerSettings({ ocr: { maxPages: value } }, () =>
      notificationText(value === null ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminIntegrationMaxPages'),
      }),
    )
  }, [ocrMaxPages, parseIntegerOrClear, saveServerSettings])

  const saveOcrMaxImageBytes = useCallback(async () => {
    const value = parseIntegerOrClear(ocrMaxImageBytes)
    if (value === undefined) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminIntegrationMaxBytesError'),
      }))
      return
    }
    await saveServerSettings({ ocr: { maxImageBytes: value } }, () =>
      notificationText(value === null ? 'adminSignupCleared' : 'adminSignupSaved', {
        setting: notificationText('adminIntegrationMaxBytes'),
      }),
    )
  }, [ocrMaxImageBytes, parseIntegerOrClear, saveServerSettings])

  const toggleWorkflowsEnabled = useCallback(
    async (nextValue: boolean) => {
      await saveServerSettings({ workflows: { enabled: nextValue } }, () =>
        notificationText(nextValue ? 'adminSignupOn' : 'adminSignupOff', {
          setting: notificationText('adminIntegrationWorkflowService'),
        }),
      )
    },
    [saveServerSettings],
  )

  const saveWorkflowsPublicUrl = useCallback(async () => {
    const trimmed = workflowsPublicUrl.trim()
    if (trimmed === '') {
      await saveServerSettings({ workflows: { publicUrl: null } }, () =>
        notificationText('adminSignupCleared', { setting: notificationText('adminIntegrationPublicUrl') }),
      )
      return
    }
    const apiHost = application.getHost.execute().getValue()
    const browserOrigin = typeof window === 'undefined' ? null : window.location.origin
    const safeUrl = resolveWorkflowsPublicUrl(trimmed, apiHost, browserOrigin)
    if (!safeUrl) {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: notificationText('adminIntegrationPublicUrlError'),
      }))
      return
    }
    await saveServerSettings({ workflows: { publicUrl: safeUrl } }, () =>
      notificationText('adminSignupSaved', { setting: notificationText('adminIntegrationPublicUrl') }),
    )
  }, [application, workflowsPublicUrl, saveServerSettings])

  const toggleRegistration = useCallback(
    async (nextValue: boolean) => {
      const previous = registrationDisabled
      setRegistrationDisabled(nextValue)
      try {
        const response = await application.legacyApi.adminSetRegistrationFlag(nextValue)
        if (isErrorResponse(response)) {
          setRegistrationDisabled(previous)
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminRegistrationUpdateFailed'),
          }))
        }
      } catch (error) {
        console.error(error)
        setRegistrationDisabled(previous)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminRegistrationUpdateFailed'),
        }))
      }
    },
    [application, registrationDisabled],
  )

  const masterSwitches = serverStatus?.masterSwitches
  const gatewayRedis = serverStatus?.health?.gateway?.redis
  const auth = serverStatus?.health?.auth
  const services = serverStatus?.services ?? []
  const network = serverStatus?.network

  return (
    <>
      <PreferencesSegment>
        <AdminNotice message={settingsError} />
        <Title>{settingsText('adminServer')}</Title>
        <Text>{settingsText('adminServerIntroduction')}</Text>
        <div className="border-border mt-3 overflow-x-auto border-b">
          <TabList state={subTab} className="flex min-w-max whitespace-nowrap">
            <Tab id="general" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="tune" size="medium" />
              {settingsText('preferences:general')}
            </Tab>
            <Tab id="registration" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="user-switch" size="medium" />
              {settingsText('adminRegistrationTab')}
            </Tab>
            <Tab id="health" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="server" size="medium" />
              {settingsText('adminServerHealthTab')}
            </Tab>
            <Tab id="integrations" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="dashboard" size="medium" />
              {settingsText('adminServerIntegrationsTab')}
            </Tab>
            <Tab id="email-delivery" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="email" size="medium" />
              {settingsText('adminProfilesEmailDelivery')}
            </Tab>
            <Tab id="logging" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="list-bulleted" size="medium" />
              {settingsText('adminServerLoggingTab')}
            </Tab>
            <Tab id="app-policies" className="inline-flex items-center gap-1.5 !text-xs">
              {settingsText('applicationPolicies')}
            </Tab>
            <Tab id="branding" className="inline-flex items-center gap-1.5 !text-xs">
              {settingsText('brandingTitle')}
            </Tab>
            <Tab id="revisions" className="inline-flex items-center gap-1.5 !text-xs">
              {settingsText('notes:openRevisionHistory')}
            </Tab>
          </TabList>
        </div>
      </PreferencesSegment>

      {/* ================= HEALTH & SERVICES ================= */}
      <TabPanel state={subTab} id="health">
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <Title>{settingsText('adminServerHealthTitle')}</Title>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                label={settingsText(healthReportCopied ? 'common:copied' : 'syncDiagCopy')}
                onClick={() => void copyHealthReport()}
                disabled={statusLoading}
              />
              <Button
                label={settingsText('adminServerRefresh')}
                onClick={() => void loadServerStatus()}
                disabled={statusLoading}
              />
            </div>
          </div>
          <Text>{settingsText('adminServerHealthHelp')}</Text>
          <Text className="text-passive-1 mt-1 text-xs">{settingsText('adminServerReportHelp')}</Text>
          {statusLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : statusError ? (
            <AdminNotice message={settingsText(statusError)} />
          ) : serverStatus ? (
            <div className="mt-3 flex flex-col">
              {/* Dependency states: one per line, chip aligned right. */}
              <div className="divide-border border-border divide-y rounded border px-3">
                <StatusRow
                  name={settingsText('adminServerAuth')}
                  detail={settingsText('adminServerAuthDetails')}
                  chip={
                    <StateChip
                      state={auth ? Boolean(auth.reachable) : null}
                      on={settingsText('adminServerReachable')}
                      off={settingsText('adminServerUnreachable')}
                    />
                  }
                />
                {auth?.reachable && auth.checks && 'db' in auth.checks && (
                  <StatusRow
                    name={settingsText('adminServerDatabase')}
                    indent
                    chip={<StateChip state={auth.checks.db} />}
                  />
                )}
                {auth?.reachable && auth.checks && 'redis' in auth.checks && (
                  <StatusRow
                    name={settingsText('adminServerRedisCache')}
                    indent
                    chip={<StateChip state={auth.checks.redis} />}
                  />
                )}
                <StatusRow
                  name={settingsText('adminServerGatewayRedisCache')}
                  chip={
                    <StateChip state={gatewayRedis ?? null} unknown={settingsText('adminProfilesEmailNotConfigured')} />
                  }
                />
              </div>

              {/* Standard Red Notes: OPT-IN infrastructure container restart (Redis
                cache + MariaDB) via the locked-down docker-socket-proxy. Shown only
                when the capability is enabled AND the proxy is reachable; when
                enabled-but-unreachable it degrades to a muted note (never an error).
                When off (the default) nothing renders. */}
              {dockerControl?.available && dockerControl.containers.length > 0 ? (
                <>
                  <Subtitle className="mt-4 mb-2">{serviceText('adminServiceContainers')}</Subtitle>
                  <div className="divide-border border-border divide-y rounded border px-3">
                    {dockerControl.containers.map((container) => {
                      const rowBusy = containerActionInFlight === `container:${container}`
                      return (
                        <div key={container} className="flex items-center justify-between gap-4 py-2">
                          <div className="flex min-w-0 flex-col">
                            <Text>{dockerContainerLabel(container, serviceText)}</Text>
                            <Text className="text-passive-1 text-xs">
                              {serviceText('adminServiceDockerRestartHelp')}
                            </Text>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {rowBusy && <Spinner className="h-4 w-4" />}
                            <Button
                              small
                              colorStyle="danger"
                              label={serviceText('adminServiceRestart')}
                              disabled={rowBusy}
                              onClick={() => void runContainerRestart(container)}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <Text className="text-passive-1 mt-2 text-xs">{serviceText('adminServiceDockerWarning')}</Text>
                </>
              ) : dockerControl?.enabled && !dockerControl.available ? (
                <Text className="text-passive-1 mt-3 text-xs">{serviceText('adminServiceDockerUnavailable')}</Text>
              ) : null}

              {services.length > 0 && (
                <>
                  <Subtitle className="mt-4 mb-2">{serviceText('adminServiceServices')}</Subtitle>
                  <div className="divide-border border-border divide-y rounded border px-3">
                    {services.map((service) => {
                      const chip = (
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${serviceStatusChipClass(
                            service.status,
                          )}`}
                        >
                          {serviceStatusLabel(service.status, serviceText)}
                        </span>
                      )

                      // Controls only for allowlisted programs when supervisorctl is
                      // actually reachable. The in-process WebSocket gateway maps to
                      // the api-gateway program (serviceControlProgramFor); any other
                      // unknown row simply renders without controls.
                      const program = serviceControlProgramFor(service.name)
                      const isWsGateway = service.name === WS_GATEWAY_SERVICE
                      const canControl =
                        serviceControlSupported && serviceControlAvailable && controllablePrograms.includes(program)
                      const isGateway = program === 'api-gateway'
                      const isDown = service.status === 'down'
                      const rowBusy =
                        serviceActionInFlight !== null && serviceActionInFlight.startsWith(`${service.name}:`)
                      // Friendly label for the in-process WebSocket gateway.
                      const displayName = isWsGateway ? serviceText('adminServiceWebsocket') : service.name
                      const wsDetail = isWsGateway ? serviceText('adminServiceWebsocketDetail') : service.detail
                      const latency = formatServiceLatency(service.responseTimeMs, locale)

                      return (
                        <div key={service.name} className="flex items-center justify-between gap-4 py-2">
                          <div className="flex min-w-0 flex-col">
                            <Text>{displayName}</Text>
                            {wsDetail ? <Text className="text-passive-1 text-xs">{wsDetail}</Text> : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {latency ? (
                              <span
                                className={`text-xs tabular-nums ${serviceLatencyClass(
                                  service.responseTimeMs,
                                  service.status,
                                )}`}
                              >
                                {latency}
                              </span>
                            ) : null}
                            {chip}
                            {canControl && (
                              <div className="flex items-center gap-1">
                                {rowBusy && <Spinner className="h-4 w-4" />}
                                {/* Start only when a real (non-ws) program is down/stopped. */}
                                {isDown && !isWsGateway && (
                                  <Button
                                    small
                                    colorStyle="success"
                                    label={serviceText('adminServiceStart')}
                                    disabled={rowBusy}
                                    onClick={() => void runServiceAction(service.name, 'start')}
                                  />
                                )}
                                <Button
                                  small
                                  colorStyle="warning"
                                  label={serviceText('adminServiceRestart')}
                                  disabled={rowBusy}
                                  onClick={() => void runServiceAction(service.name, 'restart')}
                                />
                                {/* Stopping the gateway (or the in-process ws gateway) is
                                  forbidden server-side; hide it. */}
                                {!isGateway && !isDown && (
                                  <Button
                                    small
                                    colorStyle="danger"
                                    label={serviceText('adminServiceStop')}
                                    disabled={rowBusy}
                                    onClick={() => void runServiceAction(service.name, 'stop')}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {!serviceControlSupported ? (
                    <Text className="text-passive-1 mt-2 text-xs">{serviceText('adminServiceNoEndpoint')}</Text>
                  ) : !serviceControlAvailable ? (
                    <Text className="text-passive-1 mt-2 text-xs">{serviceText('adminServiceNoSupervisor')}</Text>
                  ) : (
                    <Text className="text-passive-1 mt-2 text-xs">{serviceText('adminServiceApiRestartWarn')}</Text>
                  )}
                </>
              )}
            </div>
          ) : null}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= GENERAL ================= */}
      <TabPanel state={subTab} id="general">
        <PreferencesSegment>
          <Title>{settingsText('adminServerMasterSwitches')}</Title>
          <Text>{settingsText('adminServerMasterSwitchesHelp')}</Text>
          {statusLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Text>
                  {settingsText('adminSecurityOcr')} <bdi>(OCR_SERVER_ENABLED)</bdi>
                </Text>
                <StateChip
                  state={masterSwitches ? Boolean(masterSwitches.ocrServerEnabled) : null}
                  on={settingsText('common:on')}
                  off={settingsText('common:off')}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Text>
                  {settingsText('adminSecurityWorkflows')} <bdi>(WORKFLOWS_ENABLED)</bdi>
                </Text>
                <StateChip
                  state={masterSwitches ? Boolean(masterSwitches.workflowsEnabled) : null}
                  on={settingsText('common:on')}
                  off={settingsText('common:off')}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Text>
                  {settingsText('adminSecurityAiProviders')}
                  {masterSwitches?.assistantConfigured && masterSwitches.assistantProviders?.length
                    ? ` (${masterSwitches.assistantProviders.join(', ')})`
                    : ''}
                </Text>
                <StateChip
                  state={masterSwitches ? Boolean(masterSwitches.assistantConfigured) : null}
                  on={settingsText('adminServerConfigured')}
                  off={settingsText('adminProfilesEmailNotConfigured')}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Text>
                  {settingsText('adminServerUpdateCheck')} <bdi>(UPDATE_CHECK_URL)</bdi>
                  {masterSwitches?.currentVersion && (
                    <>
                      {' · '}
                      {settingsText('adminServerCurrentVersion', { version: masterSwitches.currentVersion })}
                      {masterSwitches.currentRevision && /^[0-9a-f]{40}$/.test(masterSwitches.currentRevision) && (
                        <code className="ml-2 select-all" title={masterSwitches.currentRevision}>
                          {masterSwitches.currentRevision.slice(0, 12)}
                        </code>
                      )}
                    </>
                  )}
                </Text>
                <StateChip
                  state={masterSwitches ? Boolean(masterSwitches.updateCheckConfigured) : null}
                  on={settingsText('adminServerConfigured')}
                  off={settingsText('adminProfilesEmailNotConfigured')}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Text>
                  {settingsText('adminServerNextcloudBackups')} <bdi>(NEXTCLOUD_BACKUPS_ENABLED)</bdi>
                </Text>
                <StateChip
                  state={envFlags.nextcloudBackupsEnabled}
                  on={settingsText('common:on')}
                  off={settingsText('common:off')}
                />
              </div>
            </div>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* Standard Red Notes: read-only forwarded-client-IP resolution. These are boot
          settings (TRUST_PROXY / CLIENT_IP_HEADER) — changing them requires editing the
          server environment and redeploying. They govern how the real client IP is
          derived for rate limiting, IP allow/block lists and session security. */}
        <PreferencesSegment>
          <Title>{settingsText('adminServerClientIp')}</Title>
          <Text>{settingsText('adminServerClientIpHelp')}</Text>
          {statusLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : (
            <div className="divide-border border-border mt-3 divide-y rounded border px-3">
              <StatusRow
                name={
                  <>
                    {settingsText('adminServerTrustedProxy')} <bdi>(TRUST_PROXY)</bdi>
                  </>
                }
                detail={settingsText('adminServerTrustedProxyHelp', { header: 'X-Forwarded-*' })}
                chip={
                  <span className="bg-passive-4 text-foreground inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap">
                    {network?.trustProxy ?? settingsText('adminServerProxyDefault')}
                  </span>
                }
              />
              <StatusRow
                name={
                  <>
                    {settingsText('adminServerClientIpHeader')} <bdi>(CLIENT_IP_HEADER)</bdi>
                  </>
                }
                detail={settingsText('adminServerClientIpHeaderHelp')}
                chip={
                  <span className="bg-passive-4 text-foreground inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap">
                    {network?.clientIpHeader ?? settingsText('adminServerIpHeaderDisabled', { property: 'request.ip' })}
                  </span>
                }
              />
            </div>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Title>{settingsText('adminServerSettingsTitle')}</Title>
          <Text>{settingsText('adminServerSettingsHelp')}</Text>
          {settingsLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : settingsNotAvailable ? (
            <Text className="mt-3">
              {settingsText('adminServerSettingsUnavailable', { endpoint: '/v1/admin/server-settings' })}
            </Text>
          ) : settingsError ? (
            <>
              <div className="mt-2">
                <Button label={settingsText('adminProfilesRetry')} onClick={() => void loadServerSettings()} />
              </div>
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Subtitle>{settingsText('adminServerUpdateCheckUrl')}</Subtitle>
                  <SettingSourceChip sources={settingsSources} keys={['updateCheck.url', 'updateCheckUrl']} />
                </div>
                <Text className="mt-1 text-xs">{settingsText('adminServerUpdateCheckUrlHelp')}</Text>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    aria-label={settingsText('adminServerUpdateCheckUrl')}
                    className={{ container: 'w-96 max-w-full' }}
                    placeholder="https://example.com/releases.json"
                    value={updateCheckUrl}
                    onChange={setUpdateCheckUrl}
                    onEnter={() => void saveUpdateCheckUrl()}
                    disabled={settingsSaving}
                  />
                  <Button
                    label={settingsText(settingsSaving ? 'adminProfilesSaving' : 'common:save')}
                    onClick={() => void saveUpdateCheckUrl()}
                    disabled={settingsSaving}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <Subtitle>{settingsText('adminServerPluginsRepo')}</Subtitle>
                  <SettingSourceChip sources={settingsSources} keys={['plugins.repoUrl', 'pluginsRepoUrl']} />
                </div>
                <Text className="mt-1 text-xs">
                  {settingsText('adminServerPluginsRepoHelp', { file: 'packages.json' })}
                </Text>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    aria-label={settingsText('adminServerPluginsRepo')}
                    className={{ container: 'w-96 max-w-full' }}
                    placeholder="https://raw.githubusercontent.com/standardnotes/plugins/main/cdn/dist"
                    value={pluginsRepoUrl}
                    onChange={setPluginsRepoUrl}
                    onEnter={() => void savePluginsRepoUrl()}
                    disabled={settingsSaving}
                  />
                  <Button
                    label={settingsText(settingsSaving ? 'adminProfilesSaving' : 'common:save')}
                    onClick={() => void savePluginsRepoUrl()}
                    disabled={settingsSaving}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 flex-col">
                  <div className="flex items-center gap-2">
                    <Subtitle>{settingsText('adminServerPluginSameOrigin')}</Subtitle>
                    <SettingSourceChip
                      sources={settingsSources}
                      keys={['plugins.sameOriginRendering', 'pluginsSameOriginRendering']}
                    />
                  </div>
                  <Text className="mt-1 text-xs">
                    {settingsText('adminServerPluginSameOriginHelp', {
                      endpoint: '/v1/plugins/component/…',
                      directive: "frame-src 'self'",
                    })}
                  </Text>
                </div>
                {settingsSaving ? (
                  <Spinner className="h-5 w-5 shrink-0" />
                ) : (
                  <Switch
                    aria-label={settingsText('adminServerPluginSameOrigin')}
                    checked={Boolean(serverSettings?.plugins?.sameOriginRendering)}
                    onChange={(checked) => void togglePluginsSameOriginRendering(checked)}
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 flex-col">
                  <div className="flex items-center gap-2">
                    <Subtitle>{settingsText('adminServerNextcloudBackups')}</Subtitle>
                    <SettingSourceChip
                      sources={settingsSources}
                      keys={['nextcloudBackups.enabled', 'nextcloudBackupsEnabled']}
                    />
                  </div>
                  <Text className="mt-1 text-xs">{settingsText('adminServerNextcloudHelp')}</Text>
                </div>
                {settingsSaving ? (
                  <Spinner className="h-5 w-5 shrink-0" />
                ) : (
                  <Switch
                    aria-label={settingsText('adminServerNextcloudBackups')}
                    checked={Boolean(serverSettings?.nextcloudBackups?.enabled)}
                    onChange={(checked) => void toggleNextcloudBackups(checked)}
                  />
                )}
              </div>
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= REGISTRATION & SIGNUPS ================= */}
      <TabPanel state={subTab} id="registration">
        <PreferencesSegment>
          <Title>{settingsText('adminRegistrationTitle')}</Title>
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <Subtitle>{settingsText('adminRegistrationDisable')}</Subtitle>
              <Text>{settingsText('adminRegistrationDisableHelp', { variable: 'DISABLE_USER_REGISTRATION' })}</Text>
              {envFlags.registrationDisabled !== null && (
                <Text>
                  {settingsText(
                    envFlags.registrationDisabled
                      ? 'adminRegistrationEnvironmentBlocked'
                      : 'adminRegistrationEnvironmentUnset',
                  )}
                </Text>
              )}
            </div>
            {registrationLoading ? (
              <Spinner className="h-5 w-5" />
            ) : (
              <Switch
                aria-label={settingsText('adminRegistrationDisable')}
                checked={registrationDisabled}
                onChange={(checked) => void toggleRegistration(checked)}
              />
            )}
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        <PreferencesSegment>
          <Title>{registrationText('adminSignupPolicy')}</Title>
          <Text>{registrationText('adminSignupPolicyHelp')}</Text>
          {settingsLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : settingsNotAvailable ? (
            <Text className="mt-3">{registrationText('adminSignupPolicyUnavailable')}</Text>
          ) : settingsError ? (
            <>
              <div className="mt-2">
                <Button label={registrationText('adminProfilesRetry')} onClick={() => void loadServerSettings()} />
              </div>
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-4">
              {/* --- Registration policy (default role + email-domain policy) --- */}
              <div className="flex flex-col gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Subtitle>{registrationText('adminSignupRole')}</Subtitle>
                    <SettingSourceChip sources={settingsSources} keys={['registration.defaultRole']} />
                  </div>
                  <Text className="mt-1 text-xs">{registrationText('adminSignupRoleHelp')}</Text>
                  <div className="mt-2 w-96 max-w-full">
                    <Dropdown
                      label={registrationText('adminSignupRole')}
                      items={(
                        serverSettings?.registration?.assignableRoles ?? ['CORE_USER', 'PRO_USER', 'VAULTS_USER']
                      ).map((role) => ({ label: registrationRoleLabel(role), value: role }))}
                      value={serverSettings?.registration?.defaultRole ?? 'CORE_USER'}
                      onChange={(role) => void saveRegistrationDefaultRole(role)}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <Subtitle>{registrationText('adminSignupEmailDomainPolicy')}</Subtitle>
                    <SettingSourceChip sources={settingsSources} keys={['registration.domainMode']} />
                  </div>
                  <Text className="mt-1 text-xs">{registrationText('adminSignupDomainPolicyHelp')}</Text>
                  <div className="mt-2 w-96 max-w-full">
                    <Dropdown
                      label={registrationText('adminSignupEmailDomainMode')}
                      items={REGISTRATION_DOMAIN_MODE_ITEMS.map(({ key, value }) => ({
                        label: registrationText(key),
                        value,
                      }))}
                      value={serverSettings?.registration?.domainMode ?? 'off'}
                      onChange={(mode) => void saveRegistrationDomainMode(mode)}
                      disabled={settingsSaving}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Text className="text-passive-1 text-xs font-medium">{registrationText('adminSignupDomains')}</Text>
                    <SettingSourceChip sources={settingsSources} keys={['registration.domainList']} />
                  </div>
                  <textarea
                    className="border-border bg-default text-foreground mt-1 h-24 w-96 max-w-full rounded border p-2 text-sm"
                    placeholder={'example.com\npartner.org'}
                    value={domainListText}
                    onChange={(event) => setDomainListText(event.target.value)}
                    disabled={settingsSaving}
                  />
                  <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupDomainListHelp')}</Text>
                  <div className="mt-2">
                    <Button
                      label={
                        settingsSaving
                          ? registrationText('adminProfilesSaving')
                          : registrationText('adminSignupSaveDomains')
                      }
                      onClick={() => void saveRegistrationDomainList()}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>

                {/* Standard Red Notes: SIGNUP CAPS (t50). Admin-owned overlay keys
                  enforced auth-side; a max of 0/blank = unlimited. */}
                <div className="border-border border-t pt-4">
                  <Subtitle>{registrationText('adminSignupSignupCaps')}</Subtitle>
                  <Text className="mt-1 text-xs">{registrationText('adminSignupCapsHelp')}</Text>

                  <div className="mt-3 flex flex-col gap-4">
                    {/* Per-IP cap + window */}
                    <div>
                      <div className="flex items-center gap-2">
                        <Text className="text-passive-1 text-xs font-medium">
                          {registrationText('adminSignupIpCap')}
                        </Text>
                        <SettingSourceChip sources={settingsSources} keys={['registration.signupsPerIpMax']} />
                      </div>
                      <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupIpCapHelp')}</Text>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <DecoratedInput
                          className={{ container: 'w-32 max-w-full' }}
                          placeholder={registrationText('adminSignupUnlimited')}
                          value={signupsPerIpMax}
                          onChange={setSignupsPerIpMax}
                          onEnter={() => void saveSignupsPerIpMax()}
                          disabled={settingsSaving}
                        />
                        <Button
                          label={
                            settingsSaving ? registrationText('adminProfilesSaving') : registrationText('common:save')
                          }
                          onClick={() => void saveSignupsPerIpMax()}
                          disabled={settingsSaving}
                        />
                        <Text className="text-passive-1 text-xs">{registrationText('adminSignupWithin')}</Text>
                        <DecoratedInput
                          className={{ container: 'w-24 max-w-full' }}
                          placeholder="24"
                          value={signupsPerIpWindowHours}
                          onChange={setSignupsPerIpWindowHours}
                          onEnter={() => void saveSignupsPerIpWindow()}
                          disabled={settingsSaving}
                        />
                        <Text className="text-passive-1 text-xs">{registrationText('adminSignupHours')}</Text>
                        <Button
                          label={
                            settingsSaving
                              ? registrationText('adminProfilesSaving')
                              : registrationText('adminSignupSaveWindow')
                          }
                          onClick={() => void saveSignupsPerIpWindow()}
                          disabled={settingsSaving}
                        />
                        <SettingSourceChip sources={settingsSources} keys={['registration.signupsPerIpWindowHours']} />
                      </div>
                    </div>

                    {/* Per-week global cap */}
                    <div>
                      <div className="flex items-center gap-2">
                        <Text className="text-passive-1 text-xs font-medium">
                          {registrationText('adminSignupWeekCap')}
                        </Text>
                        <SettingSourceChip sources={settingsSources} keys={['registration.signupsPerWeekMax']} />
                      </div>
                      <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupWeekCapHelp')}</Text>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <DecoratedInput
                          className={{ container: 'w-40 max-w-full' }}
                          placeholder={registrationText('adminSignupUnlimited')}
                          value={signupsPerWeekMax}
                          onChange={setSignupsPerWeekMax}
                          onEnter={() => void saveSignupsPerWeekMax()}
                          disabled={settingsSaving}
                        />
                        <Button
                          label={
                            settingsSaving ? registrationText('adminProfilesSaving') : registrationText('common:save')
                          }
                          onClick={() => void saveSignupsPerWeekMax()}
                          disabled={settingsSaving}
                        />
                      </div>
                    </div>

                    {/* Per-device SOFT cap + window */}
                    <div>
                      <div className="flex items-center gap-2">
                        <Text className="text-passive-1 text-xs font-medium">
                          {registrationText('adminSignupDeviceCap')}
                        </Text>
                        <SettingSourceChip sources={settingsSources} keys={['registration.signupsPerDeviceMax']} />
                      </div>
                      <Text className="text-passive-1 mt-1 text-xs">
                        {registrationText('adminSignupDeviceCapHelp')}
                      </Text>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <DecoratedInput
                          className={{ container: 'w-32 max-w-full' }}
                          placeholder={registrationText('adminSignupUnlimited')}
                          value={signupsPerDeviceMax}
                          onChange={setSignupsPerDeviceMax}
                          onEnter={() => void saveSignupsPerDeviceMax()}
                          disabled={settingsSaving}
                        />
                        <Button
                          label={
                            settingsSaving ? registrationText('adminProfilesSaving') : registrationText('common:save')
                          }
                          onClick={() => void saveSignupsPerDeviceMax()}
                          disabled={settingsSaving}
                        />
                        <Text className="text-passive-1 text-xs">{registrationText('adminSignupWithin')}</Text>
                        <DecoratedInput
                          className={{ container: 'w-24 max-w-full' }}
                          placeholder="24"
                          value={signupsPerDeviceWindowHours}
                          onChange={setSignupsPerDeviceWindowHours}
                          onEnter={() => void saveSignupsPerDeviceWindow()}
                          disabled={settingsSaving}
                        />
                        <Text className="text-passive-1 text-xs">{registrationText('adminSignupHours')}</Text>
                        <Button
                          label={
                            settingsSaving
                              ? registrationText('adminProfilesSaving')
                              : registrationText('adminSignupSaveWindow')
                          }
                          onClick={() => void saveSignupsPerDeviceWindow()}
                          disabled={settingsSaving}
                        />
                        <SettingSourceChip
                          sources={settingsSources}
                          keys={['registration.signupsPerDeviceWindowHours']}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Standard Red Notes: EMAIL CONFIRMATION (part 2). OFF by default. */}
                <div className="border-border border-t pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Subtitle>{registrationText('adminSignupEmailConfirmation')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['registration.emailConfirmationEnabled']} />
                    </div>
                    <Switch
                      checked={Boolean(serverSettings?.registration?.emailConfirmationEnabled)}
                      onChange={(checked) => void saveEmailConfirmationEnabled(checked)}
                    />
                  </div>
                  <Text className="mt-1 text-xs">{registrationText('adminSignupEmailConfirmationHelp')}</Text>

                  {serverSettings?.registration?.emailConfirmationEnabled && (
                    <div className="mt-4 flex flex-col gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <Text className="text-passive-1 text-xs font-medium">
                            {registrationText('adminSignupGatingMode')}
                          </Text>
                          <SettingSourceChip
                            sources={settingsSources}
                            keys={['registration.emailConfirmationGating']}
                          />
                        </div>
                        <div className="mt-1 w-96 max-w-full">
                          <Dropdown
                            label={registrationText('adminSignupConfirmationGatingMode')}
                            items={(serverSettings?.registration?.gatingModes ?? ['block_signin', 'warn']).map(
                              (mode) => ({
                                label:
                                  mode === 'block_signin'
                                    ? registrationText('adminSignupBlockSignin')
                                    : registrationText('adminSignupWarnSignin'),
                                value: mode,
                              }),
                            )}
                            value={serverSettings?.registration?.emailConfirmationGating ?? 'block_signin'}
                            onChange={(mode) => void saveEmailConfirmationGating(mode)}
                            disabled={settingsSaving}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <Text className="text-passive-1 text-xs font-medium">
                            {registrationText('adminSignupWebUrl')}
                          </Text>
                          <SettingSourceChip
                            sources={settingsSources}
                            keys={['registration.emailConfirmationBaseUrl']}
                          />
                        </div>
                        <input
                          type="url"
                          className="border-border bg-default text-foreground mt-1 w-96 max-w-full rounded border p-2 text-sm"
                          placeholder="https://notes.example.com"
                          value={confirmationBaseUrl}
                          onChange={(event) => setConfirmationBaseUrl(event.target.value)}
                          disabled={settingsSaving}
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <Text className="text-passive-1 text-xs font-medium">
                            {registrationText('adminSignupEmailSubject')}
                          </Text>
                          <SettingSourceChip
                            sources={settingsSources}
                            keys={['registration.emailConfirmationSubject']}
                          />
                        </div>
                        <input
                          type="text"
                          className="border-border bg-default text-foreground mt-1 w-96 max-w-full rounded border p-2 text-sm"
                          value={confirmationSubject}
                          onChange={(event) => setConfirmationSubject(event.target.value)}
                          disabled={settingsSaving}
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <Text className="text-passive-1 text-xs font-medium">
                            {registrationText('adminSignupEmailBody')}
                          </Text>
                          <SettingSourceChip sources={settingsSources} keys={['registration.emailConfirmationBody']} />
                        </div>
                        <textarea
                          className="border-border bg-default text-foreground mt-1 h-32 w-96 max-w-full rounded border p-2 text-sm"
                          value={confirmationBody}
                          onChange={(event) => setConfirmationBody(event.target.value)}
                          disabled={settingsSaving}
                        />
                        <Text className="text-passive-1 mt-1 text-xs">
                          <Trans
                            t={settingsText}
                            i18nKey="adminSignupEmailBodyHelp"
                            defaults={englishRegistration.adminSignupEmailBodyHelp}
                            components={{ token: <code>{'{{confirmation_url}}'}</code> }}
                          />
                        </Text>
                      </div>

                      <div>
                        <Button
                          label={
                            settingsSaving
                              ? registrationText('adminProfilesSaving')
                              : registrationText('adminSignupSaveConfirmation')
                          }
                          onClick={() => void saveEmailConfirmationTemplates()}
                          disabled={settingsSaving}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* ===== Standard Red Notes: INVITE-ONLY signups + invite links (t69) ===== */}
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Title>{registrationText('adminSignupInviteOnly')}</Title>
              <SettingSourceChip sources={settingsSources} keys={['registration.inviteOnly']} />
            </div>
            {settingsLoading ? (
              <Spinner className="h-5 w-5" />
            ) : settingsNotAvailable ? null : (
              <Switch
                checked={Boolean(serverSettings?.registration?.inviteOnly)}
                onChange={(checked) => void saveInviteOnly(checked)}
              />
            )}
          </div>
          <Text className="mt-1 text-xs">{registrationText('adminSignupInviteOnlyHelp')}</Text>

          <Subtitle className="mt-4">{registrationText('adminSignupCreateInviteHeading')}</Subtitle>
          {inviteLinksNotAvailable ? (
            <Text className="text-passive-1 mt-2 text-xs">{registrationText('adminSignupInviteUnavailable')}</Text>
          ) : (
            <>
              <Text className="mt-1 text-xs">{registrationText('adminSignupInviteCreateHelp')}</Text>
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-passive-1 flex flex-col text-xs">
                    {registrationText('adminSignupMaxUses')}
                    <DecoratedInput
                      className={{ container: 'mt-1 w-28' }}
                      placeholder="1"
                      value={inviteForm.maxUses}
                      onChange={(maxUses) => setInviteForm((form) => ({ ...form, maxUses }))}
                      disabled={creatingInviteLink}
                    />
                  </label>
                  <label className="text-passive-1 flex flex-col text-xs">
                    {registrationText('adminSignupInviteExpiry')}
                    <DecoratedInput
                      className={{ container: 'mt-1 w-44' }}
                      placeholder={registrationText('adminSignupNever')}
                      value={inviteForm.expiresInHours}
                      onChange={(expiresInHours) => setInviteForm((form) => ({ ...form, expiresInHours }))}
                      disabled={creatingInviteLink}
                    />
                  </label>
                </div>
                <label className="text-passive-1 flex flex-col text-xs">
                  {registrationText('adminSignupInviteLabel')}
                  <DecoratedInput
                    className={{ container: 'mt-1 w-96 max-w-full' }}
                    placeholder={registrationText('adminSignupInviteExample')}
                    value={inviteForm.label}
                    onChange={(label) => setInviteForm((form) => ({ ...form, label }))}
                    disabled={creatingInviteLink}
                  />
                </label>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="text-passive-1 flex flex-col text-xs">
                    {registrationText('adminSignupInviteRole')}
                    <div className="mt-1 w-64 max-w-full">
                      <Dropdown
                        label={registrationText('adminSignupInviteRole')}
                        items={[
                          { label: registrationText('adminSignupInstanceRole'), value: '' },
                          ...(
                            serverSettings?.registration?.assignableRoles ?? ['CORE_USER', 'PRO_USER', 'VAULTS_USER']
                          ).map((role) => ({ label: registrationRoleLabel(role), value: role })),
                        ]}
                        value={inviteForm.defaultRole}
                        onChange={(defaultRole) => setInviteForm((form) => ({ ...form, defaultRole }))}
                        disabled={creatingInviteLink}
                      />
                    </div>
                  </div>
                  <label className="text-passive-1 flex flex-col text-xs">
                    {registrationText('adminSignupDomainLockOptional')}
                    <DecoratedInput
                      className={{ container: 'mt-1 w-64 max-w-full' }}
                      placeholder="example.com"
                      value={inviteForm.allowedDomain}
                      onChange={(allowedDomain) => setInviteForm((form) => ({ ...form, allowedDomain }))}
                      disabled={creatingInviteLink}
                    />
                  </label>
                </div>
                <div>
                  <Button
                    primary
                    label={
                      creatingInviteLink
                        ? registrationText('adminSignupCreating')
                        : registrationText('adminSignupCreateInvite')
                    }
                    onClick={() => void createInviteLink()}
                    disabled={creatingInviteLink}
                  />
                </div>
              </div>

              {/* The ONE-TIME URL panel: the raw token is only ever available here. */}
              {createdInviteLink && (
                <div className="border-info bg-info-backdrop mt-4 rounded border p-3">
                  <div className="flex items-center gap-2">
                    <Icon type="info" size="medium" className="text-info" />
                    <Subtitle>{registrationText('adminSignupCopyOnce')}</Subtitle>
                  </div>
                  <Text className="mt-1 text-xs">{registrationText('adminSignupInviteSecretHelp')}</Text>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="border-border bg-default text-foreground max-w-full overflow-x-auto rounded border px-2 py-1 text-xs whitespace-nowrap">
                      {inviteLinkAbsoluteUrl(window.location.origin, createdInviteLink.path)}
                    </code>
                    <Button
                      label={registrationText('adminSignupCopyUrl')}
                      onClick={() => void copyCreatedInviteUrl()}
                    />
                    <Button label={registrationText('adminSignupDismiss')} onClick={() => setCreatedInviteLink(null)} />
                  </div>
                </div>
              )}

              <Subtitle className="mt-5">{registrationText('adminSignupExistingLinks')}</Subtitle>
              {inviteLinksLoading ? (
                <Spinner className="mt-2 h-5 w-5" />
              ) : inviteLinks.length === 0 ? (
                <Text className="text-passive-1 mt-2 text-xs">{registrationText('adminSignupNoInviteLinks')}</Text>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[40rem] text-left text-sm">
                    <thead>
                      <tr className="border-border text-passive-1 border-b text-xs">
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupLabel')}</th>
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupUses')}</th>
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupStatus')}</th>
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupExpires')}</th>
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupDomainLock')}</th>
                        <th className="py-2 pr-3 font-medium">{registrationText('adminSignupCreated')}</th>
                        <th className="py-2 pr-3 font-medium"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-border divide-y">
                      {inviteLinks.map((link) => {
                        const rowBusy = revokingInviteUuid === link.uuid
                        return (
                          <tr key={link.uuid}>
                            <td className="py-2 pr-3">{link.label && link.label.trim() !== '' ? link.label : '—'}</td>
                            <td className="py-2 pr-3 tabular-nums">
                              {inviteLinkUsesLabel(link.usedCount, link.maxUses, locale)}
                            </td>
                            <td className="py-2 pr-3">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${inviteLinkStatusChipClass(
                                  link.status,
                                )}`}
                              >
                                {Object.hasOwn(INVITE_STATUS_KEYS, link.status)
                                  ? registrationText(INVITE_STATUS_KEYS[link.status])
                                  : (link.status ?? registrationText('adminSignupUnknown'))}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-xs">
                              {formatInviteLinkDate(link.expiresAt, registrationText('adminSignupNever'), locale)}
                            </td>
                            <td className="py-2 pr-3 text-xs">
                              {link.allowedDomain && link.allowedDomain.trim() !== '' ? link.allowedDomain : '—'}
                            </td>
                            <td className="py-2 pr-3 text-xs">{formatInviteLinkDate(link.createdAt, '—', locale)}</td>
                            <td className="py-2 pr-3">
                              {link.status !== 'revoked' && (
                                <div className="flex items-center gap-2">
                                  {rowBusy && <Spinner className="h-4 w-4" />}
                                  <Button
                                    small
                                    colorStyle="danger"
                                    label={registrationText('adminSignupRevoke')}
                                    disabled={rowBusy}
                                    onClick={() => void revokeInviteLink(link)}
                                  />
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* ===== Standard Red Notes: APPROVAL QUEUE (t69) ===== */}
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Title>{registrationText('adminSignupQueue')}</Title>
              <SettingSourceChip sources={settingsSources} keys={['registration.approvalRequired']} />
            </div>
            {settingsLoading ? (
              <Spinner className="h-5 w-5" />
            ) : settingsNotAvailable ? null : (
              <Switch
                checked={Boolean(serverSettings?.registration?.approvalRequired)}
                onChange={(checked) => void saveApprovalRequired(checked)}
              />
            )}
          </div>
          <Text className="mt-1 text-xs">{registrationText('adminSignupQueueHelp')}</Text>

          <Subtitle className="mt-4">{registrationText('adminSignupPending')}</Subtitle>
          {pendingUsersNotAvailable ? (
            <Text className="text-passive-1 mt-2 text-xs">{registrationText('adminSignupQueueUnavailable')}</Text>
          ) : pendingUsersLoading ? (
            <Spinner className="mt-2 h-5 w-5" />
          ) : pendingUsers.length === 0 ? (
            <Text className="text-passive-1 mt-2 text-xs">{registrationText('adminSignupNoPending')}</Text>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead>
                  <tr className="border-border text-passive-1 border-b text-xs">
                    <th className="py-2 pr-3 font-medium">{registrationText('account:email')}</th>
                    <th className="py-2 pr-3 font-medium">{registrationText('adminSignupRequested')}</th>
                    <th className="py-2 pr-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {pendingUsers.map((row) => {
                    const approveBusy = pendingActionInFlight === `approve:${row.uuid}`
                    const rejectBusy = pendingActionInFlight === `reject:${row.uuid}`
                    const rowBusy = approveBusy || rejectBusy
                    return (
                      <tr key={row.uuid}>
                        <td className="py-2 pr-3">{row.email}</td>
                        <td className="py-2 pr-3 text-xs">{formatInviteLinkDate(row.createdAt, '—', locale)}</td>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2">
                            {rowBusy && <Spinner className="h-4 w-4" />}
                            <Button
                              small
                              colorStyle="success"
                              label={registrationText('adminSignupApprove')}
                              disabled={rowBusy}
                              onClick={() => void approvePendingUser(row)}
                            />
                            <Button
                              small
                              colorStyle="danger"
                              label={registrationText('adminSignupReject')}
                              disabled={rowBusy}
                              onClick={() => void rejectPendingUser(row)}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* ===== Standard Red Notes: account limits + signup window (t69) ===== */}
        <PreferencesSegment>
          <Title>{registrationText('adminSignupAccountLimits')}</Title>
          <Text>{registrationText('adminSignupAccountLimitsHelp')}</Text>
          {settingsLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : settingsNotAvailable ? (
            <Text className="mt-3">{registrationText('adminSignupAccountLimitsUnavailable')}</Text>
          ) : settingsError ? (
            <>
              <div className="mt-2">
                <Button label={registrationText('adminProfilesRetry')} onClick={() => void loadServerSettings()} />
              </div>
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-4">
              {/* Global max-total-accounts cap */}
              <div>
                <div className="flex items-center gap-2">
                  <Text className="text-passive-1 text-xs font-medium">
                    {registrationText('adminSignupMaxAccounts')}
                  </Text>
                  <SettingSourceChip sources={settingsSources} keys={['registration.maxTotalAccounts']} />
                </div>
                <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupMaxAccountsHelp')}</Text>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    className={{ container: 'w-40 max-w-full' }}
                    placeholder={registrationText('adminSignupNoCap')}
                    value={maxTotalAccounts}
                    onChange={setMaxTotalAccounts}
                    onEnter={() => void saveMaxTotalAccounts()}
                    disabled={settingsSaving}
                  />
                  <Button
                    label={settingsSaving ? registrationText('adminProfilesSaving') : registrationText('common:save')}
                    onClick={() => void saveMaxTotalAccounts()}
                    disabled={settingsSaving}
                  />
                </div>
              </div>

              {/* Signup window (UTC) */}
              <div className="border-border border-t pt-4">
                <Subtitle>{registrationText('adminSignupSignupWindow')}</Subtitle>
                <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupSignupWindowHelp')}</Text>
                <Text className="text-info mt-1 text-xs font-medium">
                  {registrationText('adminSignupBrowserUtc', { time: formatUtcClock(utcNowMs) })}
                </Text>

                <div className="mt-3 flex flex-wrap items-end gap-4">
                  <div className="text-passive-1 flex flex-col text-xs">
                    <div className="flex items-center gap-2">
                      {registrationText('adminSignupOpenTime')}
                      <SettingSourceChip sources={settingsSources} keys={['registration.signupsOpenAt']} />
                    </div>
                    <input
                      type="datetime-local"
                      aria-label={registrationText('adminSignupOpenTimeLabel')}
                      className="border-border bg-default text-foreground mt-1 rounded border p-2 text-sm"
                      value={signupsOpenAt}
                      onChange={(event) => setSignupsOpenAt(event.target.value)}
                      disabled={settingsSaving}
                    />
                    <Button
                      className="mt-2 self-start"
                      label={
                        settingsSaving
                          ? registrationText('adminProfilesSaving')
                          : registrationText('adminSignupSaveOpen')
                      }
                      onClick={() => void saveSignupsOpenAt()}
                      disabled={settingsSaving}
                    />
                  </div>
                  <div className="text-passive-1 flex flex-col text-xs">
                    <div className="flex items-center gap-2">
                      {registrationText('adminSignupCloseTime')}
                      <SettingSourceChip sources={settingsSources} keys={['registration.signupsCloseAt']} />
                    </div>
                    <input
                      type="datetime-local"
                      aria-label={registrationText('adminSignupCloseTimeLabel')}
                      className="border-border bg-default text-foreground mt-1 rounded border p-2 text-sm"
                      value={signupsCloseAt}
                      onChange={(event) => setSignupsCloseAt(event.target.value)}
                      disabled={settingsSaving}
                    />
                    <Button
                      className="mt-2 self-start"
                      label={
                        settingsSaving
                          ? registrationText('adminProfilesSaving')
                          : registrationText('adminSignupSaveClose')
                      }
                      onClick={() => void saveSignupsCloseAt()}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>
              </div>

              {/* Per-user self-serve invite quota */}
              <div className="border-border border-t pt-4">
                <div className="flex items-center gap-2">
                  <Text className="text-passive-1 text-xs font-medium">
                    {registrationText('adminSignupInvitesPerUser')}
                  </Text>
                  <SettingSourceChip sources={settingsSources} keys={['registration.invitesPerUser']} />
                </div>
                <Text className="text-passive-1 mt-1 text-xs">{registrationText('adminSignupPerUserHelp')}</Text>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    className={{ container: 'w-40 max-w-full' }}
                    placeholder={registrationText('adminSignupDisabled')}
                    value={invitesPerUser}
                    onChange={setInvitesPerUser}
                    onEnter={() => void saveInvitesPerUser()}
                    disabled={settingsSaving}
                  />
                  <Button
                    label={settingsSaving ? registrationText('adminProfilesSaving') : registrationText('common:save')}
                    onClick={() => void saveInvitesPerUser()}
                    disabled={settingsSaving}
                  />
                </div>
              </div>
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= INTEGRATIONS ================= */}
      <TabPanel state={subTab} id="integrations">
        {settingsLoading || settingsNotAvailable || settingsError || !serverSettings ? (
          <PreferencesSegment>
            <Title>{settingsText('adminServerIntegrationsTab')}</Title>
            {settingsLoading ? (
              <SkeletonList count={3} className="mt-3" label={integrationText('adminIntegrationLoading')} />
            ) : (
              <Text className="text-passive-1 mt-3">{integrationText('adminIntegrationUnavailable')}</Text>
            )}
          </PreferencesSegment>
        ) : (
          <>
            <PreferencesSegment>
              <Title>{integrationText('adminIntegrationOcrTitle')}</Title>
              <Text>
                <Trans
                  t={settingsText}
                  i18nKey="adminIntegrationOcrOverview"
                  defaults={englishIntegrations.adminIntegrationOcrOverview}
                  components={{ server: <strong />, boundary: <strong />, browser: <strong /> }}
                />
              </Text>
              <div className="mt-3 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-2">
                      <Subtitle>{settingsText('adminSecurityOcr')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['ocr.serverEnabled']} />
                    </div>
                    <Text className="mt-1 text-xs">
                      <Trans
                        t={settingsText}
                        i18nKey="adminIntegrationServerHelp"
                        defaults={englishIntegrations.adminIntegrationServerHelp}
                        components={{ endpoint: <code>/v1/ocr/recognize</code>, flag: <bdi>OCR_SERVER_ENABLED</bdi> }}
                      />
                    </Text>
                  </div>
                  {settingsSaving ? (
                    <Spinner className="h-5 w-5 shrink-0" />
                  ) : (
                    <Switch
                      checked={Boolean(serverSettings?.ocr?.serverEnabled)}
                      aria-label={settingsText('adminSecurityOcr')}
                      onChange={(checked) => void toggleOcrServerEnabled(checked)}
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <Subtitle>{integrationText('adminIntegrationServerLanguage')}</Subtitle>
                    <SettingSourceChip sources={settingsSources} keys={['ocr.defaultLanguage']} />
                  </div>
                  <Text className="mt-1 text-xs">
                    <Trans
                      t={settingsText}
                      i18nKey="adminIntegrationLanguageHelp"
                      defaults={englishIntegrations.adminIntegrationLanguageHelp}
                      components={{ single: <code>eng</code>, multiple: <code>eng+deu</code> }}
                    />
                  </Text>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DecoratedInput
                      className={{ container: 'w-48 max-w-full' }}
                      placeholder="eng"
                      value={ocrDefaultLanguage}
                      aria-label={integrationText('adminIntegrationServerLanguage')}
                      onChange={setOcrDefaultLanguage}
                      onEnter={() => void saveOcrDefaultLanguage()}
                      disabled={settingsSaving}
                    />
                    <Button
                      label={settingsSaving ? settingsText('adminProfilesSaving') : settingsText('common:save')}
                      onClick={() => void saveOcrDefaultLanguage()}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6">
                  <div>
                    <div className="flex items-center gap-2">
                      <Subtitle>{integrationText('adminIntegrationMaxPages')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['ocr.maxPages']} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <DecoratedInput
                        className={{ container: 'w-32 max-w-full' }}
                        placeholder="50"
                        value={ocrMaxPages}
                        aria-label={integrationText('adminIntegrationMaxPages')}
                        onChange={setOcrMaxPages}
                        onEnter={() => void saveOcrMaxPages()}
                        disabled={settingsSaving}
                      />
                      <Button
                        label={settingsText('common:save')}
                        onClick={() => void saveOcrMaxPages()}
                        disabled={settingsSaving}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <Subtitle>{integrationText('adminIntegrationMaxBytes')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['ocr.maxImageBytes']} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <DecoratedInput
                        className={{ container: 'w-40 max-w-full' }}
                        placeholder="12582912"
                        value={ocrMaxImageBytes}
                        aria-label={integrationText('adminIntegrationMaxBytes')}
                        onChange={setOcrMaxImageBytes}
                        onEnter={() => void saveOcrMaxImageBytes()}
                        disabled={settingsSaving}
                      />
                      <Button
                        label={settingsText('common:save')}
                        onClick={() => void saveOcrMaxImageBytes()}
                        disabled={settingsSaving}
                      />
                    </div>
                  </div>
                </div>

                <HorizontalSeparator classes="my-1" />

                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-2">
                      <Subtitle>{integrationText('adminIntegrationBrowser')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['ocr.clientEnabled']} />
                    </div>
                    <Text className="mt-1 text-xs">
                      <Trans
                        t={settingsText}
                        i18nKey="adminIntegrationBrowserHelp"
                        defaults={englishIntegrations.adminIntegrationBrowserHelp}
                        components={{ flag: <bdi>OCR_ENABLED</bdi> }}
                        values={{ action: settingsText('files:extractTextOcr') }}
                      />
                    </Text>
                  </div>
                  {settingsSaving ? (
                    <Spinner className="h-5 w-5 shrink-0" />
                  ) : (
                    <Switch
                      checked={Boolean(serverSettings?.ocr?.clientEnabled)}
                      aria-label={integrationText('adminIntegrationBrowser')}
                      onChange={(checked) => void toggleOcrClientEnabled(checked)}
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <Subtitle>{integrationText('adminIntegrationBrowserLanguage')}</Subtitle>
                    <SettingSourceChip sources={settingsSources} keys={['ocr.clientDefaultLanguage']} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DecoratedInput
                      className={{ container: 'w-48 max-w-full' }}
                      placeholder="eng"
                      value={ocrClientDefaultLanguage}
                      aria-label={integrationText('adminIntegrationBrowserLanguage')}
                      onChange={setOcrClientDefaultLanguage}
                      onEnter={() => void saveOcrClientDefaultLanguage()}
                      disabled={settingsSaving}
                    />
                    <Button
                      label={settingsSaving ? settingsText('adminProfilesSaving') : settingsText('common:save')}
                      onClick={() => void saveOcrClientDefaultLanguage()}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>
              </div>
            </PreferencesSegment>

            <HorizontalSeparator classes="my-4" />
            <PreferencesSegment>
              <Title>{integrationText('adminIntegrationWorkflowsTitle')}</Title>
              <Text>{integrationText('adminIntegrationWorkflowsOverview')}</Text>
              <div className="mt-3 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-2">
                      <Subtitle>{integrationText('adminIntegrationWorkflowsEnabled')}</Subtitle>
                      <SettingSourceChip sources={settingsSources} keys={['workflows.enabled']} />
                    </div>
                    <Text className="mt-1 text-xs">
                      <Trans
                        t={settingsText}
                        i18nKey="adminIntegrationWorkflowsHelp"
                        defaults={englishIntegrations.adminIntegrationWorkflowsHelp}
                        components={{ flag: <bdi>WORKFLOWS_ENABLED</bdi> }}
                      />
                    </Text>
                  </div>
                  {settingsSaving ? (
                    <Spinner className="h-5 w-5 shrink-0" />
                  ) : (
                    <Switch
                      checked={Boolean(serverSettings?.workflows?.enabled)}
                      aria-label={integrationText('adminIntegrationWorkflowsEnabled')}
                      onChange={(checked) => void toggleWorkflowsEnabled(checked)}
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <Subtitle>{integrationText('adminIntegrationPublicUrl')}</Subtitle>
                    <SettingSourceChip sources={settingsSources} keys={['workflows.publicUrl']} />
                  </div>
                  <Text className="mt-1 text-xs">
                    <Trans
                      t={settingsText}
                      i18nKey="adminIntegrationPublicUrlHelp"
                      defaults={englishIntegrations.adminIntegrationPublicUrlHelp}
                      components={{
                        workflowsUrl: <bdi>WORKFLOWS_PUBLIC_URL</bdi>,
                        cookies: <bdi>COOKIE_DOMAIN</bdi>,
                        publicUrl: <bdi>PUBLIC_URL</bdi>,
                      }}
                    />
                  </Text>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DecoratedInput
                      className={{ container: 'w-96 max-w-full' }}
                      placeholder="https://automation.example.net"
                      value={workflowsPublicUrl}
                      aria-label={integrationText('adminIntegrationPublicUrl')}
                      onChange={setWorkflowsPublicUrl}
                      onEnter={() => void saveWorkflowsPublicUrl()}
                      disabled={settingsSaving}
                    />
                    <Button
                      label={settingsSaving ? settingsText('adminProfilesSaving') : settingsText('common:save')}
                      onClick={() => void saveWorkflowsPublicUrl()}
                      disabled={settingsSaving}
                    />
                  </div>
                </div>

                {serverSettings?.workflows?.legacyConfigurationPresent ? (
                  <div className="border-warning rounded border p-3" role="alert">
                    <div className="font-semibold">{integrationText('adminIntegrationLegacyTitle')}</div>
                    <Text className="mt-1 text-xs">
                      <Trans
                        t={settingsText}
                        i18nKey="adminIntegrationLegacyHelp"
                        defaults={englishIntegrations.adminIntegrationLegacyHelp}
                        components={{
                          legacyUrl: <bdi>n8nUrl</bdi>,
                          n8nUrl: <bdi>WORKFLOWS_N8N_URL</bdi>,
                          basePath: <bdi>WORKFLOWS_UI_BASE_PATH</bdi>,
                          tokenTtl: <bdi>WORKFLOWS_UI_TOKEN_TTL_SECONDS</bdi>,
                          dataPath: <bdi>WORKFLOWS_DATA_PATH</bdi>,
                        }}
                      />
                    </Text>
                  </div>
                ) : null}

                <div className="border-warning rounded border p-3">
                  <div className="font-semibold">{integrationText('adminIntegrationCredentialsTitle')}</div>
                  <Text className="mt-1 text-xs">{integrationText('adminIntegrationCredentialsHelp')}</Text>
                </div>
              </div>
            </PreferencesSegment>
          </>
        )}
      </TabPanel>

      {/* ================= EMAIL DELIVERY ================= */}
      <TabPanel state={subTab} id="email-delivery">
        <AdminEmailDeliveryTab
          application={application}
          settings={serverSettings}
          sources={settingsSources}
          loading={settingsLoading}
          unavailable={settingsNotAvailable}
          error={settingsError}
          saving={settingsSaving}
          noteIfForbidden={noteIfForbidden}
          onRetry={() => void loadServerSettings()}
          saveSettings={saveServerSettings}
        />
      </TabPanel>

      {/* ================= LOGGING ================= */}
      <TabPanel state={subTab} id="revisions">
        <PreferencesSegment>
          <Title>{settingsText('notes:openRevisionHistory')}</Title>
          <AdminRevisionPolicy application={application} noteIfForbidden={noteIfForbidden} />
        </PreferencesSegment>
      </TabPanel>
      <TabPanel state={subTab} id="app-policies">
        <AdminEditorBehavior application={application} />
      </TabPanel>
      <TabPanel state={subTab} id="branding">
        <AdminBranding application={application} noteIfForbidden={noteIfForbidden} />
      </TabPanel>
      <TabPanel state={subTab} id="logging">
        <PreferencesSegment>
          <Title>{settingsText('adminServerLoggingTab')}</Title>
          <Text>{settingsText('adminLoggingHelp')}</Text>
          {settingsLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : settingsNotAvailable ? (
            <Text className="mt-3">
              {settingsText('adminLoggingUnavailable', { endpoint: '/v1/admin/server-settings' })}
            </Text>
          ) : settingsError ? (
            <>
              <div className="mt-2">
                <Button label={settingsText('adminProfilesRetry')} onClick={() => void loadServerSettings()} />
              </div>
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Subtitle>{settingsText('adminLoggingLevel')}</Subtitle>
                  <SettingSourceChip sources={settingsSources} keys={['logging.level']} />
                </div>
                <Text className="mt-1 text-xs">
                  {settingsText('adminLoggingLevelHelp', {
                    levels: LOG_LEVEL_OPTIONS.join(', '),
                    defaultLevel: 'info',
                  })}
                </Text>
                <div className="mt-2 w-96 max-w-full">
                  <Dropdown
                    label={settingsText('adminLoggingLevelLabel')}
                    items={LOG_LEVEL_OPTIONS.map((level) => ({ label: level, value: level }))}
                    value={serverSettings?.logging?.level ?? 'info'}
                    onChange={(level) => void saveLoggingLevel(level)}
                    disabled={settingsSaving}
                  />
                </div>
              </div>
              <Text className="text-passive-1 text-xs">
                {settingsText('adminLoggingScope', {
                  gateway: 'api-gateway',
                  services: 'auth, syncing, files, revisions',
                  home: 'home-server',
                  path: 'SERVER_SETTINGS_PATH',
                })}
              </Text>
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>
    </>
  )
}

export default AdminServerTab
