import { AdminNotice } from './AdminNotice'
import { FunctionComponent, ReactNode, useCallback, useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import english from '@/Internationalization/Resources/en/adminSecurityExtras'
import englishHelp from '@/Internationalization/Resources/en/adminSecurityHelp'
import { isErrorResponse } from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import Icon from '@/Components/Icon/Icon'
import TabList from '@/Components/Tabs/TabList'
import Tab from '@/Components/Tabs/Tab'
import TabPanel from '@/Components/Tabs/TabPanel'
import { useTabState } from '@/Components/Tabs/useTabState'
import { filterSecurityAuditEntries, registrationBlockSource, registrationIsOpen } from './adminSecurityHelpers'

const englishDefaults = {
  ...english,
  ...englishHelp,
  'common:enabled': 'Enabled',
  'common:remove': 'Remove',
  'common:on': 'On',
  'common:off': 'Off',
  'preferences:security': 'Security',
}
type AdminSecurityKey = keyof typeof englishDefaults
type AdminSecurityMessage = keyof typeof english
const useSecurityCopy = () => {
  const { t, i18n } = useTranslation('settings')
  const copy = useCallback(
    (key: AdminSecurityKey, values?: Record<string, string | number>) => {
      const defaultValue = values
        ? englishDefaults[key].replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) =>
            String(values[name] ?? placeholder),
          )
        : englishDefaults[key]
      return t(key, { ...values, defaultValue })
    },
    [t],
  )
  return { t, copy, i18n, locale: i18n.resolvedLanguage ?? i18n.language }
}

// Must match the server's persisted RoleName.NAMES.AdminUser value.
const ADMIN_USER = 'ADMIN_USER'

// How many recent security-relevant audit rows to preview here. The full,
// paginated log lives on the Audit tab.
const SECURITY_EVENTS_PREVIEW = 6
// The audit page we scan for security-relevant events (the newest slice).
const AUDIT_SCAN_LIMIT = 50

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
  // Switches the Admin pane to another sub-tab (where the actual control lives).
  goToTab: (id: string) => void
}

type RegistrationInfo = {
  persistedDisabled: boolean
  envDisabled: boolean | null
}

type MasterSwitches = {
  ocrServerEnabled?: boolean
  workflowsEnabled?: boolean
  assistantConfigured?: boolean
  assistantProviders?: string[]
}

type ServerHealth = {
  gateway?: { redis?: boolean | null }
  auth?: { reachable?: boolean; checks?: Record<string, boolean> }
}

type ServerStatus = {
  masterSwitches?: MasterSwitches
  health?: ServerHealth
}

type AuditEntry = {
  uuid: string
  actorUuid: string | null
  action: string
  targetType: string | null
  targetUuid: string | null
  ip: string | null
  createdAt: string
}

// Standard Red Notes: anti-abuse live view payload (GET /v1/admin/anti-abuse).
type AntiAbuseConfig = {
  enabled: boolean
  windowSeconds: number
  loginMax: number
  registrationMax: number
  userWindowSeconds: number
  userMax: number
  adaptiveEscalation: boolean
}

type AntiAbuseMetrics = {
  tierHits: Record<string, number>
  blockHits: number
  recent: Array<{
    at: number
    bucket: string
    ip: string
    method: string
    path: string
    transport?: 'websocket'
    reason?: 'rate-limited' | 'backpressure'
    plane?: 'json' | 'files'
    direction?: 'ingress' | 'egress'
  }>
}

type WebSocketTrafficConfig = {
  frameCapacity: number
  frameRefillPerSecond: number
  byteCapacity: number
  byteRefillPerSecond: number
  maxQueuedFrames: number
  maxQueuedBytes: number
}
const WEBSOCKET_FIELDS: Array<{
  key: keyof WebSocketTrafficConfig
  label: AdminSecurityMessage
  min: number
  max: number
}> = [
  { key: 'frameRefillPerSecond', label: 'adminSecurityFrameRate', min: 1, max: 16_384 },
  { key: 'frameCapacity', label: 'adminSecurityFrameBurst', min: 1, max: 65_536 },
  { key: 'byteRefillPerSecond', label: 'adminSecurityByteRate', min: 1, max: 67_108_864 },
  { key: 'byteCapacity', label: 'adminSecurityByteBurst', min: 524_288, max: 268_435_456 },
  { key: 'maxQueuedFrames', label: 'adminSecurityQueueFrames', min: 1, max: 256 },
  { key: 'maxQueuedBytes', label: 'adminSecurityQueueBytes', min: 524_288, max: 67_108_864 },
]
type WebSocketDraft = Record<keyof WebSocketTrafficConfig, string>
function webSocketDraft(config: WebSocketTrafficConfig): WebSocketDraft {
  return Object.fromEntries(WEBSOCKET_FIELDS.map(({ key }) => [key, String(config[key])])) as WebSocketDraft
}
function validWebSocketDraft(draft: WebSocketDraft): boolean {
  return WEBSOCKET_FIELDS.every(
    ({ key, min, max }) =>
      draft[key].trim() !== '' &&
      Number.isSafeInteger(Number(draft[key])) &&
      Number(draft[key]) >= min &&
      Number(draft[key]) <= max,
  )
}

type AntiAbuseView = {
  available: boolean
  config: AntiAbuseConfig | null
  ipLists: { allow: string[]; block: string[] }
  metrics: AntiAbuseMetrics
  websocketTraffic?: WebSocketTrafficConfig
}

type LockedAccount = {
  identifier: string
  counter: number
  captchaCounter: number
  ttlSeconds: number
  locked: boolean
}

type LockedAccountsView = {
  available: boolean
  accounts: LockedAccount[]
}

