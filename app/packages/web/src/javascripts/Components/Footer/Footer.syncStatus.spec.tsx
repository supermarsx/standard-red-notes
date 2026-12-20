/** @jest-environment jsdom */
// @ts-expect-error CSS is not provided by jsdom; imported editor modules inspect it.
global.CSS = {}

jest.mock('@/Achievements', () => ({ achievements: { increment: jest.fn() }, METRICS: { manualSyncTotal: 'manual' } }))
jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ToastType: { Success: 'success', Error: 'error', Progress: 'progress' },
  addToast: jest.fn(),
  updateToast: jest.fn(),
  dismissToast: jest.fn(),
  toastStore: { listen: () => () => undefined },
}))

jest.mock('./AccountMenuButton', () => () => null)
jest.mock('./PreferencesButton', () => () => null)
jest.mock('./QuickSettingsButton', () => () => null)
jest.mock('./AssistantButton', () => () => null)
jest.mock('./ConstellationButton', () => () => null)
jest.mock('./VaultSelectionButton', () => () => null)
jest.mock('./PanelToggleButtons', () => () => null)
jest.mock('./NotesFolderCounter', () => () => null)
jest.mock('./NoteStats', () => () => null)
jest.mock('./AssistantUsage', () => () => null)
jest.mock('./ConnectionStatus', () => () => null)

import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ApplicationEvent, StatusService, WebAppEvent } from '@standardrednotes/snjs'
import { addToast, dismissToast, updateToast } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import Footer from './Footer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const buildApplication = () => {
  const stats = {
    downloadCount: 0,
    uploadTotalCount: 1,
    uploadCompletionCount: 0,
    localDataCurrent: 400,
    localDataTotal: 1_000,
    localDataDone: false,
  }
  const syncStatus = {
    getStats: () => stats,
    hasError: () => false,
    syncInProgress: true,
    secondsSinceSyncStart: 0,
  }
  const status = new StatusService(undefined as never)
  const setMessage = jest.spyOn(status, 'setMessage')
  let webObserver: ((event: WebAppEvent, data?: unknown) => void) | undefined
  const application = {
    status,
    sync: { getSyncStatus: () => syncStatus, sync: jest.fn(async (): Promise<void> => undefined) },
    isEncryptionAvailable: () => true,
    upgradeProtocolVersion: jest.fn(async () => undefined),
    addWebEventObserver: (observer: typeof webObserver) => {
      webObserver = observer
      return () => {
        webObserver = undefined
      }
    },
    addEventObserver: () => () => undefined,
    isStarted: () => false,
    isLaunched: () => false,
    sessions: { isSignedOut: () => false },
    items: { getNoteCount: () => 1 },
  }
  return {
    application,
    status,
    setMessage,
    syncStatus,
    stats,
    emitWeb: (event: WebAppEvent, data?: unknown) => webObserver?.(event, data),
  }
}

const applicationGroup = { getDescriptors: () => [] } as never

const buildFooter = () => {
  const fixture = buildApplication()
  const footer = new Footer({
    application: fixture.application as never,
    applicationGroup,
  })
  footer.setState = jest.fn((update) => {
    Object.assign(footer.state, update)
  }) as typeof footer.setState
  footer.componentDidMount()
  return { footer, ...fixture }
}

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  jest.useFakeTimers()
  jest.clearAllMocks()
  jest.mocked(addToast).mockImplementation((options) => options.id ?? 'toast-id')
})

afterEach(() => jest.useRealTimers())

it('keeps routine small saves quiet without repeated status writes or erasing other feedback', () => {
  const { footer, status, setMessage } = buildFooter()
  try {
    footer.onAppEvent(ApplicationEvent.CompletedFullSync)
    setMessage.mockClear()
    for (let index = 0; index < 10; index++) {
      footer.onAppEvent(ApplicationEvent.WillSync)
      footer.onAppEvent(ApplicationEvent.SyncStatusChanged)
    }
    expect(setMessage).not.toHaveBeenCalled()
    status.setMessage('Saving local backup…')
    setMessage.mockClear()
    footer.updateSyncStatus()
    expect(status.message).toBe('Saving local backup…')
    expect(setMessage).not.toHaveBeenCalled()
  } finally {
    footer.deinit()
  }
})

