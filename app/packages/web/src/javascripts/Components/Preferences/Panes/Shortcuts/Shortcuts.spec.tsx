/** @jest-environment jsdom */
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { KeyboardService, FORMATTING_COMMANDS } from '@standardrednotes/ui-services'
import { Environment, Platform } from '@standardrednotes/snjs'
import Shortcuts from './Shortcuts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

it('filters actions, captures and disables bindings, then exports and imports changes', async () => {
  localStorage.clear()
  const service = new KeyboardService(Platform.LinuxWeb, Environment.Web)
  service.setShortcutProfile('test-account')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const field = (label: string) => container.querySelector(`[aria-label="${label}"]`) as HTMLInputElement
  const click = (label: string) => act(() => field(label).click())
  const change = (label: string, value: string) =>
    act(() => {
      const input = field(label)
      Object.getOwnPropertyDescriptor(
        input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
        'value',
      )!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  try {
    await act(async () =>
      root.render(
        createElement(Shortcuts, { application: { platform: Platform.LinuxWeb, keyboardService: service } as never }),
      ),
    )
    expect(container.querySelectorAll('[aria-label^="Change shortcut for"]')).toHaveLength(51)
    change('Search keyboard shortcuts', 'Bold')
    expect(container.querySelectorAll('[aria-label^="Change shortcut for"]')).toHaveLength(1)
    click('Change shortcut for Bold')
    act(() =>
      field('Press the desired key combination').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    )
    expect(service.keyboardShortcutForCommand(FORMATTING_COMMANDS[0].command)?.code).toBe('KeyQ')
    click('Disable shortcut for Bold')
    expect(container.textContent).toContain('Disabled')
    act(() =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Export current shortcuts')!
        .click(),
    )
    const exported = field('Keyboard shortcuts JSON').value
    expect(exported).toContain('disabled')
    click('Reset Bold shortcut to default')
    expect(container.textContent).not.toContain('Disabled')
    change('Keyboard shortcuts JSON', exported)
    act(() =>
      [...container.querySelectorAll('button')].find((button) => button.textContent === 'Import shortcuts')!.click(),
    )
    expect(container.textContent).toContain('Shortcuts imported.')
    expect(container.textContent).toContain('Disabled')
  } finally {
    act(() => root.unmount())
    container.remove()
    service.deinit()
  }
})
