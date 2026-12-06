/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import AutoVaultRulesPanel from './AutoVaultRulesPanel'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

afterEach(() => changeLanguage('en-US'))

it('shows an actionable conflict and removes only its configured rule without moving notes out of the vault', async () => {
  const setRule = jest.fn().mockResolvedValue(undefined)
  const application = {
    autoVaultRulesService: {
      rules: [{ kind: 'folder', sourceUuid: 'folder', vaultUuid: 'vault' }],
      problems: [{ noteUuid: 'hidden-note-id', reason: 'conflict' }],
      setRule,
      applyRules: jest.fn(),
    },
    items: { findItem: () => ({ title: 'Work' }) },
    vaults: { getVaults: () => [{ uuid: 'vault', name: 'Personal', isSharedVaultListing: () => false }] },
    openPreferences: jest.fn(),
  }
  jest.mocked(useApplication).mockReturnValue(application as never)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(createElement(AutoVaultRulesPanel)))
    expect(container.textContent).toContain('Work → Personal')
    expect(container.textContent).toContain('Remove or align the conflicting rules')
    expect(container.textContent).not.toContain('hidden-note-id')
    await act(async () =>
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Review sync')!
        .click(),
    )
    expect(application.openPreferences).toHaveBeenCalledWith('sync')
    await act(async () =>
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Remove rule')!
        .click(),
    )
    expect(setRule).toHaveBeenCalledWith('folder', 'folder')
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

it('keeps an in-flight retry and focus while translating its pending state, problems, and failure', async () => {
  let reject!: (error: Error) => void
  const pending = new Promise<void>((_, fail) => {
    reject = fail
  })
  const rule = { kind: 'tag', sourceUuid: 'topic', vaultUuid: 'shared' }
  const service = {
    rules: [rule],
    problems: [{ noteUuid: 'hidden-note-id', reason: 'locked' }],
    setRule: jest.fn(),
    applyRules: jest.fn().mockReturnValueOnce(pending).mockResolvedValue(undefined),
  }
  const application = {
    autoVaultRulesService: service,
    items: { findItem: () => ({ title: 'Source name' }) },
    vaults: { getVaults: () => [{ uuid: 'shared', name: 'Team vault', isSharedVaultListing: () => true }] },
    openPreferences: jest.fn(),
  }
  jest.mocked(useApplication).mockReturnValue(application as never)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const button = (text: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === text)!
  try {
    await act(async () => root.render(createElement(AutoVaultRulesPanel)))
    const retry = button('Retry assignments')
    const review = button('Review sync')
    review.focus()
    await act(async () => retry.click())
    expect(retry.getAttribute('aria-busy')).toBe('true')

    await act(() => changeLanguage('pt-PT'))
    expect(button('A repetir atribuições…')).toBe(retry)
    expect(retry.disabled).toBe(true)
    expect(button('Rever sincronização')).toBe(review)
    expect(document.activeElement).toBe(review)
    expect(container.textContent).toContain('Source name → Team vault (partilhado)')
    expect(container.textContent).toContain('Desbloqueie os cofres de origem e destino')
    expect(container.textContent).not.toContain('hidden-note-id')
    expect(service.rules[0]).toBe(rule)
    expect(service.applyRules).toHaveBeenCalledTimes(1)
    expect(service.setRule).not.toHaveBeenCalled()

    await act(async () => reject(new Error('raw backend detail')))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Não foi possível aplicar as regras. Tente novamente.',
    )
    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Could not apply rules. Try again.')
    await act(async () => button('Retry assignments').click())
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(service.applyRules).toHaveBeenCalledTimes(2)
    expect(service.rules[0]).toBe(rule)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