/** Small colored posture chip: green = safe/on, red = attention/off, neutral = unknown. */
const PostureChip: FunctionComponent<{
  state: boolean | null | undefined
  on?: string
  off?: string
  unknown?: string
  // When true, the "on" state is the reassuring (green) one; when false the
  // "off" state is green instead (e.g. "OCR off" is the privacy-safe state).
  onIsGood?: boolean
}> = ({ state, on, off, unknown, onIsGood = true }) => {
  const { copy } = useSecurityCopy()
  const good = onIsGood ? state === true : state === false
  const bad = onIsGood ? state === false : state === true
  const className = good
    ? 'bg-success text-success-contrast'
    : bad
      ? 'bg-warning text-warning-contrast'
      : 'bg-passive-4 text-foreground'
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${className}`}>
      {state === true
        ? (on ?? copy('common:on'))
        : state === false
          ? (off ?? copy('common:off'))
          : (unknown ?? copy('adminSecurityUnknown'))}
    </span>
  )
}

/** One posture line: label + optional privacy note on the left, chip on the right. */
const PostureRow: FunctionComponent<{ name: ReactNode; detail?: ReactNode; chip: ReactNode }> = ({
  name,
  detail,
  chip,
}) => (
  <div className="flex items-start justify-between gap-4 py-2">
    <div className="flex min-w-0 flex-col">
      <Text>{name}</Text>
      {detail ? <Text className="text-passive-1 text-xs">{detail}</Text> : null}
    </div>
    <div className="shrink-0">{chip}</div>
  </div>
)

const formatTimestamp = (createdAt: string, locale?: string): string => {
  const date = new Date(createdAt)
  return Number.isNaN(date.getTime()) ? createdAt : date.toLocaleString(locale)
}

/**
 * Current security console for the instance. The overview aggregates live
 * registration, status, audit, and administrator-role data. Dedicated subtabs
 * expose the implemented anti-abuse tier editor, IP allow/block lists, throttle
 * telemetry, locked-account listing/unlock flow, and authentication posture.
 * The component mounts only while the parent Security tab is open.
 */
type IdentityCheck = {
  mode: 'off' | 'optional' | 'required'
  configured: boolean
  storage: boolean
  discovery: boolean
  groupFilter: boolean
  domainFilter?: boolean
  denyFilter?: boolean
  registrationFilter?: boolean
  recoveryFilter?: boolean
  scimConfigured?: boolean
  scimEnforced?: boolean
  directoryReadable?: boolean
  userCount?: number
  activeCount?: number
  groupCount?: number
  logoutAvailable?: boolean
}

export function AuthentikCheck({ application }: Pick<Props, 'application'>) {
  const { copy } = useSecurityCopy()
  const host = application.getHost?.execute().getValue()?.replace(/\/$/, '') ?? ''
  const [result, setResult] = useState<IdentityCheck>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const check = async () => {
    setBusy(true)
    setFailed(false)
    setResult(undefined)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const { data, ok } = await application.httpOnlyJsonRequest<IdentityCheck>(
        'GET',
        '/v1/authentik/diagnostics',
        undefined,
        controller.signal,
      )
      if (!ok || !['off', 'optional', 'required'].includes(data.mode)) {
        throw new Error()
      }
      setResult(data)
    } catch {
      setFailed(true)
    } finally {
      clearTimeout(timer)
      setBusy(false)
    }
  }
  return (
    <PreferencesSegment>
      <Subtitle>Authentik · OpenID Connect</Subtitle>
      <Text className="mt-1">{copy('adminAuthentikHelp')}</Text>
      <dl className="mt-2 space-y-1 text-sm">
        <dt>{copy('adminAuthentikScimUrl')}</dt>
        <dd className="select-text break-all font-mono">{host}/v1/authentik/scim/v2</dd>
        <dt>{copy('adminAuthentikLogoutUrl')}</dt>
        <dd className="select-text break-all font-mono">{host}/v1/authentik/backchannel-logout</dd>
      </dl>
      <div className="mt-2">
        <Button small disabled={busy} onClick={check} label={copy('adminAuthentikCheck')} />
      </div>
      <div aria-live="polite" className="mt-2 text-sm">
        {busy && <Spinner />}
        {failed && copy('adminAuthentikUnavailable')}
        {result &&
          (result.mode === 'off' ? (
            copy('common:off')
          ) : (
            <dl className="grid grid-cols-2 gap-2">
              <dt>{copy('adminAuthentikRequired')}</dt>
              <dd>{copy(result.mode === 'required' ? 'common:on' : 'common:off')}</dd>
              <dt>{copy('adminAuthentikConfig')}</dt>
              <dd>{copy(result.configured ? 'adminAuthentikPassed' : 'adminAuthentikFailed')}</dd>
              {result.configured && (
                <>
                  <dt>Redis</dt>
                  <dd>{copy(result.storage ? 'adminAuthentikPassed' : 'adminAuthentikFailed')}</dd>
                  <dt>{copy('adminAuthentikDiscovery')}</dt>
                  <dd>{copy(result.discovery ? 'adminAuthentikPassed' : 'adminAuthentikFailed')}</dd>
                  <dt>{copy('adminAuthentikGroups')}</dt>
                  <dd>{copy(result.groupFilter ? 'common:on' : 'common:off')}</dd>
                  {result.domainFilter !== undefined && (
                    <>
                      <dt>{copy('adminAuthentikDomainFilter')}</dt>
                      <dd>{copy(result.domainFilter ? 'common:on' : 'common:off')}</dd>
                    </>
                  )}
                  {result.denyFilter !== undefined && (
                    <>
                      <dt>{copy('adminAuthentikDenyFilter')}</dt>
                      <dd>{copy(result.denyFilter ? 'common:on' : 'common:off')}</dd>
                    </>
                  )}
                  {result.registrationFilter !== undefined && (
                    <>
                      <dt>{copy('adminAuthentikRegistrationFilter')}</dt>
                      <dd>{copy(result.registrationFilter ? 'common:on' : 'common:off')}</dd>
                    </>
                  )}
                  {result.recoveryFilter !== undefined && (
                    <>
                      <dt>{copy('adminAuthentikRecoveryFilter')}</dt>
                      <dd>{copy(result.recoveryFilter ? 'common:on' : 'common:off')}</dd>
                    </>
                  )}
                </>
              )}
            </dl>
          ))}
        {result?.scimConfigured !== undefined && (
          <dl className="mt-2 grid grid-cols-2 gap-2">
            <dt>{copy('adminAuthentikScimConfigured')}</dt>
            <dd>{copy(result.scimConfigured ? 'common:on' : 'common:off')}</dd>
            <dt>{copy('adminAuthentikScimEnforced')}</dt>
            <dd>{copy(result.scimEnforced ? 'common:on' : 'common:off')}</dd>
            {(result.scimConfigured || result.scimEnforced) && (
              <>
                <dt>{copy('adminAuthentikDirectory')}</dt>
                <dd>{copy(result.directoryReadable ? 'adminAuthentikPassed' : 'adminAuthentikFailed')}</dd>
              </>
            )}
            {result.directoryReadable && (
              <>
                <dt>{copy('adminAuthentikUsers')}</dt>
                <dd>{result.userCount}</dd>
                <dt>{copy('adminAuthentikActive')}</dt>
                <dd>{result.activeCount}</dd>
                <dt>{copy('adminAuthentikGroupCount')}</dt>
                <dd>{result.groupCount}</dd>
              </>
            )}
            <dt>{copy('adminAuthentikLogout')}</dt>
            <dd>{copy(result.logoutAvailable ? 'common:on' : 'common:off')}</dd>
          </dl>
        )}
      </div>
    </PreferencesSegment>
  )
}

const AdminSecurityTab: FunctionComponent<Props> = ({ application, noteIfForbidden, goToTab }) => {
  // Second-level tabs inside the Security pane (§2 IA): Overview / Anti-abuse &
  // rate limits / Account lockout / Authentication.
  const { t, copy, i18n, locale } = useSecurityCopy()
  const subTab = useTabState({ defaultTab: 'overview' })

  const [registration, setRegistration] = useState<RegistrationInfo | null>(null)
  const [registrationLoading, setRegistrationLoading] = useState(false)

  const [masterSwitches, setMasterSwitches] = useState<MasterSwitches | null>(null)
  const [health, setHealth] = useState<ServerHealth | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [statusError, setStatusError] = useState<AdminSecurityMessage | null>(null)

  // Live count of accounts holding the internal-team (admin) role, if the
  // users-list endpoint accepts the role filter. null = not determined.
  const [adminCount, setAdminCount] = useState<number | null>(null)

  const [securityEvents, setSecurityEvents] = useState<AuditEntry[]>([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState<AdminSecurityMessage | null>(null)

  // Anti-abuse: live view (config + IP lists + throttle telemetry) and its edits.
  const [antiAbuse, setAntiAbuse] = useState<AntiAbuseView | null>(null)
  const [antiAbuseLoading, setAntiAbuseLoading] = useState(false)
  const [antiAbuseError, setAntiAbuseError] = useState<AdminSecurityMessage | null>(null)
  const [blockEntry, setBlockEntry] = useState('')
  const [allowEntry, setAllowEntry] = useState('')
  const [ipBusy, setIpBusy] = useState(false)
  const [configDraft, setConfigDraft] = useState<AntiAbuseConfig | null>(null)
  const [configSaving, setConfigSaving] = useState(false)
  const [webSocketConfigDraft, setWebSocketConfigDraft] = useState<WebSocketDraft | null>(null)
  const [webSocketSaving, setWebSocketSaving] = useState(false)
  const [webSocketNotice, setWebSocketNotice] = useState<AdminSecurityMessage | null>(null)

  const [lockedAccounts, setLockedAccounts] = useState<LockedAccountsView | null>(null)
  const [lockedLoading, setLockedLoading] = useState(false)
  const [lockedError, setLockedError] = useState<AdminSecurityMessage | null>(null)
  const [unlockBusy, setUnlockBusy] = useState<string | null>(null)

  const loadRegistration = useCallback(async () => {
    setRegistrationLoading(true)
    try {
      const response = await application.legacyApi.adminGetRegistrationFlag()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        return
      }
      const data = (
        response as {
          data?: {
            registrationDisabled?: boolean
            env?: { registrationDisabled?: boolean | null }
          }
        }
      ).data
      setRegistration({
        persistedDisabled: Boolean(data?.registrationDisabled),
        envDisabled: data?.env?.registrationDisabled ?? null,
      })
    } catch (error) {
      console.error(error)
    } finally {
      setRegistrationLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadStatus = useCallback(async () => {
    setStatusLoading(true)
    setStatusError(null)
    try {
      const response = await application.legacyApi.adminGetServerStatus()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setStatusError('adminSecurityLoadStatusEndpoint')
        return
      }
      const data = (response as { data?: ServerStatus }).data
      setMasterSwitches(data?.masterSwitches ?? null)
      setHealth(data?.health ?? null)
    } catch (error) {
      console.error(error)
      setStatusError('adminSecurityLoadStatus')
    } finally {
      setStatusLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadAdminCount = useCallback(async () => {
    try {
      const response = await application.legacyApi.adminListUsers({ role: ADMIN_USER, limit: 1, offset: 0 })
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        return
      }
      const data = (response as { data?: { total?: number } }).data
      if (typeof data?.total === 'number') {
        setAdminCount(data.total)
      }
    } catch (error) {
      console.error(error)
    }
  }, [application, noteIfForbidden])

  const loadSecurityEvents = useCallback(async () => {
    setAuditLoading(true)
    setAuditError(null)
    try {
      const response = await application.legacyApi.adminGetAuditLog({ limit: AUDIT_SCAN_LIMIT, offset: 0 })
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setAuditError('adminSecurityLoadEventsEndpoint')
        return
      }
      const data = (response as { data?: { entries?: AuditEntry[] } }).data
      setSecurityEvents(filterSecurityAuditEntries(data?.entries ?? [], SECURITY_EVENTS_PREVIEW))
    } catch (error) {
      console.error(error)
      setAuditError('adminSecurityLoadEvents')
    } finally {
      setAuditLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadAntiAbuse = useCallback(async () => {
    setAntiAbuseLoading(true)
    setAntiAbuseError(null)
    try {
      const response = await application.legacyApi.adminGetAntiAbuse()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setAntiAbuseError('adminSecurityLoadAntiAbuseEndpoint')
        return
      }
      const data = (response as { data?: AntiAbuseView }).data ?? null
      setAntiAbuse(data)
      setWebSocketConfigDraft(data?.websocketTraffic ? webSocketDraft(data.websocketTraffic) : null)
      if (data?.config) {
        setConfigDraft(data.config)
      }
    } catch (error) {
      console.error(error)
      setAntiAbuseError('adminSecurityLoadAntiAbuse')
    } finally {
      setAntiAbuseLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadLockedAccounts = useCallback(async () => {
    setLockedLoading(true)
    setLockedError(null)
    try {
      const response = await application.legacyApi.adminGetLockedAccounts()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setLockedError('adminSecurityLoadLocksEndpoint')
        return
      }
      const data = (response as { data?: LockedAccountsView }).data ?? null
      setLockedAccounts(data)
    } catch (error) {
      console.error(error)
      setLockedError('adminSecurityLoadLocks')
    } finally {
      setLockedLoading(false)
    }
  }, [application, noteIfForbidden])

  useEffect(() => {
    void loadRegistration()
    void loadStatus()
    void loadAdminCount()
    void loadSecurityEvents()
    void loadAntiAbuse()
    void loadLockedAccounts()
  }, [loadRegistration, loadStatus, loadAdminCount, loadSecurityEvents, loadAntiAbuse, loadLockedAccounts])

  const refreshAll = useCallback(() => {
    void loadRegistration()
    void loadStatus()
    void loadAdminCount()
    void loadSecurityEvents()
    void loadAntiAbuse()
    void loadLockedAccounts()
  }, [loadRegistration, loadStatus, loadAdminCount, loadSecurityEvents, loadAntiAbuse, loadLockedAccounts])

  const unlockAccount = useCallback(
    async (identifier: string) => {
      const confirmed = await confirmDialog({
        title: () => i18n.t('settings:adminSecurityUnlockAccount'),
        text: () => i18n.t('settings:adminSecurityUnlockConfirm', { identifier: escapeHtmlString(identifier) }),
        confirmButtonText: () => i18n.t('settings:adminSecurityUnlockAccount'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      setUnlockBusy(identifier)
      setLockedError(null)
      try {
        const response = await application.legacyApi.adminUnlockAccount(identifier)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setLockedError('adminSecurityUnlockFailed')
          return
        }
        await loadLockedAccounts()
      } catch (error) {
        console.error(error)
        setLockedError('adminSecurityUnlockFailed')
      } finally {
        setUnlockBusy(null)
      }
    },
    [application, noteIfForbidden, loadLockedAccounts, i18n],
  )

  const mutateIp = useCallback(
    async (list: 'allow' | 'block', action: 'add' | 'remove', entry: string) => {
      const trimmed = entry.trim()
      if (trimmed === '') {
        return
      }
      setIpBusy(true)
      setAntiAbuseError(null)
      try {
        const response = await application.legacyApi.adminMutateAntiAbuseIp(list, action, trimmed)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setAntiAbuseError(response.status === 400 ? 'adminSecurityIpInvalid' : 'adminSecurityIpUpdateFailed')
          return
        }
        const data = (response as { data?: { ipLists?: { allow: string[]; block: string[] } } }).data
        if (data?.ipLists) {
          const nextLists = data.ipLists as { allow: string[]; block: string[] }
          setAntiAbuse((prev) => (prev ? { ...prev, ipLists: nextLists } : prev))
        }
        if (action === 'add' && list === 'block') {
          setBlockEntry('')
        }
        if (action === 'add' && list === 'allow') {
          setAllowEntry('')
        }
      } catch (error) {
        console.error(error)
        setAntiAbuseError('adminSecurityIpUpdateFailed')
      } finally {
        setIpBusy(false)
      }
    },
    [application, noteIfForbidden],
  )

  const saveConfig = useCallback(async () => {
    if (!configDraft) {
      return
    }
    setConfigSaving(true)
    setAntiAbuseError(null)
    try {
      const response = await application.legacyApi.adminSetServerSettings({ security: { rateLimit: configDraft } })
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        setAntiAbuseError('adminSecuritySaveTierFailed')
        return
      }
      await loadAntiAbuse()
    } catch (error) {
      console.error(error)
      setAntiAbuseError('adminSecuritySaveTierFailed')
    } finally {
      setConfigSaving(false)
    }
  }, [application, configDraft, noteIfForbidden, loadAntiAbuse])

  const saveWebSocketConfig = useCallback(
    async (reset = false) => {
      if (!webSocketConfigDraft || (!reset && !validWebSocketDraft(webSocketConfigDraft))) {
        return
      }
      setWebSocketSaving(true)
      setWebSocketNotice(null)
      setAntiAbuseError(null)
      try {
        const patch = Object.fromEntries(
          WEBSOCKET_FIELDS.map(({ key }) => [key, reset ? null : Number(webSocketConfigDraft[key])]),
        )
        const response = await application.legacyApi.adminSetServerSettings({ security: { websocketTraffic: patch } })
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setAntiAbuseError('adminSecuritySaveWebsocketFailed')
          return
        }
        const config = (
          response as { data?: { settings?: { security?: { websocketTraffic?: WebSocketTrafficConfig } } } }
        ).data?.settings?.security?.websocketTraffic
        if (config) {
          setWebSocketConfigDraft(webSocketDraft(config))
          setAntiAbuse((previous) => (previous ? { ...previous, websocketTraffic: config } : previous))
        } else {
          await loadAntiAbuse()
        }
        setWebSocketNotice('adminSecurityWebsocketSaved')
      } catch {
        setAntiAbuseError('adminSecuritySaveWebsocketFailed')
      } finally {
        setWebSocketSaving(false)
      }
    },
    [application, webSocketConfigDraft, noteIfForbidden, loadAntiAbuse],
  )

  const signupsOpen = registration ? registrationIsOpen(registration.persistedDisabled, registration.envDisabled) : null
  const blockSource = registration
    ? registrationBlockSource(registration.persistedDisabled, registration.envDisabled)
    : null

  const authRedis = health?.auth?.checks && 'redis' in health.auth.checks ? health.auth.checks.redis : null
  const gatewayRedis = health?.gateway?.redis ?? null

  return (
    <>
      <PreferencesSegment>
        <Title>{copy('preferences:security')}</Title>
        <Text>{copy('adminSecurityIntro')}</Text>
        <div className="border-border mt-3 overflow-x-auto border-b">
          <TabList state={subTab} className="flex min-w-max whitespace-nowrap">
            <Tab id="overview" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="security" size="medium" />
              {copy('adminSecurityOverview')}
            </Tab>
            <Tab id="antiabuse" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="list-check" size="medium" />
              {copy('adminSecurityTrafficTab')}
            </Tab>
            <Tab id="lockout" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="history" size="medium" />
              {copy('adminSecurityAccountLockout')}
            </Tab>
            <Tab id="auth" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="accessibility" size="medium" />
              {copy('adminSecurityAuthentication')}
            </Tab>
          </TabList>
        </div>
      </PreferencesSegment>

      {/* ================= OVERVIEW ================= */}
      <TabPanel state={subTab} id="overview">
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <Title>{copy('adminSecurityOverviewTitle')}</Title>
            <Button
              label={copy('adminSecurityRefresh')}
              onClick={refreshAll}
              disabled={statusLoading || auditLoading}
              small
            />
          </div>
          <Text>{copy('adminSecurityOverviewHelp')}</Text>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Registration ------------------------------------------------- */}
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <Subtitle>{copy('adminSecuritySignupSecurity')}</Subtitle>
            {registrationLoading ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <PostureChip
                state={signupsOpen === null ? null : !signupsOpen}
                on={copy('adminSecuritySignupClosed')}
                off={copy('adminSecuritySignupOpen')}
              />
            )}
          </div>
          <Text className="mt-1">
            {signupsOpen === null
              ? copy('adminSecuritySignupUnknownHelp')
              : signupsOpen
                ? copy('adminSecuritySignupOpenHelp')
                : blockSource === 'both'
                  ? copy('adminSecuritySignupBothHelp')
                  : blockSource === 'persisted'
                    ? copy('adminSecuritySignupPersistedHelp')
                    : copy('adminSecuritySignupEnvHelp')}
            {registration && registration.envDisabled === null && <> {copy('adminSecuritySignupFlagUnknown')}</>}
          </Text>
          <div className="mt-2">
            <Button label={copy('adminSecurityRegistration')} onClick={() => goToTab('server')} small />
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Admin access model ------------------------------------------- */}
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <Subtitle>{copy('adminSecurityAdminAccess')}</Subtitle>
            <PostureChip
              state={adminCount === null ? null : true}
              on={copy(adminCount === 1 ? 'adminSecurityAdminCountSingle' : 'adminSecurityAdminCountMultiple', {
                count: adminCount?.toLocaleString(locale) ?? '',
              })}
              unknown={copy('adminSecurityAdminCountUnavailable')}
            />
          </div>
          <Text className="mt-1">
            <Trans
              t={t}
              i18nKey="adminSecurityAdminAccessHelp"
              defaults={englishHelp.adminSecurityAdminAccessHelp}
              components={{
                role: <strong>{ADMIN_USER}</strong>,
                command: <strong>{'srn-admin roles grant <user> ADMIN_USER'}</strong>,
              }}
            />
          </Text>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button label={copy('adminSecurityManageAdmins')} onClick={() => goToTab('users')} small />
            <Button label={copy('adminSecurityRoles')} onClick={() => goToTab('groups')} small />
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Recent security events --------------------------------------- */}
        <PreferencesSegment>
          <div className="flex items-center justify-between gap-2">
            <Subtitle>{copy('adminSecurityEvents')}</Subtitle>
            <Button label={copy('adminSecurityAudit')} onClick={() => goToTab('logs')} small />
          </div>
          <Text className="mt-1">{copy('adminSecurityEventsHelp')}</Text>
          {auditLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : auditError ? (
            <AdminNotice message={copy(auditError)} />
          ) : securityEvents.length === 0 ? (
            <Text className="mt-3">{copy('adminSecurityNoEvents')}</Text>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {securityEvents.map((entry) => (
                <div key={entry.uuid} className="border-border rounded border p-2">
                  <div className="flex items-center justify-between gap-2">
                    <Subtitle>{entry.action}</Subtitle>
                    <Text className="text-xs">{formatTimestamp(entry.createdAt, locale)}</Text>
                  </div>
                  <Text className="text-xs">
                    {copy('adminSecurityActor', { actor: entry.actorUuid ?? copy('adminSecurityAnonymous') })}
                    {entry.targetUuid ? (
                      <>
                        {' '}
                        &rarr; {entry.targetType ?? copy('adminSecurityTarget')} {entry.targetUuid}
                      </>
                    ) : null}
                    {entry.ip ? <> &middot; {copy('adminSecurityFromIp', { ip: entry.ip })}</> : null}
                  </Text>
                </div>
              ))}
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= AUTHENTICATION ================= */}
      <TabPanel state={subTab} id="auth">
        <AuthentikCheck application={application} />
        <HorizontalSeparator classes="my-4" />
        {/* --- Two-factor authentication ------------------------------------ */}
        <PreferencesSegment>
          <Subtitle>{copy('adminSecurityTwoFactor')}</Subtitle>
          <Text className="mt-1">{copy('adminSecurityTwoFactorHelp')}</Text>
          <div className="mt-2">
            <Button label={copy('adminSecurityResetTwoFactor')} onClick={() => goToTab('users')} small />
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Data privacy / master switches ------------------------------- */}
        <PreferencesSegment>
          <Subtitle>{copy('adminSecurityPrivacy')}</Subtitle>
          <Text className="mt-1">{copy('adminSecurityPrivacyHelp')}</Text>
          {statusLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : statusError ? (
            <AdminNotice message={copy(statusError)} />
          ) : (
            <div className="divide-border border-border mt-3 divide-y rounded border px-3">
              <PostureRow
                name={copy('adminSecurityOcr')}
                detail={copy('adminSecurityOcrHelp')}
                chip={
                  <PostureChip
                    state={masterSwitches ? Boolean(masterSwitches.ocrServerEnabled) : null}
                    onIsGood={false}
                  />
                }
              />
              <PostureRow
                name={copy('adminSecurityWorkflows')}
                detail={copy('adminSecurityWorkflowsHelp')}
                chip={
                  <PostureChip
                    state={masterSwitches ? Boolean(masterSwitches.workflowsEnabled) : null}
                    onIsGood={false}
                  />
                }
              />
              <PostureRow
                name={copy('adminSecurityAiProviders')}
                detail={
                  masterSwitches?.assistantConfigured && masterSwitches.assistantProviders?.length
                    ? copy('adminSecurityAiConfiguredHelp', { providers: masterSwitches.assistantProviders.join(', ') })
                    : copy('adminSecurityAiHelp')
                }
                chip={
                  <PostureChip
                    state={masterSwitches ? Boolean(masterSwitches.assistantConfigured) : null}
                    on={copy('adminSecurityConfigured')}
                    off={copy('adminSecurityNotConfigured')}
                    onIsGood={false}
                  />
                }
              />
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button label={copy('adminSecurityMaster')} onClick={() => goToTab('server')} small />
            <Button label={copy('adminSecurityAiSettings')} onClick={() => goToTab('ai')} small />
          </div>
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Session infrastructure --------------------------------------- */}
        <PreferencesSegment>
          <Subtitle>{copy('adminSecuritySessions')}</Subtitle>
          <Text className="mt-1">{copy('adminSecuritySessionsHelp')}</Text>
          {statusLoading ? (
            <Spinner className="mt-3 h-5 w-5" />
          ) : (
            <div className="divide-border border-border mt-3 divide-y rounded border px-3">
              <PostureRow
                name={copy('adminSecurityAuthCache')}
                detail={copy('adminSecurityAuthCacheHelp')}
                chip={
                  <PostureChip
                    state={authRedis}
                    on={copy('adminSecurityReachable')}
                    off={copy('adminSecurityUnreachable')}
                    unknown={copy('adminSecurityNotReported')}
                  />
                }
              />
              <PostureRow
                name={copy('adminSecurityGatewayCache')}
                detail={copy('adminSecurityGatewayCacheHelp')}
                chip={
                  <PostureChip
                    state={gatewayRedis}
                    on={copy('adminSecurityReachable')}
                    off={copy('adminSecurityUnreachable')}
                    unknown={copy('adminSecurityNotConfigured')}
                  />
                }
              />
            </div>
          )}
        </PreferencesSegment>

        <HorizontalSeparator classes="my-4" />

        {/* --- Configured-via-env honesty note ------------------------------ */}
        <PreferencesSegment>
          <Subtitle>{copy('adminSecurityEnvironment')}</Subtitle>
          <Text className="mt-1">
            <Trans
              t={t}
              i18nKey="adminSecurityEnvironmentHelp"
              defaults={englishHelp.adminSecurityEnvironmentHelp}
              components={{ registrationFlag: <strong>DISABLE_USER_REGISTRATION</strong> }}
            />
          </Text>
        </PreferencesSegment>
      </TabPanel>

      {/* ================= ANTI-ABUSE & RATE LIMITS ================= */}
      <TabPanel state={subTab} id="antiabuse">
        {/* --- Anti-abuse & rate limiting ----------------------------------- */}
        <PreferencesSegment>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Subtitle>{copy('adminSecurityTrafficTitle')}</Subtitle>
            <Button
              label={copy('adminSecurityRefreshAbuse')}
              onClick={() => void loadAntiAbuse()}
              disabled={antiAbuseLoading || webSocketSaving}
              small
            />
            {antiAbuseLoading ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <PostureChip
                state={antiAbuse?.config ? antiAbuse.config.enabled : null}
                on={copy('adminSecurityHttpOn')}
                off={copy('adminSecurityHttpOff')}
                unknown={copy('adminSecurityUnavailable')}
              />
            )}
          </div>
          <Text className="mt-1">
            <Trans
              t={t}
              i18nKey="adminSecurityTrafficHelp"
              defaults={englishHelp.adminSecurityTrafficHelp}
              components={{ em: <em /> }}
            />
          </Text>

          {antiAbuseError ? <AdminNotice message={copy(antiAbuseError)} /> : null}

          {antiAbuse && !antiAbuse.available ? (
            <Text className="mt-3">{copy('adminSecurityNoRedisTraffic')}</Text>
          ) : null}

          {/* Tier configuration */}
          {configDraft ? (
            <div className="mt-4">
              <Subtitle>{copy('adminSecurityRateTiers')}</Subtitle>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between gap-2">
                  <Text>{copy('common:enabled')}</Text>
                  <input
                    type="checkbox"
                    checked={configDraft.enabled}
                    onChange={(event) => setConfigDraft({ ...configDraft, enabled: event.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <Text>{copy('adminSecurityAdaptive')}</Text>
                  <input
                    type="checkbox"
                    checked={configDraft.adaptiveEscalation}
                    onChange={(event) => setConfigDraft({ ...configDraft, adaptiveEscalation: event.target.checked })}
                  />
                </label>
                {(
                  [
                    [copy('adminSecurityWindow'), 'windowSeconds'],
                    [copy('adminSecurityMaxLogin'), 'loginMax'],
                    [copy('adminSecurityMaxRegistration'), 'registrationMax'],
                    [copy('adminSecurityUserWindow'), 'userWindowSeconds'],
                    [copy('adminSecurityUserMax'), 'userMax'],
                  ] as Array<[string, keyof AntiAbuseConfig]>
                ).map(([label, key]) => (
                  <label key={key} className="flex items-center justify-between gap-2">
                    <Text>{label}</Text>
                    <input
                      className="border-border bg-default w-24 rounded border px-2 py-1 text-right text-sm"
                      type="number"
                      min={0}
                      value={String(configDraft[key] as number)}
                      onChange={(event) =>
                        setConfigDraft({ ...configDraft, [key]: Math.max(0, Number(event.target.value) || 0) })
                      }
                    />
                  </label>
                ))}
              </div>
              <div className="mt-3">
                <Button
                  label={configSaving ? copy('adminSecuritySaving') : copy('adminSecuritySaveTiers')}
                  onClick={() => void saveConfig()}
                  disabled={configSaving}
                  primary
                  small
                />
              </div>
            </div>
          ) : null}

          <div className="mt-5">
            <Subtitle>{copy('adminSecurityWebsocketLimits')}</Subtitle>
            <Text className="text-passive-1 mt-1 text-xs">{copy('adminSecurityWebsocketLimitsHelp')}</Text>
            {webSocketConfigDraft ? (
              <>
                <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {WEBSOCKET_FIELDS.map(({ key, label, min, max }) => (
                    <label key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <Text>
                        {copy(label)}
                        <span className="text-passive-1 block text-xs">
                          {min.toLocaleString(locale)}–{max.toLocaleString(locale)}
                        </span>
                      </Text>
                      <input
                        aria-label={copy(label)}
                        type="number"
                        min={min}
                        max={max}
                        step={1}
                        value={webSocketConfigDraft[key]}
                        disabled={webSocketSaving}
                        className="border-border bg-default w-36 rounded border px-2 py-1 text-right text-sm"
                        onChange={(event) =>
                          setWebSocketConfigDraft({ ...webSocketConfigDraft, [key]: event.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                {!validWebSocketDraft(webSocketConfigDraft) && (
                  <AdminNotice message={copy('adminSecurityWindowInvalid')} />
                )}
                <Text className="text-passive-1 mt-2 text-xs">{copy('adminSecurityWebsocketCapacityHelp')}</Text>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    label={webSocketSaving ? copy('adminSecuritySaving') : copy('adminSecuritySaveWebsocket')}
                    onClick={() => void saveWebSocketConfig()}
                    disabled={webSocketSaving || !validWebSocketDraft(webSocketConfigDraft)}
                    primary
                    small
                  />
                  <Button
                    label={copy('adminSecurityResetWebsocket')}
                    onClick={() => void saveWebSocketConfig(true)}
                    disabled={webSocketSaving}
                    small
                  />
                </div>
                {webSocketNotice && <AdminNotice info message={copy(webSocketNotice)} />}
              </>
            ) : (
              !antiAbuseLoading && (
                <Text className="text-passive-1 mt-2 text-xs">{copy('adminSecurityWebsocketUnavailableHelp')}</Text>
              )
            )}
          </div>

          {/* IP block/allow lists */}
          {antiAbuse?.available ? (
            <div className="mt-5">
              <Subtitle>{copy('adminSecurityIpBlock')}</Subtitle>
              <Text className="text-passive-1 text-xs">{copy('adminSecurityBlockListHelp')}</Text>
              <div className="mt-2 flex gap-2">
                <input
                  className="border-border bg-default min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                  type="text"
                  placeholder={copy('adminSecurityIpExamples', { host: '203.0.113.7', range: '203.0.113.0/24' })}
                  value={blockEntry}
                  onChange={(event) => setBlockEntry(event.target.value)}
                />
                <Button
                  label={copy('adminSecurityBlock')}
                  onClick={() => void mutateIp('block', 'add', blockEntry)}
                  disabled={ipBusy}
                  small
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {antiAbuse.ipLists.block.length === 0 ? (
                  <Text className="text-passive-1 text-xs">{copy('adminSecurityNoBlocked')}</Text>
                ) : (
                  antiAbuse.ipLists.block.map((entry) => (
                    <span
                      key={entry}
                      className="bg-warning text-warning-contrast inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs"
                    >
                      {entry}
                      <button
                        className="font-bold"
                        title={copy('adminSecurityUnblock')}
                        data-localize-tooltip=""
                        onClick={() => void mutateIp('block', 'remove', entry)}
                        disabled={ipBusy}
                      >
                        &times;
                      </button>
                    </span>
                  ))
                )}
              </div>

              <Subtitle className="mt-4">{copy('adminSecurityIpAllow')}</Subtitle>
              <Text className="text-passive-1 text-xs">{copy('adminSecurityAllowListHelp')}</Text>
              <div className="mt-2 flex gap-2">
                <input
                  className="border-border bg-default min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                  type="text"
                  placeholder={copy('adminSecurityIpExample', { example: '198.51.100.0/24' })}
                  value={allowEntry}
                  onChange={(event) => setAllowEntry(event.target.value)}
                />
                <Button
                  label={copy('adminSecurityAllow')}
                  onClick={() => void mutateIp('allow', 'add', allowEntry)}
                  disabled={ipBusy}
                  small
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {antiAbuse.ipLists.allow.length === 0 ? (
                  <Text className="text-passive-1 text-xs">{copy('adminSecurityNoAllowed')}</Text>
                ) : (
                  antiAbuse.ipLists.allow.map((entry) => (
                    <span
                      key={entry}
                      className="bg-success text-success-contrast inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs"
                    >
                      {entry}
                      <button
                        className="font-bold"
                        title={copy('common:remove')}
                        data-localize-tooltip=""
                        onClick={() => void mutateIp('allow', 'remove', entry)}
                        disabled={ipBusy}
                      >
                        &times;
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* Throttle telemetry */}
          {antiAbuse?.available ? (
            <div className="mt-5">
              <Subtitle>{copy('adminSecurityThrottles')}</Subtitle>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="border-border rounded border px-2 py-0.5 text-xs">
                  {copy('adminSecurityIpBlocks')} <strong>{antiAbuse.metrics.blockHits.toLocaleString(locale)}</strong>
                </span>
                {Object.keys(antiAbuse.metrics.tierHits).length === 0 ? (
                  <span className="border-border rounded border px-2 py-0.5 text-xs">
                    {copy('adminSecurityNoThrottles')}
                  </span>
                ) : (
                  Object.entries(antiAbuse.metrics.tierHits).map(([bucket, count]) => (
                    <span key={bucket} className="border-border rounded border px-2 py-0.5 text-xs">
                      {bucket.startsWith('websocket-') ? `${copy('adminSecurityWsThrottled')} · ${bucket}` : bucket}:{' '}
                      <strong>{count.toLocaleString(locale)}</strong>
                    </span>
                  ))
                )}
              </div>
              {antiAbuse.metrics.recent.length > 0 ? (
                <div className="mt-3 flex flex-col gap-1">
                  {antiAbuse.metrics.recent.slice(0, SECURITY_EVENTS_PREVIEW).map((event, index) => (
                    <Text key={`${event.at}-${index}`} className="text-passive-1 text-xs">
                      {formatTimestamp(new Date(event.at).toISOString(), locale)} &middot;{' '}
                      {event.transport === 'websocket' || event.bucket.startsWith('websocket-')
                        ? [
                            copy('adminSecurityWsThrottled'),
                            event.reason === 'rate-limited'
                              ? copy('adminSecurityRateLimited')
                              : event.reason === 'backpressure'
                                ? copy('adminSecurityBackpressure')
                                : event.bucket,
                            event.plane === 'files' ? copy('adminSecurityFiles') : event.plane,
                            event.direction === 'ingress'
                              ? copy('adminSecurityIngress')
                              : event.direction === 'egress'
                                ? copy('adminSecurityEgress')
                                : undefined,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : event.bucket}{' '}
                      &middot; {event.ip} &middot; {event.method} {event.path}
                    </Text>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= ACCOUNT LOCKOUT ================= */}
      <TabPanel state={subTab} id="lockout">
        <PreferencesSegment>
          <Title>{copy('adminSecurityAccountLockout')}</Title>
          <Text className="mt-1">{copy('adminSecurityAccountLockoutHelp')}</Text>
          {/* Locked accounts (failed-login lockout) */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <Subtitle>{copy('adminSecurityLockedAccounts')}</Subtitle>
              <Button
                label={copy('adminSecurityRefresh')}
                onClick={() => void loadLockedAccounts()}
                disabled={lockedLoading}
                small
              />
            </div>
            <Text className="text-passive-1 text-xs">{copy('adminSecurityLockedAccountsHelp')}</Text>
            {lockedError ? <AdminNotice message={copy(lockedError)} /> : null}
            {lockedLoading && !lockedAccounts ? (
              <div className="mt-2">
                <Spinner className="h-4 w-4" />
              </div>
            ) : lockedAccounts && !lockedAccounts.available ? (
              <Text className="text-passive-1 mt-2 text-xs">{copy('adminSecurityNoRedisLocks')}</Text>
            ) : lockedAccounts && lockedAccounts.accounts.length === 0 ? (
              <Text className="text-passive-1 mt-2 text-xs">{copy('adminSecurityNoLocked')}</Text>
            ) : lockedAccounts ? (
              <div className="mt-2 flex flex-col gap-1">
                {lockedAccounts.accounts.map((account) => (
                  <div
                    key={account.identifier}
                    className="border-border flex items-center justify-between gap-2 rounded border px-2 py-1"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{account.identifier}</span>
                        {account.locked ? (
                          <span className="bg-danger text-danger-contrast rounded px-1.5 py-0.5 text-xs">
                            {copy('adminSecurityLocked')}
                          </span>
                        ) : (
                          <span className="bg-warning text-warning-contrast rounded px-1.5 py-0.5 text-xs">
                            {copy('adminSecurityTracking')}
                          </span>
                        )}
                      </div>
                      <Text className="text-passive-1 text-xs">
                        {copy('adminSecurityAttempts', {
                          attempts: account.counter.toLocaleString(locale),
                          captcha: account.captchaCounter.toLocaleString(locale),
                        })}
                        {account.ttlSeconds >= 0 ? (
                          <>
                            {' '}
                            &middot;{' '}
                            {copy('adminSecurityExpires', { seconds: account.ttlSeconds.toLocaleString(locale) })}
                          </>
                        ) : null}
                      </Text>
                    </div>
                    <Button
                      label={copy('adminSecurityUnlock')}
                      onClick={() => void unlockAccount(account.identifier)}
                      disabled={unlockBusy === account.identifier}
                      small
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="mt-3">
            <Text className="text-passive-1 text-xs">
              <Trans
                t={t}
                i18nKey="adminSecurityCliHelp"
                defaults={englishHelp.adminSecurityCliHelp}
                components={{
                  limitsCommand: <code>srn-admin limits</code>,
                  listCommand: <code>srn-admin ip list</code>,
                  blockCommand: <code>{'srn-admin ip block <ip>'}</code>,
                }}
              />
            </Text>
          </div>
        </PreferencesSegment>
      </TabPanel>
    </>
  )
}

export default AdminSecurityTab
