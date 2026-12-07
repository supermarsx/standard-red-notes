import adminDiagnosticsEnvironment from '@/Internationalization/Resources/en/adminDiagnosticsEnvironment'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { buildEnvironmentSection, type EnvironmentSectionInput } from './environmentSection'
import type { DeploymentTopology } from './diagnosticRemedies'
import type { SectionModel } from './diagnosticsSections'
import type { DiagnosticUiKey, DiagnosticUiMessage } from './diagnosticsUiCopy'

/**
 * The Environment & setup section renders every heading, label, value word,
 * note, finding, remedy and evidence clause through `ui` keys, while the
 * copyable report keeps the English. This walks the keys the model emits across
 * enough deployments to reach them, and checks that English renders exactly the
 * report's text, that other locales render their own text, and that no key in
 * the copy module is left unreachable.
 */

type Emitted = { message: DiagnosticUiMessage; english?: string }

const STAMPED = { revision: 'a'.repeat(40), version: '2026.12.07' }

const EVERY_GROUP_PRESENT = {
  WEB_SOCKET_CONNECTION_TOKEN_SECRET: true,
  PUBLIC_URL: false,
  REDIS_URL: false,
  REDIS_HOST: true,
  REDIS_PORT: true,
  SYNCING_SERVER_GRPC_URL: true,
  AUTH_SERVER_GRPC_URL: false,
  SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET: true,
  WEBSOCKET_SYNC_FILES_URL: true,
  AUTH_JWT_SECRET: false,
  SQS_QUEUE_URL: true,
  API_GATEWAY_SQS_QUEUE_URL: true,
  SRN_DEPLOY_REVISION: true,
  SRN_DEPLOY_VERSION: false,
  SOMETHING_ONLY_A_NEWER_SERVER_KNOWS: true,
}

const topology = (overrides: Partial<DeploymentTopology> = {}): DeploymentTopology => ({
  recorded: true,
  mode: 'self-hosted',
  serviceProxySetting: 'unset',
  boundServiceProxy: 'http',
  cacheSetting: 'redis',
  syncSwitchSetting: 'unset',
  grpcSyncingProxyBound: false,
  grpcProxyBindableInThisMode: true,
  redisBound: true,
  presence: EVERY_GROUP_PRESENT,
  ...overrides,
})

const failingLanes = {
  observed: true,
  everDegraded: true,
  lanes: {
    'items-sync': {
      degradedCalls: 3,
      refusedCalls: 1,
      lastFailureClass: 'channel-unavailable',
      lastFailureAgeMs: 4000,
    },
  },
}

