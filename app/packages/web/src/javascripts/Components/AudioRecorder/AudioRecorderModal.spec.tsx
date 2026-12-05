/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AudioRecorderModal from './AudioRecorderModal'

const mockInitialize = jest.fn()
const mockStart = jest.fn()

jest.mock('@/Controllers/Moments/AudioRecorder', () => ({
  AudioRecorder: class {
    static isSupported() {
      return true
    }

    initialize = mockInitialize
    start = mockStart
    elapsedMs = () => 0
    cancel() {}
  },
}))
jest.mock('@/Assistant/transcription', () => ({
  getSttAvailability: () => ({}),
  decideSttBackend: () => ({ backend: 'model' }),
  resolveTranscriptionModel: () => 'stt-model-test',
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}))
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels an active recording and keeps the selected transcription model intact', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockInitialize.mockResolvedValue(undefined)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(
        <AudioRecorderModal
          application={{} as never}
          filesController={{} as never}
          note={{} as never}
          isOpen
          close={jest.fn()}
        />,
      )
    })
    expect(container.querySelector('h1')?.textContent).toBe('Record audio')
    expect(container.querySelector('code')?.textContent).toBe('stt-model-test')
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'Record')!
        .click()
    })
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('Recording…')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('h1')?.textContent).toBe('Gravar áudio')
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('A gravar…')
    expect(container.querySelector('code')?.textContent).toBe('stt-model-test')
    expect(mockInitialize).toHaveBeenCalledTimes(1)
    expect(mockStart).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
