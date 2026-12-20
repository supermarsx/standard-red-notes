/**
 * The admin tabs' own interface copy follows the interface language: the
 * diagnostics summary's one-line reason per section, and the storage-limit unit
 * names on the user editor. The diagnostics REPORT stays English by design and is
 * covered by its own specs; this file only proves the pane-side wording moves.
 */
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('@standardrednotes/toast', () => ({
  addToast: jest.fn(),
  ToastType: { Error: 'error', Success: 'success', Regular: 'regular' },
}))
jest.mock('@standardrednotes/snjs', () => ({
  isErrorResponse: (response: unknown) => Boolean((response as { error?: unknown })?.error),
  classNames: (...values: unknown[]) => values.filter(Boolean).join(' '),
  PrefKey: { StorageMaxUsageBytes: 'storageMaxUsageBytes' },
  ApplicationEvent: { SignedIn: 'signed-in', SignedOut: 'signed-out' },
  SettingName: {
    NAMES: { FileUploadBytesUsed: 'FILE_UPLOAD_BYTES_USED', FileUploadBytesLimit: 'FILE_UPLOAD_BYTES_LIMIT' },
    create: (name: string) => ({ getValue: () => ({ name }) }),
  },
  ContentType: { TYPES: { File: 'SN|FileItem', Note: 'Note' } },
  UuidGenerator: { GenerateUuid: () => 'made-up' },
}))
jest.mock('@/Constants/BuildRevision', () => ({ WebBuildRevision: 'c'.repeat(40) }))
jest.mock('@/Utils/TabCensus', () => ({ takeTabCensus: async () => undefined }))
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))
jest.mock('@standardrednotes/ui-services', () => ({ confirmDialog: jest.fn().mockResolvedValue(true) }))
jest.mock('@standardrednotes/filepicker', () => ({ formatSizeToReadableString: (bytes: number) => `${bytes} B` }))

import { sectionReason } from './AdminDiagnosticsTab'
import { localizedByteUnit } from './AdminUsersTab'
import type { DiagnosticUiCopy } from './diagnosticsUiCopy'
import type { SectionModel, Verdict } from './diagnosticsSections'

const copy: DiagnosticUiCopy = (key, values) => i18n.t(`settings:${key}`, { ...values })

type RowStub = { verdict: Verdict; label: string; check?: { id: string } }

/**
 * Only the fields `sectionReason` reads. The function takes no `instanceof`
 * branch, so a structural stand-in exercises the same code a built model does.
 */
const model = (worstVerdict: Verdict, rows: RowStub[]): SectionModel =>
  ({ worstVerdict, headline: undefined, blocks: [{ rows }] }) as unknown as SectionModel

beforeAll(() => {
  initializeI18n()
})

afterAll(async () => {
  await changeLanguage('en-US')
})

describe('diagnostics section reason', () => {
  const untested = model('untested', [
    { verdict: 'untested', label: 'Socket ticket' },
    { verdict: 'untested', label: 'Capability descriptor' },
    { verdict: 'healthy', label: 'Ignored' },
  ])
  const healthy = model('healthy', [{ verdict: 'healthy', label: 'Ignored' }])

  it('reads in English by default', async () => {
    await changeLanguage('en-US')

    expect(sectionReason(untested, copy)).toBe('Not tested: Socket ticket, and 1 more')
    expect(sectionReason(healthy, copy)).toBe('Everything this section read is working.')
  })

  it('keeps the English default when no copy is passed, as the report-side callers expect', () => {
    expect(sectionReason(healthy)).toBe('Everything this section read is working.')
  })

  it('relocalizes the status, the joiner and the no-finding sentence', async () => {
    await changeLanguage('pt-PT')
    expect(sectionReason(untested, copy)).toBe('Não testado: Socket ticket e mais 1')
    expect(sectionReason(healthy, copy)).toBe('Tudo o que esta secção leu está a funcionar.')

    await changeLanguage('de')
    expect(sectionReason(untested, copy)).toBe('Nicht geprüft: Socket ticket und 1 weitere')
    expect(sectionReason(healthy, copy)).toBe('Alles, was dieser Abschnitt gelesen hat, funktioniert.')
  })

  it('names a check row by its localized check title', async () => {
    await changeLanguage('pt-PT')
    const checkRow = model('untested', [{ verdict: 'untested', label: 'Socket ticket', check: { id: 'ticket' } }])

    expect(sectionReason(checkRow, copy, { checkTitle: (id) => `«${id}»` })).toBe('Não testado: «ticket»')
  })
})

describe('storage limit unit names', () => {
  it('uses the locale’s own byte-unit symbols', () => {
    expect([localizedByteUnit('megabyte', 'en-US'), localizedByteUnit('gigabyte', 'en-US')]).toEqual(['MB', 'GB'])
    expect([localizedByteUnit('megabyte', 'fr'), localizedByteUnit('gigabyte', 'fr')]).toEqual(['Mo', 'Go'])
    expect(localizedByteUnit('gigabyte', 'ru')).toBe('ГБ')
  })
})