const SCENARIOS: Record<string, EnvironmentSectionInput> = {
  silent: {},
  homeServer: {
    topology: topology({
      mode: 'home-server',
      boundServiceProxy: 'direct-call',
      cacheSetting: 'memory',
      grpcProxyBindableInThisMode: false,
      redisBound: false,
      presence: {
        ...EVERY_GROUP_PRESENT,
        REDIS_HOST: false,
        API_GATEWAY_SQS_QUEUE_URL: false,
        WEBSOCKET_SYNC_FILES_URL: false,
      },
    }),
    runtime: { authRuntimeProbe: 'unreachable', processUptimeSeconds: 60 },
    deploymentMarker: { revision: 'unstamped', version: 'unstamped' },
  },
  homeServerSet: {
    topology: topology({ mode: 'home-server', boundServiceProxy: 'direct-call', cacheSetting: 'memory' }),
    runtime: { authRuntimeProbe: 'not-configured' },
    deploymentMarker: { revision: '', version: '' },
  },
  grpcFailing: {
    topology: topology({
      serviceProxySetting: 'grpc',
      boundServiceProxy: 'grpc',
      serviceProxyDecision: 'syncing-grpc-unreachable',
      internalGrpcSecretState: 'minted-ephemeral',
      presence: { ...EVERY_GROUP_PRESENT, AUTH_SERVER_GRPC_URL: false, SYNCING_SERVER_GRPC_URL: true },
    }),
    fallback: failingLanes,
    runtime: {
      authRuntimeProbe: 'answered',
      cookieSecure: false,
      cookiePartitioned: true,
      e2eTesting: true,
      authProcessUptimeSeconds: 30,
    },
    servedOverHttps: false,
    deploymentMarker: { revision: 'not-a-sha', version: '1' },
  },
  authUnreachable: {
    topology: topology({
      serviceProxySetting: 'grpc',
      boundServiceProxy: 'grpc',
      serviceProxyDecision: 'auth-grpc-unreachable',
      internalGrpcSecretState: 'mint-failed',
      cacheSetting: 'memory',
      presence: { ...EVERY_GROUP_PRESENT, REDIS_URL: true },
    }),
    fallback: { observed: true, everDegraded: false, lanes: { 'items-sync': { degradedCalls: 0, refusedCalls: 0 } } },
    runtime: { authRuntimeProbe: 'unreadable', cookieSecure: true, cookiePartitioned: false, e2eTesting: false },
    deploymentMarker: STAMPED,
  },
  secretTooShort: {
    topology: topology({ serviceProxyDecision: 'no-secret', internalGrpcSecretState: 'supplied', mode: 'unset' }),
    runtime: { authRuntimeProbe: 'something-new' },
    deploymentMarker: { revision: 'unstamped', version: 'unstamped' },
  },
  secretAbsent: {
    topology: topology({
      serviceProxyDecision: 'no-secret',
      internalGrpcSecretState: 'persisted',
      mode: 'other',
      presence: { SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET: false, REDIS_URL: false, REDIS_HOST: false },
    }),
  },
  secretUnmeasured: {
    topology: topology({ serviceProxyDecision: 'operator', internalGrpcSecretState: 'minted-persisted' }),
  },
  decisionUnset: { topology: topology({ serviceProxyDecision: 'unset', internalGrpcSecretState: 'not-colocated' }) },
  decisionOther: { topology: topology({ serviceProxyDecision: 'other', internalGrpcSecretState: 'unset' }) },
  decisionNew: { topology: topology({ serviceProxyDecision: 'brand-new', internalGrpcSecretState: 'other' }) },
  originNew: { topology: topology({ internalGrpcSecretState: 'brand-new' }) },
  oneInert: {
    topology: topology({
      presence: { REDIS_HOST: true, REDIS_URL: true, SYNCING_SERVER_GRPC_URL: false, AUTH_SERVER_GRPC_URL: false },
    }),
  },
  topologyUnknown: {
    topology: { recorded: false, presence: { PUBLIC_URL: true } } as unknown as DeploymentTopology,
  },
  unstampedWithoutVariables: {
    topology: topology({
      cacheSetting: 'memory',
      presence: { SRN_DEPLOY_REVISION: false, REDIS_URL: false, API_GATEWAY_SQS_QUEUE_URL: false },
    }),
    deploymentMarker: { revision: 'unstamped', version: 'unstamped' },
  },
  unstampedVariablesUnreported: {
    topology: topology({ presence: { PUBLIC_URL: true } }),
    deploymentMarker: { revision: '', version: '' },
  },
}

/** Words a language genuinely shares with English. */
const SAME_AS_ENGLISH: Partial<Record<string, readonly string[]>> = {
  de: ['adminDiagEnvRelevanceOptional'],
}

const messageOf = (text: DiagnosticUiKey | DiagnosticUiMessage): DiagnosticUiMessage =>
  typeof text === 'string' ? { key: text } : text

function emitted(model: SectionModel): Emitted[] {
  const out: Emitted[] = []
  const evidence = (value: unknown) => {
    const kind = (value as { kind?: string }).kind
    if (kind === 'proxy') {
      const proxy = value as { observed: unknown; cannotConfirm: unknown }
      for (const text of [proxy.observed, proxy.cannotConfirm]) {
        if (typeof text === 'object' && text !== null) {
          out.push({ message: text as DiagnosticUiMessage })
        }
      }
    }
    const becauseUi = (value as { becauseUi?: DiagnosticUiKey; because?: string }).becauseUi
    if (becauseUi !== undefined) {
      out.push({ message: { key: becauseUi }, english: (value as { because: string }).because })
    }
  }

  for (const block of model.blocks) {
    if (block.ui?.heading) {
      out.push({ message: { key: block.ui.heading }, english: String(block.heading) })
    }
    if (block.ui?.description) {
      out.push({ message: { key: block.ui.description }, english: block.description })
    }
    if (block.ui?.emptyNote) {
      out.push({ message: { key: block.ui.emptyNote }, english: block.emptyNote })
    }
    for (const row of block.rows) {
      if (row.ui?.label) {
        out.push({ message: { key: row.ui.label, values: row.ui.labelValues }, english: String(row.label) })
      }
      if (row.ui?.note) {
        out.push({ message: { key: row.ui.note }, english: row.ui.noteSuffix ? undefined : row.note })
      }
      if (row.ui?.noteSuffix) {
        out.push({ message: { key: row.ui.noteSuffix } })
      }
      if (row.ui?.value) {
        out.push({ message: row.ui.value, english: String(row.value) })
      }
      for (const part of row.ui?.valueParts ?? []) {
        if (typeof part === 'object') {
          out.push({ message: part as DiagnosticUiMessage })
        }
      }
      evidence(row.evidence)
    }
    for (const finding of block.findings) {
      if (finding.ui) {
        out.push({ message: { key: finding.ui.title, values: finding.ui.titleValues }, english: finding.title })
        if (finding.ui.detail) {
          out.push({ message: { key: finding.ui.detail, values: finding.ui.detailValues }, english: finding.detail })
        }
        for (const part of finding.ui.detailParts ?? []) {
          out.push({ message: part })
        }
      }
      evidence(finding.evidence)
      const remedy = finding.remedy
      if (remedy?.ui) {
        out.push({ message: remedy.ui.summary, english: remedy.summary })
        remedy.ui.steps?.forEach((step, index) => out.push({ message: { key: step }, english: remedy.steps[index] }))
        remedy.ui.because?.forEach((fact, index) =>
          out.push({ message: messageOf(fact), english: remedy.because[index] }),
        )
      }
    }
  }

  return out
}

