/**
 * @jest-environment jsdom
 *
 * Standard Red Notes: RENDER + wiring guard for the "Reload app and clear
 * cached files" control (t97).
 *
 * This repo has twice shipped preferences UI that typechecked, unit-tested
 * clean, and never actually appeared. So this spec does not stop at the leaf
 * component: it also mounts the REAL <General> pane and proves the control is
 * reachable in its default subtab, which is the thing a user has to be able to
 * find. It further pins that the confirmation copy tells the truth about the
 * safety boundary (notes/account unaffected) and that the offline consequence
 * is surfaced.
 *
 * The repo has no @testing-library, so we drive React directly with
 * react-dom/client's createRoot + act (mirroring Sync.render.spec).
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

const checkForUpdates = jest.fn()
const application = {
  updateCheckService: { check: checkForUpdates },
  getPreference: (_: unknown, fallback: unknown) => fallback,
  addEventObserver: () => () => undefined,
  version: '3.201.28',
} as unknown as import('@/Application/WebApplication').WebApplication

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => application,
}))

const clearCalls: unknown[] = []
const mockReload = jest.fn()
jest.mock('@/Utils/AppCacheReset', () => ({
  SHELL_CACHE_PREFIX: 'srn-shell-',
  reloadApplicationClearingCaches: (...args: unknown[]) => {
    clearCalls.push(args)
    return mockReload()
  },
}))

// The other children of the General subtab pull in unrelated service surface.
// Stub them with sentinels; the pane's own composition is what is under test.
jest.mock('./Language', () => ({ __esModule: true, default: () => createElement('div', null, 'LANGUAGE') }))
jest.mock('./Persistence', () => ({ __esModule: true, default: () => createElement('div', null, 'PERSISTENCE') }))
jest.mock('./TimezonePreference', () => ({ __esModule: true, default: () => createElement('div', null, 'TIMEZONE') }))

import ReloadApp from './ReloadApp'
import General from './General'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const BUTTON_LABEL = 'Reload app and clear cached files'

let container: HTMLElement
let root: Root

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online })
}

beforeEach(() => {
  clearCalls.length = 0
  mockReload.mockReset().mockResolvedValue({ deletedCaches: [], preservedCaches: [], unregisteredWorkers: 0 })
  setOnline(true)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    currentDialog()?.querySelector<HTMLButtonElement>('#button-0')?.click()
    root.unmount()
  })
  container.remove()
})

const render = async (element: Parameters<typeof createElement>[0]) => {
  await act(async () => {
    root.render(createElement(element))
  })
  await act(async () => {})
}

const currentDialog = () => document.querySelector<HTMLElement>('.sk-modal')

const chooseDialogAction = async (id: 'button-0' | 'button-1') => {
  const button = currentDialog()?.querySelector<HTMLButtonElement>(`#${id}`)
  expect(button).toBeDefined()
  await act(async () => button!.click())
}

const findButton = (text: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(text))

const clickButton = async (text: string) => {
  const button = findButton(text)
  expect(button).toBeDefined()
  await act(async () => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await act(async () => {})
}

describe('ReloadApp control renders and is reachable', () => {
  it('mounts with an actionable button and honest copy about what is NOT cleared', async () => {
    await render(ReloadApp)

    expect(findButton(BUTTON_LABEL)).toBeDefined()
    expect(findButton(BUTTON_LABEL)?.hasAttribute('disabled')).toBe(false)

    const text = container.textContent ?? ''
    expect(text).toContain('Your notes and account are not affected.')
    expect(text).toContain('haven')
    expect(text).toContain('You will not be signed out.')
  })

  it('is reachable in the REAL General pane default subtab, not just standalone', async () => {
    await render(General)

    const panel = container.querySelector('[role="tabpanel"]')
    expect(panel).not.toBeNull()
    // The sibling sentinels prove we are looking at the General subtab.
    expect(findButton('Check for updates')).toBeUndefined()
    expect(panel?.textContent).toContain(BUTTON_LABEL)
    expect(findButton(BUTTON_LABEL)).toBeDefined()
  })

  it('opens the update checks on their dedicated Updates tab', async () => {
    checkForUpdates.mockResolvedValueOnce({
      ok: true,
      snapshot: {
        checkedAt: Date.now(),
        status: { configured: true, updateAvailable: false, currentVersion: '1.2.3' },
      },
    })
    await render(General)
    const tab = Array.from(container.querySelectorAll<HTMLElement>('[role="tab"]')).find(
      (item) => item.textContent === 'Updates',
    )
    expect(tab).toBeDefined()
    await act(async () => {
      tab!.click()
    })
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toContain('offers to refresh')
    await clickButton('Check for updates')
    expect(checkForUpdates).toHaveBeenCalledWith({ force: true })
    expect(container.textContent).toContain('Up to date.')
    expect(container.textContent).toContain('1.2.3')
    expect(container.textContent).toContain('Schedule')
    expect(findButton(BUTTON_LABEL)).toBeUndefined()
  })

  it('confirms before clearing, and the confirmation states the safety boundary', async () => {
    await render(ReloadApp)
    await clickButton(BUTTON_LABEL)

    const dialog = currentDialog()
    const body = dialog?.querySelector('[data-alert-message]')?.textContent
    const title = dialog?.querySelector('[data-alert-title]')?.textContent
    const confirmLabel = dialog?.querySelector('#button-1')?.textContent?.trim()
    expect(title).toBe('Reload app and clear cached files?')
    expect(confirmLabel).toBe('Reload app')
    expect(body).toContain('cached program files')
    expect(body).toContain('are NOT affected')
    expect(body).not.toContain('offline')
    expect(clearCalls).toHaveLength(0)

    await chooseDialogAction('button-1')
    expect(clearCalls).toHaveLength(1)
  })

  it('does nothing at all when the confirmation is declined', async () => {
    await render(ReloadApp)
    await clickButton(BUTTON_LABEL)
    await chooseDialogAction('button-0')

    expect(clearCalls).toHaveLength(0)
  })

  it('uses the language selected while cache clearing is pending when showing its failure', async () => {
    let reject!: (error: Error) => void
    mockReload.mockReturnValueOnce(new Promise((_, onError) => (reject = onError)))
    await render(ReloadApp)
    try {
      await clickButton(BUTTON_LABEL)
      await chooseDialogAction('button-1')
      await act(() => changeLanguage('pt-PT'))
      await act(async () => reject(new DOMException('Raw cache error', 'SecurityError')))
      const dialog = currentDialog()
      expect(dialog?.textContent).toContain(
        'Não foi possível limpar a cache de ficheiros da aplicação. Tente novamente.',
      )
      expect(dialog?.textContent).toContain('Falha ao recarregar a aplicação')
      expect(findButton('Limpar a cache de ficheiros e recarregar a aplicação')?.disabled).toBe(false)
      await act(() => changeLanguage('en-US'))
      expect(currentDialog()).toBe(dialog)
      expect(dialog?.textContent).toContain('Reload failed')
      expect(mockReload).toHaveBeenCalledTimes(1)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('describes the scope of cache clearing and the offline consequence in Simplified Chinese', async () => {
    setOnline(false)
    try {
      await render(ReloadApp)
      await clickButton(BUTTON_LABEL)
      const dialog = currentDialog()
      await act(() => changeLanguage('zh-CN'))
      expect(currentDialog()).toBe(dialog)
      expect(container.querySelector('strong')?.textContent).toBe('您的笔记和账户会保留。')
      const body = dialog?.querySelector('[data-alert-message]')?.textContent
      const title = dialog?.querySelector('[data-alert-title]')?.textContent
      expect(title).toBe('重新加载应用并清除缓存？')
      expect(body).toContain('清除缓存中的程序文件（脚本、样式和字体）')
      expect(body).toContain('应用可能要等到重新联网后才能加载')
      expect(mockReload).not.toHaveBeenCalled()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('warns inline and in the confirmation when offline', async () => {
    setOnline(false)
    await render(ReloadApp)

    const warning = container.querySelector('[data-test="reload-app-offline-warning"]')
    expect(warning).not.toBeNull()
    expect(warning?.textContent).toContain('may not load again until you reconnect')

    await clickButton(BUTTON_LABEL)

    expect(currentDialog()?.textContent).toContain('You appear to be offline.')
    await chooseDialogAction('button-1')
    // Still offered — a user whose app is broken by a bad cache must not be
    // locked out of the only fix.
    expect(clearCalls).toHaveLength(1)
  })

  it('reacts to going offline while the pane is open', async () => {
    await render(ReloadApp)
    expect(container.querySelector('[data-test="reload-app-offline-warning"]')).toBeNull()

    setOnline(false)
    await act(async () => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(container.querySelector('[data-test="reload-app-offline-warning"]')).not.toBeNull()
  })
})