it('keeps initial sync and bulk progress visible while coalescing unchanged messages', () => {
  const { footer, status, stats, setMessage } = buildFooter()
  try {
    footer.onAppEvent(ApplicationEvent.WillSync)
    footer.onAppEvent(ApplicationEvent.WillSync)
    expect(setMessage.mock.calls).toEqual([['Syncing…']])
    stats.downloadCount = 30
    footer.updateSyncStatus()
    expect(status.message).toBe('Downloading 30 items. Keep app open.')
    stats.downloadCount = 0
    footer.updateSyncStatus()
    expect(status.message).toBe('Download Complete.')
    stats.uploadTotalCount = 40
    stats.uploadCompletionCount = 20
    footer.updateSyncStatus()
    const uploadMessage = status.message
    expect(uploadMessage).toContain('Syncing 40 items')
    jest.advanceTimersByTime(2000)
    expect(status.message).toBe(uploadMessage)
    const writes = setMessage.mock.calls.length
    footer.updateSyncStatus()
    expect(setMessage).toHaveBeenCalledTimes(writes)
  } finally {
    footer.deinit()
  }
})

it('surfaces a stalled small save and errors immediately, then clears its own completed message', () => {
  const { footer, status, syncStatus } = buildFooter()
  try {
    syncStatus.secondsSinceSyncStart = 6
    footer.onAppEvent(ApplicationEvent.HighLatencySync)
    expect(status.message).toBe('Syncing… Taking longer than usual.')
    syncStatus.hasError = () => true
    footer.updateSyncStatus()
    expect(status.message).toBe('Unable to Sync')
    syncStatus.hasError = () => false
    syncStatus.syncInProgress = false
    footer.updateSyncStatus()
    expect(status.message).toBe('')
  } finally {
    footer.deinit()
  }
})

it('keeps explicit manual sync feedback and actually awaits persistence', async () => {
  const { footer, application } = buildFooter()
  try {
    let complete: (() => void) | undefined
    application.sync.sync.mockImplementationOnce(() => new Promise<void>((resolve) => (complete = resolve)))
    const pending = footer.syncNowClickHandler()
    expect(footer.state.syncingNow).toBe(true)
    expect(application.sync.sync).toHaveBeenCalledWith({ isUserInitiated: true })
    complete?.()
    await pending
    expect(footer.state.syncingNow).toBe(false)
    expect(addToast).toHaveBeenCalledWith({ type: 'success', message: 'Sync complete.' })
  } finally {
    footer.deinit()
  }
})

it('relabels a completed download, preserving independent status text and its original expiry', async () => {
  const { footer, stats, status, application } = buildFooter()
  try {
    stats.downloadCount = 50
    footer.updateSyncStatus()
    stats.downloadCount = 0
    footer.updateSyncStatus()
    status.addMessage('Other backup activity')
    jest.advanceTimersByTime(1000)

    await changeLanguage('pt-PT')
    expect(status.message).toBe('Transferência concluída., Other backup activity')
    expect(application.sync.sync).not.toHaveBeenCalled()
    jest.advanceTimersByTime(999)
    expect(status.directMessage).toBe('Transferência concluída.')
    jest.advanceTimersByTime(1)
    expect(status.message).toBe('Other backup activity')
  } finally {
    footer.deinit()
  }
})

it('relabels the existing loading toast without altering progress or clearing a newer backup message', async () => {
  const { footer, status, stats, emitWeb } = buildFooter()
  try {
    footer.updateLocalDataStatus()
    jest.advanceTimersByTime(450)
    footer.updateLocalDataStatus()
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'database-load-progress',
        message: 'Decrypting notes… (400 / 1,000)',
        progress: 40,
      }),
    )

    await changeLanguage('pt-PT')
    expect(status.directMessage).toMatch(/^A decifrar 400\//)
    const total = new Intl.NumberFormat('pt-PT').format(1000)
    expect(updateToast).toHaveBeenCalledWith('database-load-progress', {
      message: `A decifrar notas… (400 / ${total})`,
    })

    emitWeb(WebAppEvent.BeganBackupDownload)
    stats.localDataDone = true
    footer.updateLocalDataStatus()
    expect(status.directMessage).toBe('A guardar a cópia de segurança local…')
    expect(dismissToast).toHaveBeenCalledWith('database-load-progress')
  } finally {
    footer.deinit()
  }
})

it('leaves externally replaced status alone when localizing and clearing a backup completion', async () => {
  const { footer, status, emitWeb } = buildFooter()
  try {
    emitWeb(WebAppEvent.EndedBackupDownload, { success: true })
    expect(status.directMessage).toBe('Successfully saved backup.')
    status.setMessage('An independent operation')
    await changeLanguage('ar')
    expect(status.directMessage).toBe('An independent operation')
    jest.advanceTimersByTime(2000)
    expect(status.directMessage).toBe('An independent operation')
  } finally {
    footer.deinit()
  }
})

