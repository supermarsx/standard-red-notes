import adminBackendDiagnostics from '@/Internationalization/Resources/en/adminBackendDiagnostics'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { buildBackendSection, type BackendSectionInput } from './backendSection'
import type { DeploymentTopology } from './diagnosticRemedies'
import type { SectionModel } from './diagnosticsSections'
import type { DiagnosticUiKey, DiagnosticUiMessage } from './diagnosticsUiCopy'

/**
 * The Database & internal communications section renders every label, note,
 * finding, remedy and evidence sentence through `ui` keys. This walks the keys
 * the model actually emits across enough deployments to reach every one of them,
 * and checks three things: English renders exactly the text the copyable report
 * carries, the other locales render their own text, and no key in the module is
 * left unreachable.
 */

type Emitted = { message: DiagnosticUiMessage; english?: string }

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
  presence: {},
  ...overrides,
})

const status = (gatewayRedis: unknown, authDb: unknown): Record<string, unknown> => ({
  health: {
    gateway: { redis: gatewayRedis },
    auth: { reachable: true, status: 'ready', checks: { db: authDb, redis: false }, responseTimeMs: 120 },
  },
  services: [{ name: 'api-gateway', reachable: true, status: 'ok' }],
})

const SCENARIOS: Record<string, BackendSectionInput> = {
  unauthorized: { statusError: 'Could not load: 401' },
  forbidden: { statusError: 'Could not load: 403' },
  badGateway: { statusError: 'Bad Gateway (502)' },
  notFound: { statusError: 'Could not load: 404' },
  unreachable: { statusError: 'could not reach the server' },
  other: { statusError: 'something else entirely' },
  failing: {
    serverStatus: status(false, false),
    topology: topology(),
    datastore: {
      connectionState: 'handle-only',
      writeProbe: 'refused',
      migrationsApplied: false,
      pendingMigrations: 3,
      poolInUse: 9,
      poolSize: 10,
      readRoundTripMs: 5,
      writeRoundTripMs: 7,
    },
  },
  cacheAbsent: {
    serverStatus: status(null, true),
    topology: topology(),
    datastore: { writeProbe: 'accepted', migrationsApplied: false, pendingMigrations: 1 },
  },
  unknownShape: {
    serverStatus: status(false, true),
    datastore: { migrationsApplied: false, poolSize: 4 },
  },
  schemaUnreadable: {
    serverStatus: status(true, true),
    topology: topology({ mode: 'home-server' }),
    datastore: { connectionState: 'connected' },
  },
  datastoreSilent: { serverStatus: status(true, true), topology: topology({ mode: 'home-server' }) },
  probesFailing: {
    serverStatus: {
      ...status(true, true),
      services: [
        { name: 'api-gateway', reachable: true, status: 'ok' },
        { name: 'auth', reachable: true, status: 'degraded', responseTimeMs: 2900 },
        { name: 'syncing-server', reachable: true, status: 'down', responseTimeMs: 40 },
        { name: 'files', reachable: false, status: 'down', responseTimeMs: 2500 },
        { name: 'revisions', reachable: true, status: 'ok', responseTimeMs: 30 },
        { name: 'websocket-gateway', reachable: false, status: 'unknown' },
        { name: 'something-newer', reachable: true, status: 'ok' },
      ],
    },
    topology: topology({
      presence: { FILES_SERVER_PROBE_URL: true, SQS_QUEUE_URL: true, API_GATEWAY_SQS_QUEUE_URL: false },
    }),
    buildIdentified: false,
    queues: { separation: 'inherited-shared-queue', consumerCount: 2 },
  },
  oneProbeAnswering: {
    serverStatus: {
      ...status(true, true),
      services: [
        { name: 'syncing-server', reachable: true, status: 'down' },
        { name: 'files', reachable: true, status: 'ok', responseTimeMs: 20 },
      ],
    },
    topology: topology({
      presence: { FILES_SERVER_PROBE_URL: false, SQS_QUEUE_URL: true, API_GATEWAY_SQS_QUEUE_URL: true },
    }),
    queues: {},
  },
  inProcess: {
    serverStatus: {
      ...status(true, true),
      services: [{ name: 'syncing-server', reachable: false, status: 'unknown' }],
    },
    topology: topology({
      mode: 'home-server',
      boundServiceProxy: 'direct-call',
      presence: { SQS_QUEUE_URL: false, API_GATEWAY_SQS_QUEUE_URL: false },
    }),
    queues: { separation: 'in-process-fan-out' },
  },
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
        out.push({ message: row.ui.value })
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

const everything = (): Emitted[] => Object.values(SCENARIOS).flatMap((input) => emitted(buildBackendSection(input)))

const ownKeys = Object.keys(adminBackendDiagnostics)

beforeAll(() => {
  initializeI18n()
})

afterEach(async () => {
  await changeLanguage('en-US')
})

describe('backendSection localisation', () => {
  it('reaches every key of its copy module from some deployment', () => {
    const reached = new Set(everything().map(({ message }) => message.key))

    expect(ownKeys.filter((key) => !reached.has(key as DiagnosticUiKey))).toEqual([])
  })

  it('renders in English exactly the text the copyable report carries', async () => {
    await changeLanguage('en-US')
    const compared = everything().filter((entry) => entry.english !== undefined)

    expect(compared.length).toBeGreaterThan(100)
    for (const { message, english } of compared) {
      expect({ key: message.key, text: translate(message) }).toEqual({ key: message.key, text: english })
    }
  })

  it.each(['pt-PT', 'de', 'ar'])('renders its own text in %s for every key it emits', async (language) => {
    await changeLanguage('en-US')
    const own = everything().filter(({ message }) => message.key.startsWith('adminDiagBackend'))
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

  it('switches block headings, values and interpolated remedies with the language', async () => {
    const failing = buildBackendSection(SCENARIOS.failing)
    const storage = failing.blocks.find((block) => block.ui?.heading === 'adminDiagBackendStorageHeading')
    const migrations = emitted(failing).find(
      ({ message }) => message.key === 'adminDiagBackendMigrationsRemedySummaryMany',
    )?.message

    expect(storage).toBeDefined()
    expect(migrations?.values).toEqual({ pending: '3' })

    await changeLanguage('pt-PT')
    expect(translate({ key: 'adminDiagBackendStorageHeading' })).toBe('Armazenamento persistente')
    expect(translate(migrations as DiagnosticUiMessage)).toContain('migrações em atraso: 3')

    await changeLanguage('de')
    expect(translate({ key: 'adminDiagBackendValueNoClientBound' })).toBe('kein Client gebunden')
    expect(translate(migrations as DiagnosticUiMessage)).toContain('ausstehend: 3')
  })

  it('keeps service names and counts verbatim inside the localised probe remedy', async () => {
    const failing = emitted(buildBackendSection(SCENARIOS.probesFailing))
    const summary = failing.find(({ message }) => message.key === 'adminDiagBackendProbeFailedRemedySummaryMany')

    expect(summary?.message.values).toEqual({ failed: '3', services: 'auth, syncing-server, files' })

    await changeLanguage('ar')
    const arabic = translate(summary?.message as DiagnosticUiMessage)
    expect(arabic).toContain('auth, syncing-server, files')
    expect(arabic).toContain('3')
    expect(arabic).not.toContain('readiness probes')
  })
})
