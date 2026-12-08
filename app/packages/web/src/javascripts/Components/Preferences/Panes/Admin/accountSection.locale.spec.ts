import adminAccountDiagnostics from '@/Internationalization/Resources/en/adminAccountDiagnostics'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { buildAccountSection, type AccountSectionInput } from './accountSection'
import type { SectionModel } from './diagnosticsSections'
import type { DiagnosticUiKey, DiagnosticUiMessage } from './diagnosticsUiCopy'

/**
 * The Account, space & requirements section renders every heading, label, note,
 * worded value, finding, remedy and evidence sentence through `ui` keys. This walks
 * the keys the model actually emits across enough accounts to reach every one of
 * them, and checks three things: English renders exactly the text the copyable
 * report carries, the other locales render their own text, and no key in the
 * module is left unreachable.
 */

type Emitted = { message: DiagnosticUiMessage; english?: string }

const SCENARIOS: Record<string, AccountSectionInput> = {
  healthyAdmin: {
    adminAccess: { payloadRead: true },
    observations: {
      signedIn: true,
      firstPartyServer: true,
      clientBelievesAdmin: true,
      roles: ['ADMIN_USER', 'SOMETHING_NEWER'],
      entitledToSharedVaults: true,
      subscriptionPresent: true,
      subscriptionPlan: 'PRO_PLAN',
      subscriptionEndsInSeconds: 86_400,
      fileUploadBytesUsed: 10,
      fileUploadBytesLimit: 1_000_000_000,
      fileAllowanceOrigin: 'plan-default',
      itemBytesUsed: 5_000_000,
      itemBytesComplete: true,
      itemUsageReading: 'reported',
      fileCensus: 'present',
      localUsageBytes: 100,
      localSoftCapBytes: 1_000,
      liveSyncEnabledForAccount: true,
      collaborationEnabledForAccount: true,
      serverOperations: ['AN_OPERATION_FROM_THE_FUTURE'],
      protocolVersion: 2,
    },
  },
  signedOutRefused: {
    adminAccess: { status: 403 },
    observations: {
      signedIn: false,
      clientBelievesAdmin: false,
      entitledToSharedVaults: false,
      subscriptionPresent: true,
      fileAllowanceOrigin: 'no-subscription-record',
      fileUploadBytesLimit: 0,
      spaceFigureSource: 'read-threw',
      itemUsageReading: 'endpoint-absent',
      localSoftCapBytes: 0,
      flagReading: 'admin-required',
      fallbackReason: 'live-sync-disabled',
    },
  },
  cancelledNearlyFull: {
    adminAccess: { status: 401 },
    observations: {
      subscriptionPresent: true,
      subscriptionCancelled: true,
      fileUploadBytesUsed: 95,
      fileUploadBytesLimit: 100,
      itemBytesUsed: 1,
      itemBytesComplete: false,
      localUsageBytes: 2_000,
      localSoftCapBytes: 1_000,
      flagReading: 'read-threw',
    },
  },
  expiredExhausted: {
    adminAccess: { status: 404 },
    observations: {
      subscriptionPresent: true,
      subscriptionEndsInSeconds: -5,
      fileUploadBytesUsed: 200,
      fileUploadBytesLimit: 100,
      itemUsageReading: 'read-threw',
      liveSyncEnabledForAccount: false,
    },
  },
  offlineUnrecorded: {
    adminAccess: { status: 500 },
    observations: {
      offlineSubscription: true,
      fileUploadBytesLimit: -1,
      spaceFigureSource: 'read-carried-no-figure',
      fileCensus: 'present',
      itemUsageReading: 'not-attempted',
    },
  },
  neverUploaded: {
    adminAccess: {},
    observations: { spaceFigureSource: 'read-carried-no-figure', fileCensus: 'none' },
  },
  stillLoading: {
    observations: { spaceFigureSource: 'read-carried-no-figure', fileCensus: 'not-loaded' },
  },
  allowanceMissing: {
    observations: { fileUploadBytesUsed: 10, spaceFigureSource: 'read-carried-no-figure' },
  },
  nobodyAsked: {
    observations: { spaceFigureSource: 'not-attempted' },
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
        out.push({ message: { key: row.ui.note }, english: row.note })
      }
      if (row.ui?.value) {
        out.push({ message: row.ui.value, english: String(row.value) })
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

const everything = (): Emitted[] => Object.values(SCENARIOS).flatMap((input) => emitted(buildAccountSection(input)))

const ownKeys = Object.keys(adminAccountDiagnostics)

beforeAll(() => {
  initializeI18n()
})

afterEach(async () => {
  await changeLanguage('en-US')
})

describe('accountSection localisation', () => {
  it('reaches every key of its copy module from some account', () => {
    const reached = new Set(everything().map(({ message }) => message.key))

    expect(ownKeys.filter((key) => !reached.has(key as DiagnosticUiKey))).toEqual([])
  })

  it('renders in English exactly the text the copyable report carries', async () => {
    await changeLanguage('en-US')
    const compared = everything().filter((entry) => entry.english !== undefined)

    expect(compared.length).toBeGreaterThan(200)
    for (const { message, english } of compared) {
      expect({ key: message.key, text: translate(message) }).toEqual({ key: message.key, text: english })
    }
  })

  it.each(['pt-PT', 'de', 'ja', 'ar'])('renders its own text in %s for every key it emits', async (language) => {
    await changeLanguage('en-US')
    const own = everything().filter(({ message }) => message.key.startsWith('adminDiagAccount'))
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

  it('switches headings, worded values and the interpolated quota remedy with the language', async () => {
    const model = buildAccountSection(SCENARIOS.cancelledNearlyFull)
    const near = emitted(model).find(({ message }) => message.key === 'adminDiagAccountRemedyQuotaNearBecause')?.message

    expect(near?.values).toEqual({ percent: '90' })
    expect(translate(near as DiagnosticUiMessage)).toContain('90% of the reported limit')

    await changeLanguage('pt-PT')
    expect(translate({ key: 'adminDiagAccountHeadingAccess' })).toBe('Conta e acesso')
    expect(translate({ key: 'adminDiagAccountValueRefused403' })).toBe('recusada pelo servidor (403)')
    expect(translate(near as DiagnosticUiMessage)).toContain('90%')

    await changeLanguage('de')
    expect(translate({ key: 'adminDiagAccountValueQuotaNearlyFull' })).toBe('fast voll')
    expect(translate(near as DiagnosticUiMessage)).toContain('90 %')
  })

  it('keeps the copyable report in English whatever the screen language is', async () => {
    await changeLanguage('pt-PT')
    const model = buildAccountSection(SCENARIOS.signedOutRefused)
    const access = model.blocks.find((block) => block.ui?.heading === 'adminDiagAccountHeadingAccess')

    expect(String(access?.heading)).toBe('Account and access')
    expect(access?.rows.map((row) => String(row.value))).toContain('signed out')
  })
})
