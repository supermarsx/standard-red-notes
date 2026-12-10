import englishHealthReport from '@/Internationalization/Resources/en/adminHealthReport'
import type { DiagnosticUiCopy } from './diagnosticsUiCopy'
import { admitToken, DEPLOY_REVISION, NOT_REPORTED, VERSION_TOKEN, WITHHELD } from './reportAllowlist'
import { describeDeployment, describeTransport, type TransportStatusInput } from './syncDiagnostics'

type HealthReportKey = keyof typeof englishHealthReport
type HealthReportText = (key: HealthReportKey, values?: Record<string, string>) => string

const englishReportText: HealthReportText = (key, values) =>
  englishHealthReport[key].replace(/\{\{(\w+)\}\}/g, (original, name: string) => values?.[name] ?? original)

/**
 * Standard Red Notes: the Health & Services readout as one block of markdown,
 * for pasting into an issue or a support conversation.
 *
 * *** THIS OUTPUT IS ASSUMED TO BECOME PUBLIC. ***
 *
 * A copy button makes a diagnostic far more likely to be pasted somewhere the
 * person cannot take it back, so the bar for what may appear here is HIGHER than
 * for the on-screen panel, not the same.
 *
 * HELD BY ALLOWLIST, NOT BY STRIPPING. Every value below is admitted only by
 * passing a shape predicate — a boolean, a closed enum, a bounded integer, or a
 * token matching a strict pattern. Anything that does not match is replaced by a
 * constant refusal string. That is deliberately the opposite of scrubbing known
 * bad shapes out of free text: a denylist can only remove what it has seen
 * before (`sanitizeServerCopy` says so itself), and the fields here are supplied
 * by a server we do not control.
 *
 * Consequences worth knowing when extending this:
 *   - `ServerService.detail` is NEVER printed. It is free-form and is exactly
 *     where a probe failure puts the URL or host it could not reach.
 *   - `network.trustProxy` and `network.clientIpHeader` are printed as PRESENCE
 *     only. Their values are a CIDR list and a header name — address-shaped.
 *   - `health.auth.status` is free-form and is reported as a presence, not echoed.
 *   - The deployment revision IS printed. It is already public at
 *     /.well-known/srn-deployment.json and is the first thing a reader needs.
 *
 * PROVENANCE IS SEPARATED. Facts this client knows on its own are reported apart
 * from facts the server supplied, and a server that did not answer produces
 * "the server did not answer", never "no". Those are materially different
 * claims, and conflating them is what previously turned one 401 into a report
 * that appeared to say the server had refused every capability.
 */

export type HealthReportInput = {
  /** Raw `adminGetServerStatus()` payload. Untrusted; read by allowlist only. */
  serverStatus: unknown
  /** Raw docker-control payload. Untrusted. */
  dockerControl: unknown
  /** This client's own live transport state. Known locally; no server call. */
  transport: TransportStatusInput | undefined
  /** Raw /.well-known/srn-deployment.json body. Untrusted. */
  deploymentMarker: unknown
  /** Why the server status could not be read, if it could not. */
  statusError: string | null
  /** Whether the viewer holds the admin role, which gates the server half. */
  isAdmin?: boolean
  /** Injected so the report is deterministic under test. */
  generatedAt?: string
  locale?: string
  copy?: HealthReportText
  transportCopy?: DiagnosticUiCopy
}

/** Supervisord program / service-row names: lowercase, hyphenated, bounded. */
const SERVICE_NAME = /^[a-z][a-z0-9-]{0,63}$/
/** Negotiated socket operation names, e.g. SYNC_ITEMS. */
const OPERATION_NAME = /^[A-Z][A-Z0-9_]{0,31}$/

