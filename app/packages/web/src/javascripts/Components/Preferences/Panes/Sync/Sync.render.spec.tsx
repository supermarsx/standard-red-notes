/**
 * @jest-environment jsdom
 *
 * Sync pane — RENDER guard for the subtab restructure (t52).
 *
 * The Sync pane uses PreferencesSubtabs to mount only the selected panel. tsc +
 * the pure syncSummary/syncStatus unit tests staying green does NOT prove the
 * pane actually renders its tab bar and mounts a panel — a mis-wired tab array
 * or a subtab whose content throws would compile fine yet render blank. This
 * spec drives the REAL <Sync> in jsdom and pins:
 *   (a) the subtab titles appear in the tab bar;
 *   (b) the default (Overview) panel mounts non-empty — the primary "Sync now"
 *       action is present;
 *   (c) clicking a second tab (Conflicts) swaps the mounted panel content.
 *
 * The repo has no @testing-library, so we drive React directly with
 * react-dom/client's createRoot + act (mirroring TrustedDevices.spec).
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'

beforeAll(() => {
  initializeI18n()
})

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

jest.mock('@/Achievements', () => ({
  achievements: { increment: () => undefined },
  METRICS: { manualSyncTotal: 'manualSyncTotal' },
}))

// Deterministic connectivity: a signed-in, connected account so the Overview
// card resolves to "Connected" and the "Sync now" action is enabled.
jest.mock('@/Hooks/useConnectionStatus', () => ({
  useConnectionStatus: () => ({ kind: 'online', signedOut: false, lastSyncDate: undefined }),
}))

jest.mock('@/Utils/ManualSyncSetting', () => ({
  getManualSyncModeEnabled: () => false,
  setManualSyncModeEnabled: () => undefined,
  subscribeManualSyncMode: () => () => undefined,
}))

// The Conflicts child owns the third subtab; it pulls in the whole sync-conflict
// service surface, unrelated to proving the tab swaps. Stub it with a sentinel.
jest.mock('@/Components/Preferences/Panes/Conflicts/Conflicts', () => ({
  __esModule: true,
  default: () => createElement('div', null, 'CONFLICTS_PANEL_SENTINEL'),
}))

import Sync from './Sync'
import { ClientSyncDiagnostics } from '@/Services/SyncTransport/ClientSyncDiagnostics'
import { toastStore, ToastType } from '@standardrednotes/toast'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeApplication = () =>
  ({
    clientSyncDiagnostics: new ClientSyncDiagnostics(),
    isStarted: () => true,
    isLaunched: () => true,
    hasAccount: () => true,
    version: '2.0.0',
    syncSaveLane: { usable: false, code: 'SOCKET_NOT_READY' },
    items: {
      getItems: () => [],
      streamItems: () => () => undefined,
      findItem: () => undefined,
    },
    addEventObserver: () => () => undefined,
    navigationController: {
      tagOrFolderHasAnyLocalOnlyNotes: () => false,
    },
    sync: {
      setManualSyncMode: () => undefined,
      sync: async () => undefined,
      getSyncStatus: () => ({ error: undefined }),
      isDatabaseLoaded: () => false,
      getLastSyncDate: () => undefined,
    },
  }) as unknown as import('@/Application/WebApplication').WebApplication

let container: HTMLElement
let root: Root
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

beforeEach(() => {
  jest.clearAllMocks()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  toastStore.set([])
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
  } else {
    Reflect.deleteProperty(navigator, 'clipboard')
  }
})

const render = async (application = makeApplication()) => {
  await act(async () => {
    root.render(createElement(Sync, { application }))
  })
}

const tabButtons = () => Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[]

const clickTab = async (title: string) => {
  const tab = tabButtons().find((b) => (b.textContent ?? '').includes(title))
  expect(tab).toBeDefined()
  await act(async () => {
    tab?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('Sync pane renders its subtabs', () => {
  it('reports a resolved SDK sync failure without announcing success or exposing the backend error', async () => {
    const application = makeApplication()
    application.sync.getSyncStatus = jest.fn().mockReturnValue({ error: { message: 'private backend detail' } })
    await render(application)
    const button = Array.from(container.querySelectorAll('button')).find((entry) => entry.textContent === 'Sync now')
    expect(button).toBeDefined()
    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(toastStore.get()).toEqual([
      expect.objectContaining({
        type: ToastType.Error,
        message: 'Sync failed. Check your connection and try again.',
      }),
    ])
    expect(button?.disabled).toBe(false)
  })

  it('announces completion only after the SDK reports no sync error', async () => {
    await render()
    const button = Array.from(container.querySelectorAll('button')).find((entry) => entry.textContent === 'Sync now')
    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    const [success] = toastStore.get()
    expect(success).toMatchObject({ type: ToastType.Success, message: 'Sync complete.' })
    try {
      await act(() => changeLanguage('fr'))
      expect(toastStore.get()).toEqual([
        expect.objectContaining({ id: success.id, message: 'Synchronisation terminée.' }),
      ])
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
  it('(a) shows the overview, selective sync, troubleshooting, and conflicts tabs', async () => {
    await render()
    const titles = tabButtons().map((b) => (b.textContent ?? '').trim())
    expect(titles).toEqual(['Overview', 'Selective sync', 'Troubleshooting', 'Conflicts'])
  })

  it('(b) mounts the default Overview panel with the primary Sync-now action', async () => {
    await render()
    const panel = container.querySelector('[role="tabpanel"]')
    expect(panel).not.toBeNull()
    expect(panel?.textContent).toContain('Sync now')
  })

  it('(c) clicking Conflicts swaps the mounted panel content', async () => {
    await render()
    expect(container.textContent).toContain('Sync now')
    expect(container.textContent).not.toContain('CONFLICTS_PANEL_SENTINEL')

    await clickTab('Conflicts')

    // Only the active subtab's content is mounted, so Overview's action is gone
    // and the Conflicts panel is now present.
    expect(container.textContent).toContain('CONFLICTS_PANEL_SENTINEL')
    expect(container.textContent).not.toContain('Sync now')
  })

  it('opens the conflict tab directly for a conflict review request', async () => {
    const application = Object.assign(makeApplication(), {
      preferencesController: { paneRequest: 1, conflictReview: { request: 1, copyUuid: 'review-copy' } },
    })
    await render(application)
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toContain('CONFLICTS_PANEL_SENTINEL')
  })

  it('opens diagnostics and provides a selectable report without a loaded database', async () => {
    const application = makeApplication()
    application.clientSyncDiagnostics.databaseStalled('getAllMetadata')
    await render(application)
    await clickTab('Troubleshooting')
    const button = Array.from(container.querySelectorAll('button')).find((entry) => entry.textContent === 'View report')
    expect(button).toBeDefined()
    await act(async () => button?.click())
    const value = container.querySelector('textarea')?.value
    expect(value).toBeDefined()
    expect(JSON.parse(value!)).toMatchObject({
      startup: { localDatabaseLoaded: false },
      events: [expect.objectContaining({ event: 'database-stalled', code: 'getAllMetadata' })],
    })
  })

  it('copies fresh troubleshooting information in one click and announces success', async () => {
    const writeText = jest.fn((_text: string) => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const application = makeApplication()
    await render(application)
    await clickTab('Troubleshooting')
    application.clientSyncDiagnostics.record('sync-failed', { status: 409, code: 'SYNC_RECOVERY_REQUIRED' })

    const button = Array.from(container.querySelectorAll('button')).find(
      (entry) => entry.textContent === 'Copy troubleshooting information',
    )
    expect(button).toBeDefined()
    await act(async () => button?.click())

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(JSON.parse(writeText.mock.calls[0][0])).toMatchObject({
      events: [expect.objectContaining({ event: 'sync-failed', httpStatus: 409, code: 'SYNC_RECOVERY_REQUIRED' })],
    })
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Report copied.')
  })

  it('focuses and selects the report when the browser denies clipboard access', async () => {
    const writeText = jest.fn(async () => Promise.reject(new Error('Clipboard permission denied')))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await render()
    await clickTab('Troubleshooting')

    const button = Array.from(container.querySelectorAll('button')).find(
      (entry) => entry.textContent === 'Copy troubleshooting information',
    )
    expect(button).toBeDefined()
    await act(async () => button?.click())

    const report = container.querySelector('textarea')
    expect(report).toBe(document.activeElement)
    expect(report?.selectionStart).toBe(0)
    expect(report?.selectionEnd).toBe(report?.value.length)
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Clipboard unavailable')
  })

  it('shows HTTP status alongside the reason code for failed syncs', async () => {
    const application = makeApplication()
    application.clientSyncDiagnostics.record('sync-failed', { status: 409, code: 'SYNC_RECOVERY_REQUIRED' })
    await render(application)
    await clickTab('Troubleshooting')

    const failure = Array.from(container.querySelectorAll('dt')).find(
      (entry) => entry.textContent === 'Last sync failure',
    )
    expect(failure?.nextElementSibling?.textContent).toContain('HTTP 409')
    expect(failure?.nextElementSibling?.textContent).toContain('SYNC_RECOVERY_REQUIRED')
  })

  it('shows the request that returned 409 and its conflict reason before any sync event', async () => {
    const application = makeApplication()
    application.clientSyncDiagnostics.recordSyncRequest({
      route: '/v1/items',
      method: 'POST',
      carrier: 'http',
      status: 409,
      error: { code: 'collaboration_save_fence_lost' },
      durationMs: 42,
    })
    await render(application)
    await clickTab('Troubleshooting')

    expect(container.textContent).toContain('Most recent HTTP 409')
    expect(container.textContent).toContain('Local edits remain pending')
    expect(container.textContent).toContain('POST /v1/items')
    expect(container.textContent).toContain('collaboration_save_fence_lost')
    expect(container.textContent).toContain('42 ms')
  })

  it('updates the visible sync status and action when the interface language changes', async () => {
    await render()

    try {
      await act(async () => changeLanguage('pt-PT'))
      expect(container.textContent).toContain('Visão geral')
      expect(container.textContent).toContain('Ligado')
      expect(container.textContent).toContain('Sincronizar agora')

      await act(async () => changeLanguage('ko'))
      expect(container.textContent).toContain('연결됨')
      expect(container.textContent).toContain('수동 동기화')
      expect(container.textContent).toContain('‘지금 동기화’를 눌렀을 때만 동기화')
    } finally {
      await act(async () => changeLanguage('en'))
    }
  })
})
