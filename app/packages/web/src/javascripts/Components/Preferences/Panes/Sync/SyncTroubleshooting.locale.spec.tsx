/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SyncTroubleshooting from './SyncTroubleshooting'

jest.mock('@/Services/SyncTransport/ClientSyncDiagnostics', () => ({
  readClientSyncReport: () => ({
    account: { signedIn: false, manualSync: false },
    browser: { online: true },
    startup: { localDatabaseLoaded: true },
    transport: {
      state: 'CONNECTING',
      fallbackReason: 'ticket-expired',
      fallbackExplanation: 'The ticket aged out before it was redeemed.',
      saveLane: { usable: true },
      transitions: [{ state: 'READY', msSinceLedgerStart: 2550 }],
    },
    events: [{ event: 'sync-started', elapsedMs: 1500 }],
    requests: [],
    itemConflictRounds: [],
  }),
}))

it('localises elapsed times and connection labels while preserving the report', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  try {
    initializeI18n()
    await changeLanguage('en-US')
    act(() => root.render(<SyncTroubleshooting application={{} as WebApplication} />))
    const show = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'View report')
    expect(show).toBeDefined()
    act(() => show?.click())
    const report = container.querySelector('textarea')?.value
    expect(JSON.parse(report!).transport.state).toBe('CONNECTING')
    expect(container.querySelector('time')?.textContent).toContain('1.5')

    await act(() => changeLanguage('pt-PT'))
    const elapsed = Array.from(container.querySelectorAll('time'), (node) => node.textContent)
    expect(elapsed[0]).toContain('1,5')
    expect(elapsed[1]).toContain('2,6')
    expect(container.textContent).toContain('A estabelecer ligação')
    expect(container.querySelector('textarea')?.value).toBe(report)

    await act(() => changeLanguage('zh-CN'))
    expect(container.textContent).toContain('正在连接')
    expect(container.textContent).toContain('身份验证票据在使用前已过期。')
    expect(container.querySelector('textarea')?.value).toBe(report)

    await act(() => changeLanguage('de'))
    expect(container.textContent).toContain('Verbindung wird aufgebaut')
    expect(container.textContent).toContain('Das Authentifizierungsticket war vor der Verwendung abgelaufen.')
    expect(container.querySelector('textarea')?.value).toBe(report)
  } finally {
    act(() => root.unmount())
    container.remove()
    environment.IS_REACT_ACT_ENVIRONMENT = previous
    await changeLanguage('en-US')
  }
})
