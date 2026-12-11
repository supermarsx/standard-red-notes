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
      saveLane: { usable: false, code: 'SOCKET_NOT_READY' },
      transitions: [
        { state: 'READY', reason: 'other', msSinceLedgerStart: 2500 },
        { state: 'CONNECTING', reason: 'ticket-expired', msSinceLedgerStart: 2550 },
      ],
    },
    events: [{ event: 'sync-started', elapsedMs: 1500 }],
    requests: [],
    itemConflictRounds: [],
  }),
}))

it('localises elapsed times, connection labels and save status while preserving the report', async () => {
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
    expect(JSON.parse(report!).transport.saveLane).toEqual({ usable: false, code: 'SOCKET_NOT_READY' })
    expect(container.querySelector('dd code')?.textContent).toBe('ticket-expired')
    expect(container.querySelector('dd code')?.parentElement?.textContent).toContain('The ticket aged out')
    expect(container.textContent).toContain('This version does not recognize the reported connection reason.')
    expect(container.textContent).toContain('The WebSocket connection is not ready to save yet.')
    expect(container.querySelector('time')?.textContent).toContain('1.5')

    await act(() => changeLanguage('pt-PT'))
    const elapsed = Array.from(container.querySelectorAll('time'), (node) => node.textContent)
    expect(elapsed[0]).toContain('1,5')
    expect(elapsed[1]).toContain('2,6')
    expect(container.textContent).toContain('A estabelecer ligação')
    expect(container.textContent).toContain('A ligação WebSocket ainda não está pronta para gravar.')
    expect(container.querySelector('textarea')?.value).toBe(report)

    await act(() => changeLanguage('zh-CN'))
    expect(container.textContent).toContain('正在连接')
    expect(container.textContent).toContain('身份验证票据在使用前已过期。')
    expect(container.textContent).toContain('WebSocket 连接尚未准备好保存。')
    expect(container.querySelector('textarea')?.value).toBe(report)

    await act(() => changeLanguage('de'))
    expect(container.textContent).toContain('Verbindung wird aufgebaut')
    expect(container.textContent).toContain('Das Authentifizierungsticket war vor der Verwendung abgelaufen.')
    expect(container.textContent).toContain('Speicherstatus über WebSocket')
    expect(container.textContent).toContain('Der WebSocket ist noch nicht zum Speichern bereit.')
    const reasonCodes = [...container.querySelectorAll('dd code')].map((node) => node.textContent)
    expect(reasonCodes).toEqual(['ticket-expired', 'SOCKET_NOT_READY'])
    const transitions = [...container.querySelectorAll('details li')]
    expect(transitions[0].textContent).toContain('Das Authentifizierungsticket war vor der Verwendung abgelaufen.')
    expect(transitions[1].textContent).toContain('Diese Version erkennt den gemeldeten Verbindungsgrund nicht.')
    expect(container.querySelector('textarea')?.value).toBe(report)
  } finally {
    act(() => root.unmount())
    container.remove()
    environment.IS_REACT_ACT_ENVIRONMENT = previous
    await changeLanguage('en-US')
  }
})