const SERVICE_STATUSES = ['ok', 'degraded', 'down', 'unknown'] as const
/** Containers the server may offer to restart. Anything else is not named. */
const KNOWN_CONTAINERS = ['cache', 'db'] as const
/** Dependency checks auth reports. Unknown keys are counted, never named. */
const KNOWN_AUTH_CHECKS = ['db', 'redis'] as const
/** Assistant providers this build knows. An operator-added name is not echoed. */
const KNOWN_PROVIDERS = ['anthropic', 'openai', 'google', 'ollama', 'openrouter'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** yes / no / unknown — the only thing a boolean may become. */
function flagKey(value: unknown): HealthReportKey {
  return value === true ? 'adminHealthReportYes' : value === false ? 'adminHealthReportNo' : 'adminHealthReportUnknown'
}

/**
 * For a value whose CONTENT may never be printed. Says whether it is configured,
 * which is the whole diagnostic question, and nothing about what it says.
 */
const presenceKey = (value: unknown): HealthReportKey => {
  if (value === undefined || value === null) {
    return 'adminHealthReportNotSet'
  }
  if (typeof value === 'string') {
    return value.trim().length > 0 ? 'adminHealthReportSet' : 'adminHealthReportNotSet'
  }
  return 'adminHealthReportUnknown'
}

const admitEnum = <T extends string>(value: unknown, allowed: readonly T[]): string => {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value : 'unknown'
}

/** A non-negative integer, bounded so a hostile number cannot become a long string. */
const admitCount = (value: unknown): number | undefined => {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100_000 ? value : undefined
}

const admitLatency = (value: unknown): number | undefined => {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 600_000
    ? Math.round(value)
    : undefined
}

export function buildHealthReport(input: HealthReportInput): string {
  const text = input.copy ?? englishReportText
  const numberFormat = new Intl.NumberFormat(input.locale ?? 'en-US', { useGrouping: Boolean(input.locale) })
  const latencyFormat = new Intl.NumberFormat(input.locale ?? 'en-US', {
    style: 'unit',
    unit: 'millisecond',
    unitDisplay: 'short',
    useGrouping: Boolean(input.locale),
  })
  const formatCount = (value: unknown): string => {
    const count = admitCount(value)
    return count === undefined ? text('adminHealthReportUnknown') : numberFormat.format(count)
  }
  const formatLatency = (value: unknown): string => {
    const ms = admitLatency(value)
    return ms === undefined ? text('adminHealthReportNotMeasured') : latencyFormat.format(ms)
  }
  const formatToken = (token: string): string => {
    if (token === WITHHELD) {
      return text('adminHealthReportWithheld')
    }
    return token === NOT_REPORTED ? text('adminHealthReportNotReported') : token
  }
  const status = isRecord(input.serverStatus) ? input.serverStatus : undefined
  const health = isRecord(status?.health) ? status.health : undefined
  const auth = isRecord(health?.auth) ? health.auth : undefined
  const gateway = isRecord(health?.gateway) ? health.gateway : undefined
  const network = isRecord(status?.network) ? status.network : undefined
  const switches = isRecord(status?.masterSwitches) ? status.masterSwitches : undefined
  const docker = isRecord(input.dockerControl) ? input.dockerControl : undefined
  const services = Array.isArray(status?.services) ? status.services : []

  const marker = describeDeployment(input.deploymentMarker)
  const verdict = describeTransport(input.transport, input.transportCopy)
  const serverAnswered = status !== undefined

  const lines: string[] = []
  const heading = (key: HealthReportKey) => lines.push(`## ${text(key)}`, '')
  const field = (key: HealthReportKey, value: string, values?: Record<string, string>) =>
    lines.push(`- ${text(key, values)}: ${value}`)
  const none = text('adminHealthReportNone')

  lines.push(
    `# ${text('adminHealthReportTitle')}`,
    '',
    `${text('adminHealthReportGenerated')}: ${input.generatedAt ?? new Date().toISOString()}`,
    '',
    text('adminHealthReportPrivacy'),
    '',
    text('adminHealthReportSources'),
    '',
  )

  heading('adminHealthReportClient')
  field('adminHealthReportTransport', verdict.label)
  // Operation names are this build's own closed union, not server text, but they
  // are admitted by shape anyway so the rule has no exceptions to remember.
  const operations = (input.transport?.operations ?? []).map((operation) =>
    formatToken(admitToken(operation, OPERATION_NAME)),
  )
  field('adminHealthReportOperations', operations.length > 0 ? operations.join(', ') : none)
  field('adminHealthReportFallback', input.transport?.fallbackReason ?? none)
  lines.push('')

  heading('adminHealthReportDeployment')
  // `describeDeployment` passes these through `sanitizeServerCopy`, which is a
  // DENYLIST and says itself that it cannot catch an unstructured secret. The
  // marker is served by whatever fronts the bundle, so both fields are re-admitted
  // here by shape: the revision is the 40 lowercase hex the Dockerfile validates,
  // or the `unstamped` sentinel, and nothing else is printed.
  const unstamped = text('adminHealthReportUnstamped')
  field(
    'adminHealthReportRevision',
    marker.unstamped ? unstamped : formatToken(admitToken(marker.revision, DEPLOY_REVISION)),
  )
  field(
    'adminHealthReportVersion',
    marker.unstamped ? unstamped : formatToken(admitToken(marker.version, VERSION_TOKEN)),
  )
  field('adminHealthReportStamped', text(flagKey(!marker.unstamped)))
  lines.push('')

  heading('adminHealthReportServer')
  if (!serverAnswered) {
    lines.push(`- ${text(input.isAdmin === false ? 'adminHealthReportNoAdmin' : 'adminHealthReportNoAnswer')}`)
    if (input.statusError) {
      field('adminHealthReportReason', admitEnum(errorKind(input.statusError), ERROR_KINDS))
    }
    lines.push('')
    return lines.join('\n')
  }

  field('adminHealthReportAuthReachable', text(flagKey(auth?.reachable)))
  field('adminHealthReportAuthStatus', text(presenceKey(auth?.status)))
  const checks = isRecord(auth?.checks) ? auth.checks : undefined
  for (const check of KNOWN_AUTH_CHECKS) {
    if (checks && check in checks) {
      field('adminHealthReportAuthDependency', text(flagKey(checks[check])), { name: check })
    }
  }
  const extraChecks = checks
    ? Object.keys(checks).filter((key) => !(KNOWN_AUTH_CHECKS as readonly string[]).includes(key))
    : []
  if (extraChecks.length > 0) {
    field('adminHealthReportAuthExtra', formatCount(extraChecks.length))
  }
  field('adminHealthReportGatewayCache', text(flagKey(gateway?.redis)))
  lines.push('')

  heading('adminHealthReportServices')
  if (services.length === 0) {
    lines.push(`- ${text('adminHealthReportNoServices')}`)
  } else {
    field('adminHealthReportServiceCount', formatCount(services.length))
    for (const entry of services) {
      if (!isRecord(entry)) {
        continue
      }
      lines.push(
        `- ${text('adminHealthReportServiceRow', {
          name: formatToken(admitToken(entry.name, SERVICE_NAME)),
          status: admitEnum(entry.status, SERVICE_STATUSES),
          reachable: text(flagKey(entry.reachable)),
          latency: formatLatency(entry.responseTimeMs),
        })}`,
      )
    }
    lines.push('')
    lines.push(text('adminHealthReportServiceOmission'))
  }
  lines.push('')

  heading('adminHealthReportContainers')
  field('adminHealthReportContainerControl', text(flagKey(docker?.enabled)))
  field('adminHealthReportProxyReachable', text(flagKey(docker?.available)))
  const containers = Array.isArray(docker?.containers) ? docker.containers : []
  const namedContainers = containers.filter(
    (container): container is string =>
      typeof container === 'string' && (KNOWN_CONTAINERS as readonly string[]).includes(container),
  )
  field('adminHealthReportContainerNames', namedContainers.length > 0 ? namedContainers.join(', ') : none)
  if (containers.length > namedContainers.length) {
    field('adminHealthReportContainerExtra', formatCount(containers.length - namedContainers.length))
  }
  lines.push('')

  heading('adminHealthReportSwitches')
  field('adminHealthReportOcr', text(flagKey(switches?.ocrServerEnabled)))
  field('adminHealthReportWorkflows', text(flagKey(switches?.workflowsEnabled)))
  field('adminHealthReportAssistant', text(flagKey(switches?.assistantConfigured)))
  const providers = Array.isArray(switches?.assistantProviders) ? switches.assistantProviders : []
  const namedProviders = providers.filter(
    (provider): provider is string =>
      typeof provider === 'string' && (KNOWN_PROVIDERS as readonly string[]).includes(provider),
  )
  const recognisedProviders =
    namedProviders.length > 0 ? namedProviders.join(', ') : text('adminHealthReportNoProviders')
  const extraProviders =
    providers.length > namedProviders.length
      ? ` ${text('adminHealthReportProviderExtra', { count: formatCount(providers.length - namedProviders.length) })}`
      : ''
  field('adminHealthReportProviders', recognisedProviders + extraProviders)
  field('adminHealthReportUpdate', text(flagKey(switches?.updateCheckConfigured)))
  field('adminHealthReportCurrentVersion', formatToken(admitToken(switches?.currentVersion, VERSION_TOKEN)))
  lines.push('')

  heading('adminHealthReportNetwork')
  lines.push(`- TRUST_PROXY: ${text(presenceKey(network?.trustProxy))}`)
  lines.push(`- CLIENT_IP_HEADER: ${text(presenceKey(network?.clientIpHeader))}`)
  lines.push('')

  return lines.join('\n')
}

/** Closed set of reasons the status read can fail, so no server text is echoed. */
const ERROR_KINDS = ['unauthorized', 'forbidden', 'not-found', 'bad-gateway', 'unreachable', 'other'] as const

/**
 * Maps a load-error message to a closed code. The message itself is built by this
 * build, but it interpolates a server status code, and it is not worth making the
 * one free-form string in the report an exception to the rule.
 */
export function errorKind(message: string): (typeof ERROR_KINDS)[number] {
  if (/\b502\b|bad gateway/i.test(message)) {
    return 'bad-gateway'
  }
  if (message.includes('401')) {
    return 'unauthorized'
  }
  if (message.includes('403')) {
    return 'forbidden'
  }
  if (message.includes('404')) {
    return 'not-found'
  }
  if (/could not reach|unreachable|network/i.test(message)) {
    return 'unreachable'
  }
  return 'other'
}
