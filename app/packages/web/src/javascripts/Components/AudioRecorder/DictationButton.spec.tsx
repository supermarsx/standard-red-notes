/**
 * @jest-environment jsdom
 *
 * Render contract for the editor toolbar `DictationButton` (task t65): its idle
 * "voice" glyph must be the monochrome microphone SVG (`MicIcon`, `mic`), NOT the
 * `file-music` music-note glyph it used before — that glyph read as an odd,
 * decorative "colored emoji" among the app's line icons.
 *
 * We render the REAL `Icon` (so `mic` genuinely resolves to `MicIcon`) and mock
 * only the dictation settings/recognition modules so the button leaves its
 * self-hiding state and renders in the idle state. This proves the microphone
 * renders at runtime, not merely that the name typechecks (repo memory: web
 * tsc/tests green != it renders).
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import DictationButton from '@/Components/AudioRecorder/DictationButton'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { toastStore } from '@standardrednotes/toast'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// DictationButton returns null unless dictation is opted-in AND the browser
// supports SpeechRecognition. Mock both so it renders in the idle state; keep the
// real Icon so `mic` actually resolves to MicIcon.
let mockReportRecognitionError: (error: string) => void
jest.mock('@/Assistant/dictationSettings', () => ({
  loadDictationSettings: () => ({ dictationEnabled: true, language: '' }),
}))
jest.mock('@/Assistant/transcription', () => ({
  getSpeechRecognitionCtor: () =>
    class {
      onerror?: (event: { error: string }) => void

      start() {
        mockReportRecognitionError = (error) => this.onerror?.({ error })
      }

      stop() {}
    },
}))
jest.mock('@/Assistant/insertEditorText', () => ({
  insertTextIntoActiveEditor: () => true,
}))
jest.mock('@standardrednotes/toast', () => {
  type Toast = { id: string; message: string }
  let toasts: Toast[] = []
  const listeners = new Set<(value: Toast[]) => void>()
  const toastStore = {
    get: () => toasts,
    set: (value: Toast[]) => {
      toasts = value
      listeners.forEach((listen) => listen(value))
    },
    listen: (listener: (value: Toast[]) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    ToastType: { Error: 'error' },
    toastStore,
    addToast: ({ message }: { message: string }) => {
      const id = 'dictation-feedback'
      toastStore.set([{ id, message }])
      return id
    },
    updateToast: (id: string, { message }: { message: string }) => {
      toastStore.set(toastStore.get().map((toast) => (toast.id === id ? { ...toast, message } : toast)))
    },
  }
})

// MicIcon's first (signature) path — MediaIcons.tsx:36. FileMusicIcon (the old
// glyph) has no such path, so its presence proves the microphone rendered.
const MIC_SIGNATURE_PATH = 'M12 14a3 3'

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  // StyledTooltip -> useMediaQuery reads window.matchMedia, absent in jsdom.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  toastStore.set([])
})

const render = () => {
  act(() => {
    root.render(createElement(DictationButton))
  })
}

describe('DictationButton idle voice icon', () => {
  it('updates the accessible name of the existing microphone button on a language change', async () => {
    render()
    const mic = container.querySelector('button[aria-label="Start dictation"]')
    expect(mic).not.toBeNull()
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('button[aria-label="Iniciar ditado"]')).toBe(mic)
  })

  it('updates an active network error toast when the language changes', async () => {
    render()
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Start dictation"]')!.click())
    act(() => mockReportRecognitionError('network'))
    const toast = toastStore.get().at(-1)
    expect(toast?.message).toBe('Dictation lost its connection. Check your network and try again.')

    await act(() => changeLanguage('fr'))
    expect(toastStore.get().at(-1)).toMatchObject({
      id: toast?.id,
      message: 'La dictée a perdu la connexion. Vérifiez votre réseau, puis réessayez.',
    })
  })

  it('renders the mic toggle in the idle state', () => {
    render()
    const button = container.querySelector('button[aria-label="Start dictation"]')
    expect(button).not.toBeNull()
  })

  it('renders the microphone SVG (MicIcon), not the file-music glyph', () => {
    render()
    const micPath = container.querySelector(`svg path[d^="${MIC_SIGNATURE_PATH}"]`)
    expect(micPath).not.toBeNull()
  })

  it('resolves the icon to a real SVG (no emoji/text <label> fallback)', () => {
    render()
    // Icon.tsx renders a <label> holding the raw name only when the name does not
    // resolve to an SVG. `mic` resolves, so there must be no such fallback.
    expect(container.querySelector('label')).toBeNull()
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
