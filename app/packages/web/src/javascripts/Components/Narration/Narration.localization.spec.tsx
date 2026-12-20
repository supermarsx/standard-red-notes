import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import type { FilesController } from '@/Controllers/FilesController'
import { generateNarration } from '@/Assistant/narration'
import { AssistantCompletionError, assistantProviderFailure } from '@/Assistant/AssistantCompletionError'
import { assistantHttpErrorDescription } from '@/Assistant/AssistantHttpError'
import { playNarration, type TtsHandle } from '@/Assistant/tts'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import NarrationModal from '../NotesOptions/NarrationModal'
import FloatingNarrationPlayer from './FloatingNarrationPlayer'
import { narrationPlayerStore } from './NarrationPlayerStore'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Keep the narration controls real while isolating the browser speech API and the modal portal.
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, children }: { title: string; children: ReactNode }) => (
    <section>
      <h1>{title}</h1>
      {children}
    </section>
  ),
}))
jest.mock('@/Assistant/selectionActions', () => ({
  getSelectionAIAvailability: () => ({ available: true }),
}))
jest.mock('@/Assistant/narration', () => ({
  ...jest.requireActual('@/Assistant/narration'),
  generateNarration: jest.fn(),
}))
jest.mock('@/Assistant/tts', () => ({
  getTtsAvailability: () => ({ modelAvailable: true, webSpeechAvailable: true }),
  listWebSpeechVoices: () => [],
  playNarration: jest.fn(),
}))

it('relocalizes a focused narration draft and active playback without restarting or translating their content', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const note = { noteType: NoteType.Plain, text: 'Original source', title: 'The author’s title' } as SNNote
  const handle = {
    backend: 'model',
    onTime: () => () => undefined,
    pause: jest.fn(),
    resume: jest.fn(),
    stop: jest.fn(),
  } satisfies TtsHandle
  const describePlaybackFailure = await assistantHttpErrorDescription(
    {
      status: 429,
      headers: { get: () => 'text/plain' },
      text: async () => 'Voice endpoint is busy',
    } as unknown as Response,
    'direct',
  )
  jest.mocked(playNarration).mockImplementation((_application, options) => {
    options.onState?.('playing')
    options.onError?.({
      key: 'narrationModelFallback',
      providerError: new AssistantCompletionError(assistantProviderFailure(describePlaybackFailure)),
    })
    return handle
  })
  jest.mocked(generateNarration).mockResolvedValue({
    narration: 'Initial generated text',
    truncated: false,
    sourceCharacters: note.text.length,
  })
  const close = jest.fn()
  const render = (isOpen: boolean) =>
    act(() =>
      root.render(
        <>
          <NarrationModal
            application={{} as WebApplication}
            note={note}
            filesController={{} as FilesController}
            isOpen={isOpen}
            close={close}
          />
          <FloatingNarrationPlayer />
        </>,
      ),
    )
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === label)
  try {
    await render(true)
    await act(async () => button('Rewrite with AI')!.click())
    const text = container.querySelector('textarea')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(text, 'Edited narration text')
      text.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => button('Play')!.click())
    const options = jest.mocked(playNarration).mock.calls[0][1]
    expect(options.text).toBe('Edited narration text')
    expect(narrationPlayerStore.state).toBe('playing')
    expect(container.textContent).toContain('Assistant endpoint returned HTTP 429.')
    act(() => {
      narrationPlayerStore.setTime(15, 70)
      text.focus()
    })

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('h1')?.textContent).toBe('Narrar nota')
    expect(container.querySelector('textarea')).toBe(text)
    expect(text.labels?.[0].textContent).toBe('Texto da narração')
    expect(text.value).toBe('Edited narration text')
    expect(document.activeElement).toBe(text)
    const player = container.querySelector('[aria-label="Leitor de narração"]')!
    expect(player.textContent).toContain(note.title)
    expect(player.textContent).toContain('A voz do modelo não está disponível.')
    expect(player.textContent).toContain('O ponto de acesso do assistente devolveu HTTP 429.')
    expect(player.textContent).toContain('Voice endpoint is busy')
    expect(player.querySelector('[aria-label="Avançar ou recuar na narração"]')?.getAttribute('aria-valuetext')).toBe(
      '0:15',
    )
    expect(playNarration).toHaveBeenCalledTimes(1)
    expect(handle.stop).not.toHaveBeenCalled()

    await render(false)
    expect(container.querySelector('[aria-label="Leitor de narração"]')).toBe(player)
    act(() => player.querySelector<HTMLButtonElement>('[aria-label="Pausar"]')!.click())
    expect(handle.pause).toHaveBeenCalledTimes(1)
  } finally {
    act(() => {
      root.unmount()
      narrationPlayerStore.dismiss()
    })
    container.remove()
    await changeLanguage('en-US')
  }
})

it('relocalizes a visible narration failure and preserves the provider detail', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const providerDetail = 'Voice endpoint is busy'
  const failure = await assistantHttpErrorDescription(
    { status: 429, headers: { get: () => 'text/plain' }, text: async () => providerDetail } as unknown as Response,
    'direct',
  )
  const generate = jest.mocked(generateNarration)
  generate.mockClear().mockRejectedValueOnce(new AssistantCompletionError(assistantProviderFailure(failure)))
  try {
    await act(() =>
      root.render(
        <NarrationModal
          application={{} as WebApplication}
          note={{ noteType: NoteType.Plain, text: 'Original source' } as SNNote}
          filesController={{} as FilesController}
          isOpen
          close={jest.fn()}
        />,
      ),
    )
    const rewrite = [...container.querySelectorAll('button')].find((item) => item.textContent === 'Rewrite with AI')
    await act(async () => rewrite!.click())
    expect(container.textContent).toContain('Assistant endpoint returned HTTP 429.')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('O ponto de acesso do assistente devolveu HTTP 429.')
    expect(container.textContent).toContain(providerDetail)
    expect(generate).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
