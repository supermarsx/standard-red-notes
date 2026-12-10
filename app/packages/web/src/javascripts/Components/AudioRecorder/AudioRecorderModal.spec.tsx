/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { TranscriptionRequestError } from '@/Assistant/transcription'
import AudioRecorderModal from './AudioRecorderModal'

const mockInitialize = jest.fn()
const mockStart = jest.fn()
const mockTranscribe = jest.fn()

jest.mock('@/Controllers/Moments/AudioRecorder', () => ({
  AudioRecorder: class {
    static isSupported() {
      return true
    }

    initialize = mockInitialize
    start = mockStart
    stop = async () => new Blob(['recording'], { type: 'audio/webm' })
    elapsedMs = () => 0
    cancel() {}
  },
}))
jest.mock('@/Assistant/transcription', () => ({
  ...jest.requireActual('@/Assistant/transcription'),
  getSttAvailability: () => ({}),
  decideSttBackend: () => ({ backend: 'model' }),
  resolveTranscriptionModel: () => 'stt-model-test',
  transcribeWithModel: (...args: unknown[]) => mockTranscribe(...args),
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
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const clickButton = (container: HTMLElement, label: string) => {
  Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent?.trim() === label)!
    .click()
}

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
      clickButton(container, 'Record')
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

it('relabels microphone and endpoint failures while keeping the recording available', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockInitialize
    .mockResolvedValue(undefined)
    .mockRejectedValueOnce(new DOMException('Raw browser detail', 'NotFoundError'))
  mockTranscribe.mockRejectedValueOnce(new TranscriptionRequestError({ kind: 'http', status: 429 }))
  const { createObjectURL, revokeObjectURL } = URL
  const uploadAndInsertFileToCurrentNote = jest.fn()
  URL.createObjectURL = jest.fn(() => 'blob:recording')
  URL.revokeObjectURL = jest.fn()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(
        <AudioRecorderModal
          application={{} as never}
          filesController={{ uploadAndInsertFileToCurrentNote } as never}
          note={{ noteType: 'super' } as never}
          isOpen
          close={jest.fn()}
        />,
      )
    })
    await act(async () => clickButton(container, 'Record'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe('No microphone was found.')
    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe('Aucun microphone n’a été détecté.')

    await act(() => changeLanguage('en-US'))
    await act(async () => clickButton(container, 'Record'))
    await act(async () => clickButton(container, 'Stop'))
    await act(async () => clickButton(container, 'Transcribe'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe('The transcription endpoint returned HTTP 429.')
    const playback = container.querySelector('audio')
    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe(
      'Le service de transcription a renvoyé le code HTTP 429.',
    )
    expect(playback).not.toBeNull()
    expect(container.querySelector('audio')).toBe(playback)
    expect(mockTranscribe).toHaveBeenCalledTimes(1)

    jest.useFakeTimers({ now: new Date(2026, 0, 2, 15, 4) })
    await act(async () => clickButton(container, 'Enregistrer dans la note'))
    const savedFile = uploadAndInsertFileToCurrentNote.mock.calls[0][0] as File
    expect(savedFile.name).toMatch(/^vendredi.*15:04\.webm$/)
    expect(savedFile.type).toBe('audio/webm')
  } finally {
    jest.useRealTimers()
    await act(async () => root.unmount())
    container.remove()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    await changeLanguage('en-US')
  }
})
