/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import AutoVaultRuleControl from './AutoVaultRuleControl'
import type { SNTag } from '@standardrednotes/snjs'
import { useApplication } from '../ApplicationProvider'
jest.mock('../ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

it('requires a deliberate save and explains shared-vault access and blocked conflicts', async () => {
  const setRule = jest.fn().mockResolvedValue(undefined)
  const application = {
    autoVaultRulesService: { rules: [], previewRule: () => ({ notes: 3, conflicts: 1 }), setRule },
    vaults: { getVaults: () => [{ uuid: 'shared', name: 'Team vault', isSharedVaultListing: () => true }] },
    openPreferences: jest.fn(),
  }
  jest.mocked(useApplication).mockReturnValue(application as never)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(createElement(AutoVaultRuleControl, { source: { uuid: 'topic' } as SNTag, kind: 'tag' })),
    )
    await act(async () => {
      const select = container.querySelector('select')!
      select.value = 'shared'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(setRule).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Members of this shared vault will be able to access assigned notes')
    expect(container.textContent).toContain('3 existing notes')
    expect(container.textContent).toContain('1 note matches conflicting')
    await act(async () =>
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Save and apply rule')!
        .click(),
    )
    expect(setRule).toHaveBeenCalledWith('tag', 'topic', 'shared')
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

it('preserves the selected destination through language changes while its save is pending', async () => {
  let reject!: (error: Error) => void
  const pending = new Promise<void>((_, fail) => {
    reject = fail
  })
  const setRule = jest.fn().mockReturnValueOnce(pending)
  jest.mocked(useApplication).mockReturnValue({
    autoVaultRulesService: { rules: [], previewRule: () => ({ notes: 3, conflicts: 1 }), setRule },
    vaults: { getVaults: () => [{ uuid: 'shared', name: 'Team vault', isSharedVaultListing: () => true }] },
    openPreferences: jest.fn(),
  } as never)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(createElement(AutoVaultRuleControl, { source: { uuid: 'topic' } as SNTag, kind: 'tag' })),
    )
    const select = container.querySelector('select')!
    await act(async () => {
      select.value = 'shared'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    select.focus()
    await act(() => changeLanguage('pt-BR'))
    expect(container.querySelector('[aria-label="Cofre automático das notas"]')).toBe(select)
    expect(select.value).toBe('shared')
    expect(document.activeElement).toBe(select)
    expect(select.selectedOptions[0].textContent).toBe('Team vault (compartilhado)')
    expect(container.textContent).toContain('3 notas existentes')
    expect(setRule).not.toHaveBeenCalled()
    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Salvar e aplicar a regra',
    )!
    await act(async () => save.click())
    await act(() => changeLanguage('pt-PT'))
    expect(save.textContent).toBe('A guardar a regra…')
    expect(save.disabled).toBe(true)
    expect(select.value).toBe('shared')
    expect(setRule).toHaveBeenCalledTimes(1)
    expect(setRule).toHaveBeenCalledWith('tag', 'topic', 'shared')

    await act(async () => reject(new Error('raw backend detail')))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Não foi possível guardar a regra do cofre. Tente novamente.',
    )
    expect(select.value).toBe('shared')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