it('relabels the rendered footer and Arabic upload percentage without restarting sync', async () => {
  const { application, stats, emitWeb } = buildApplication()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const ref = createRef<Footer>()
  try {
    await act(async () =>
      root.render(<Footer ref={ref} application={application as never} applicationGroup={applicationGroup} />),
    )
    await act(async () => ref.current?.setState({ manualSyncMode: true, hasPasscode: true }))
    await act(async () => emitWeb(WebAppEvent.NewUpdateAvailable))
    stats.uploadTotalCount = 40
    stats.uploadCompletionCount = 20
    await act(async () => ref.current?.updateSyncStatus())
    const manualButton = container.querySelector('button[aria-label="Sync now (manual sync is on)"]')
    const lockButton = container.querySelector<HTMLButtonElement>('#lock-item')
    expect(container.textContent).toContain('Syncing 40 items (50% complete)')
    expect(container.textContent).toContain('New update available')
    expect(manualButton?.textContent).toBe('Sync now')
    await act(async () => {
      lockButton?.focus()
      await jest.advanceTimersByTimeAsync(550)
    })
    const lockTooltip = [...document.querySelectorAll('[role="tooltip"]')].find((tooltip) =>
      tooltip.textContent?.startsWith('Lock the application'),
    )
    expect(lockTooltip?.classList.contains('srn-tooltip-surface')).toBe(true)
    expect(lockTooltip?.textContent).toBe('Lock the application and clear unencrypted data from memory.')

    await act(() => changeLanguage('ar'))
    const percentage = new Intl.NumberFormat('ar', { style: 'percent' }).format(0.5)
    expect(document.documentElement.dir).toBe('rtl')
    expect(container.textContent).toContain(percentage)
    expect(container.textContent).toContain('يتوفر تحديث جديد')
    expect(manualButton?.getAttribute('aria-label')).toBe('المزامنة الآن (المزامنة اليدوية مفعّلة)')
    expect(lockTooltip?.textContent).toBe('يقفل التطبيق ويمحو البيانات غير المشفّرة من الذاكرة.')
    expect(application.sync.sync).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('updates the footer’s open encryption-upgrade confirmation before starting the upgrade', async () => {
  const { application } = buildApplication()
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const ref = createRef<Footer>()
  const beforeUnload = window.onbeforeunload
  try {
    await act(() =>
      root.render(<Footer ref={ref} application={application as never} applicationGroup={applicationGroup} />),
    )
    await act(() => ref.current?.setState({ dataUpgradeAvailable: true }))
    const upgrade = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Encryption upgrade available',
    )!
    await act(() => upgrade.click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const approve = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(approve.textContent?.trim()).toBe('Upgrade')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Atualização de cifragem disponível')
    expect(dialog.textContent).toContain('A versão 004 de cifragem está disponível.')
    expect(approve.textContent?.trim()).toBe('Atualizar')
    expect(document.activeElement).toBe(cancel)
    expect(application.upgradeProtocolVersion).not.toHaveBeenCalled()
    await act(async () => approve.click())
    expect(application.upgradeProtocolVersion).toHaveBeenCalledTimes(1)
    expect(window.onbeforeunload).toBe(beforeUnload)
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(() => root.unmount())
    host.remove()
  }
})

it('keeps the footer sync warning localized and exposes the diagnostic on keyboard focus', async () => {
  const { application } = buildApplication()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const ref = createRef<Footer>()
  const diagnostic = 'Transport error $&'
  try {
    await act(() =>
      root.render(<Footer ref={ref} application={application as never} applicationGroup={applicationGroup} />),
    )
    await act(() => ref.current?.onAppEvent(ApplicationEvent.FailedSync, { error: { message: diagnostic } }))
    const warning = Array.from(container.querySelectorAll<HTMLElement>('[data-styled-tooltip-anchor]')).find(
      (element) => element.textContent === 'Sync error. Please try again later.',
    )!
    expect(container.textContent).not.toContain(diagnostic)

    await act(async () => {
      warning.focus()
      await jest.advanceTimersByTimeAsync(550)
    })
    const tooltip = Array.from(document.querySelectorAll('[role="tooltip"]')).find((element) =>
      element.textContent?.includes(diagnostic),
    )!
    expect(tooltip.textContent).toBe(`Sync error: \u2068${diagnostic}\u2069`)

    await act(() => changeLanguage('ja'))
    expect(warning.textContent).toBe('同期エラーが発生しました。後でもう一度お試しください。')
    expect(tooltip.textContent).toBe(`同期エラー：\u2068${diagnostic}\u2069`)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
