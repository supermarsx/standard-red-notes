/** @jest-environment jsdom */
import { toastStore } from '@standardrednotes/toast'
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AdminAuditTab from './AdminAuditTab'
import { auditEntriesToCSV, triggerBlobDownload, type AuditExportEntry } from './adminExportUtils'

jest.mock('./adminExportUtils', () => ({
  ...jest.requireActual('./adminExportUtils'),
  triggerBlobDownload: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const entries: AuditExportEntry[] = [
  {
    uuid: 'first',
    actorUuid: 'actor-id',
    action: 'login.success',
    targetType: 'user',
    targetUuid: 'target-id',
    createdAt: '2026-02-13T14:15:00Z',
    ip: '192.0.2.14',
    metadata: { transport: 'socket', device: 'client-id' },
  },
  {
    uuid: 'unknown',
    actorUuid: null,
    action: 'vendor:next.event',
    targetType: 'vendor:target',
    targetUuid: 'target-unknown-id',
    createdAt: 'unknown-timestamp',
    ip: null,
    metadata: null,
  },
]

let container: HTMLDivElement
let root: Root

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('relabels audit events, timestamps, and download filenames while preserving the raw export', async () => {
  const adminGetAuditLog = jest.fn().mockResolvedValue({ status: 200, data: { entries, total: 51, offset: 0 } })
  const adminListUsers = jest.fn().mockResolvedValue({
    status: 200,
    data: {
      users: [
        { uuid: 'actor-id', email: 'account@example.test' },
        { uuid: 'target-id', email: 'target@example.test' },
      ],
    },
  })
  const application = { legacyApi: { adminGetAuditLog, adminListUsers } } as unknown as WebApplication
  await act(async () => root.render(<AdminAuditTab application={application} noteIfForbidden={jest.fn()} />))
  const action = container.querySelector('[title="login.success"]')
  const friendly = container.querySelector<HTMLInputElement>('input[aria-label="Show friendly names"]')!
  const timestamp = container.querySelector('time')!
  expect(action?.textContent).toBe('Sign-in succeeded')
  expect(container.textContent).toContain('account@example.test')
  expect(container.textContent).toContain('target@example.test')
  await act(async () => friendly.click())
  expect(friendly.checked).toBe(false)
  expect(container.textContent).toContain('actor-id')
  expect(container.textContent).not.toContain('account@example.test')

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[title="login.success"]')).toBe(action)
  expect(action?.textContent).toBe('Início de sessão bem-sucedido')
  expect(timestamp.textContent).toBe(new Date(entries[0].createdAt).toLocaleString('pt-PT'))
  expect(timestamp.dateTime).toBe(entries[0].createdAt)
  expect(container.querySelector('input[aria-label="Mostrar nomes legíveis"]')).toBe(friendly)
  expect(friendly.checked).toBe(false)
  expect(container.textContent).toContain('Alvo: Utilizador target-id')
  expect(container.textContent).toContain('vendor:next.event')
  expect(container.textContent).toContain('vendor:target')
  expect(container.textContent).toContain('transport: socket, device: client-id')
  expect(container.querySelector('button[aria-label="Entradas mais antigas"]')).not.toBeNull()
  expect(adminGetAuditLog).toHaveBeenCalledTimes(1)
  expect(adminListUsers).toHaveBeenCalledTimes(1)

  const download = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === i18n.t('common:download'),
  )
  await act(async () => download?.click())
  expect(triggerBlobDownload).toHaveBeenCalledWith(
    expect.stringMatching(/^srn-auditoria-\d{8}-\d{4}\.csv$/),
    auditEntriesToCSV(entries),
    'text/csv;charset=utf-8',
  )
})

it('relabels a completed audit load failure without retrying or repeating its permission check', async () => {
  const forbidden = { status: 403, data: {} }
  const adminGetAuditLog = jest.fn().mockResolvedValue(forbidden)
  const adminListUsers = jest.fn().mockResolvedValue({ status: 200, data: { users: [] } })
  const noteIfForbidden = jest.fn()
  const application = { legacyApi: { adminGetAuditLog, adminListUsers } } as unknown as WebApplication

  await act(async () => root.render(<AdminAuditTab application={application} noteIfForbidden={noteIfForbidden} />))
  const error = () => toastStore.get().at(-1)?.message
  expect(error()).toContain('Could not load the audit log')
  await act(() => changeLanguage('pt-PT'))
  expect(error()).toBe('Não foi possível carregar o registo de auditoria. Poderá estar desativado neste servidor.')
  expect(adminGetAuditLog).toHaveBeenCalledTimes(1)
  expect(noteIfForbidden).toHaveBeenCalledTimes(1)
  expect(noteIfForbidden).toHaveBeenCalledWith(forbidden)
})
