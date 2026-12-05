import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { RuntimeMessage, RuntimeMessageTypes } from '@/Clipper/message'
import { FeatureStatus } from '@standardnotes/snjs'
import ClipperView from './ClipperView'

const mockSend = jest.fn(async (_message: RuntimeMessage) => undefined)
const mockApplication = {
  sessions: {
    getUser: () => ({ email: 'reader@example.test' }),
    refreshSessionIfExpiringSoon: async () => undefined,
  },
  features: { getFeatureStatus: () => FeatureStatus.Entitled },
  addEventObserver: () => () => undefined,
}

jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => undefined }))
jest.mock('@/Clipper/sendMessageToActiveTab', () => ({
  __esModule: true,
  default: (message: RuntimeMessage) => mockSend(message),
}))
jest.mock('webextension-polyfill', () => ({
  windows: { getCurrent: async () => ({ type: 'normal', incognito: false }) },
  storage: { local: { get: async () => ({}) } },
}))
jest.mock('../AccountMenu/MenuPaneSelector', () => ({ __esModule: true, default: () => null }))
jest.mock('./ClippedNoteView', () => ({ __esModule: true, default: () => null }))
jest.mock('./getSuperJSONFromClipHTML', () => ({}))
jest.mock('../ItemSelectionDropdown/ItemSelectionDropdown', () => ({
  __esModule: true,
  default: ({ placeholder }: { placeholder: string }) => <input placeholder={placeholder} />,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retains the active screenshot mode and sends no clip commands when switching languages', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<ClipperView applicationGroup={{} as never} />))
    const screenshot = container.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!
    expect(screenshot.textContent).toContain('Clip as screenshot')
    await act(async () => screenshot.click())
    expect(container.textContent).toContain('Capture visible area')
    expect(mockSend).toHaveBeenLastCalledWith({ type: RuntimeMessageTypes.ToggleScreenshotMode, enabled: true })
    const commandCount = mockSend.mock.calls.length

    await act(async () => changeLanguage('ar'))
    expect(container.querySelector('[role="menuitemcheckbox"]')).toBe(screenshot)
    expect(screenshot.getAttribute('aria-checked')).toBe('true')
    expect(screenshot.textContent).toContain('حفظ كلقطة شاشة')
    expect(container.textContent).toContain('التقاط المنطقة الظاهرة')
    expect(container.querySelector('bdi')?.textContent).toBe('reader@example.test')
    expect(mockSend).toHaveBeenCalledTimes(commandCount)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