const translate = ({ key, values }: DiagnosticUiMessage): string => i18n.t(key, { ns: 'settings', ...values })

const everything = (): Emitted[] => Object.values(SCENARIOS).flatMap((input) => emitted(buildEnvironmentSection(input)))

const ownKeys = Object.keys(adminDiagnosticsEnvironment)

/**
 * Defensive fallbacks no reachable classification produces today: every `inert`
 * classification writes its own note, so the generic inert sentence only shows
 * if a future classification forgets to. It is translated like the rest.
 */
const FALLBACK_ONLY = ['adminDiagEnvConfigInertNote']

beforeAll(() => {
  initializeI18n()
})

afterEach(async () => {
  await changeLanguage('en-US')
})

describe('environmentSection localisation', () => {
  it('reaches every key of its copy module from some deployment', () => {
    const reached = new Set<string>(everything().map(({ message }) => message.key))

    expect(ownKeys.filter((key) => !reached.has(key) && !FALLBACK_ONLY.includes(key))).toEqual([])
  })

  it('renders in English exactly the text the copyable report carries', async () => {
    await changeLanguage('en-US')
    const compared = everything().filter((entry) => entry.english !== undefined)

    expect(compared.length).toBeGreaterThan(150)
    for (const { message, english } of compared) {
      expect({ key: message.key, text: translate(message) }).toEqual({ key: message.key, text: english })
    }
  })

  it.each(['pt-PT', 'de', 'ar', 'ja'])('renders its own text in %s for every key it emits', async (language) => {
    await changeLanguage('en-US')
    const shared = SAME_AS_ENGLISH[language] ?? []
    const own = everything().filter(
      ({ message }) => message.key.startsWith('adminDiagEnv') && !shared.includes(message.key),
    )
    const english = own.map(({ message }) => translate(message))

    await changeLanguage(language)
    own.forEach(({ message }, index) => {
      const text = translate(message)
      expect({ key: message.key, missing: text === message.key, sameAsEnglish: text === english[index] }).toEqual({
        key: message.key,
        missing: false,
        sameAsEnglish: false,
      })
    })
  })

  it('switches headings, values and interpolated remedies with the language, keeping names verbatim', async () => {
    const model = buildEnvironmentSection(SCENARIOS.grpcFailing)
    const listener = emitted(model).find(
      ({ message }) => message.key === 'adminDiagEnvRemedyListenerBecauseDecision',
    )?.message
    const inert = emitted(buildEnvironmentSection(SCENARIOS.oneInert)).find(
      ({ message }) => message.key === 'adminDiagEnvRemedyInertSummaryOne',
    )?.message

    expect(listener?.values).toEqual({ decision: 'syncing-grpc-unreachable' })
    expect(inert?.values).toEqual({ count: '1', keys: 'REDIS_HOST' })

    await changeLanguage('pt-PT')
    expect(translate({ key: 'adminDiagEnvSessionHeading' })).toBe('Sessões e cookies')
    expect(translate({ key: 'adminDiagEnvFlagOff' })).toBe('inativo')
    expect(translate(listener as DiagnosticUiMessage)).toContain('"syncing-grpc-unreachable"')
    expect(translate(inert as DiagnosticUiMessage)).toContain('REDIS_HOST')

    await changeLanguage('de')
    expect(translate({ key: 'adminDiagEnvShapeHeading' })).toBe('Bereitstellungsform')
    expect(translate(inert as DiagnosticUiMessage)).toMatch(/^Eine Variable ist gesetzt .*REDIS_HOST/)
  })
})
