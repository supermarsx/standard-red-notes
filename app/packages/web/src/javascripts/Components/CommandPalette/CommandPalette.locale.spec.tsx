/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TOGGLE_COMMAND_PALETTE } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { CommandService } from './CommandService'
import CommandPalette from './CommandPalette'

jest.mock('../ApplicationProvider', () => ({ useApplication: () => application }))
jest.mock('../KeyboardServiceProvider', () => ({ useKeyboardService: () => keyboardService }))

const keyboardService = {
  addCommandHandler: jest.fn().mockReturnValue(() => undefined),
  enableEventHandling: jest.fn(),
  disableEventHandling: jest.fn(),
  keyboardShortcutForCommand: jest.fn(),
}
const application = {
  keyboardService,
  commands: new CommandService(keyboardService as never, {} as never),
  items: { getInteractableItems: () => [] },
  hasPasscode: () => false,
  openPreferences: jest.fn(),
  recents: { commandUuids: [], itemUuids: [], add: jest.fn() },
}

it('matches a translated command and highlights the original text after switching languages', async () => {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previous = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    initializeI18n()
    await changeLanguage('en-US')
    await act(async () => root.render(<CommandPalette />))
    const binding = keyboardService.addCommandHandler.mock.calls.find(
      ([entry]) => entry.command === TOGGLE_COMMAND_PALETTE,
    )?.[0]
    expect(binding).toBeDefined()
    await act(async () => binding.onKeyDown(new KeyboardEvent('keydown')))
    expect(document.getElementById('global-open-preferences')?.textContent).toContain('Open Preferences')

    await act(() => changeLanguage('tr'))
    const input = document.querySelector<HTMLInputElement>('[role="combobox"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'AYARLARI')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const result = document.getElementById('global-open-preferences')!
    expect(result.textContent).toContain('Ayarları aç')
    expect(Array.from(result.querySelectorAll('span'), (element) => element.textContent)).toContain('Ayarları')
    await act(async () => result.click())
    expect(application.openPreferences).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    environment.IS_REACT_ACT_ENVIRONMENT = previous
    await changeLanguage('en-US')
  }
})
