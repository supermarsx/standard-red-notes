/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AssistantTranscriptCopyButton, { assistantTranscriptForCopy } from './AssistantTranscriptCopyButton'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('Copy Assistant transcript', () => {
  let root: Root
  let container: HTMLDivElement
  const writeText = jest.fn()
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    writeText.mockResolvedValue(undefined)
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    toastStore.set([])
    delete (navigator as { clipboard?: Clipboard }).clipboard
  })
  it('copies visible role-labelled text in order without tool details or errors', async () => {
    const messages = [
      { id: '1', kind: 'user' as const, text: 'Summarize this' },
      { id: '2', kind: 'assistant' as const, text: '**Summary**', tools: [{ args: 'private arguments' }] },
      { id: '3', kind: 'error' as const, text: 'internal error' },
      { id: '4', kind: 'assistant' as const, text: '' },
    ]
    await act(async () => root.render(<AssistantTranscriptCopyButton messages={messages} />))
    await act(async () => container.querySelector('button')!.click())
    expect(writeText).toHaveBeenCalledWith('You:\nSummarize this\n\nAssistant:\n**Summary**')
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ type: ToastType.Success, message: 'Chat transcript copied' }),
    ])
  })
  it('does not include unexpected system or tool messages at runtime', () => {
    const messages = [{ id: 'system', kind: 'system', text: 'private instructions' }]
    expect(assistantTranscriptForCopy(messages as never)).toBe('')
  })
  it('copies speaker labels in the selected language and retains the original messages', async () => {
    initializeI18n()
    await changeLanguage('fr')
    try {
      const messages = [
        { id: '1', kind: 'user' as const, text: 'Original request' },
        { id: '2', kind: 'assistant' as const, text: 'Original reply' },
      ]
      await act(async () => root.render(<AssistantTranscriptCopyButton messages={messages} />))
      const button = container.querySelector('button')!
      expect(button.getAttribute('aria-label')).toBe('Copier la transcription de la conversation')
      await act(async () => button.click())
      expect(writeText).toHaveBeenLastCalledWith('Vous :\nOriginal request\n\nAssistant :\nOriginal reply')
      expect(toastStore.get()[0]).toMatchObject({
        type: ToastType.Success,
        message: 'Transcription de la conversation copiée',
      })
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
  it('copies the current snapshot while replying and reports clipboard failures', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {})
    writeText.mockRejectedValue(new Error('Clipboard refused'))
    try {
      await act(async () =>
        root.render(
          <AssistantTranscriptCopyButton
            messages={[{ id: '1', kind: 'assistant', text: 'Partial', streaming: true }]}
          />,
        ),
      )
      await act(async () => container.querySelector('button')!.click())
      expect(writeText).toHaveBeenCalledWith('Assistant:\nPartial')
      const [toast] = toastStore.get()
      expect(toast).toMatchObject({ type: ToastType.Error, message: 'Failed to copy to clipboard' })
      await act(() => changeLanguage('fr'))
      expect(toastStore.get()).toEqual([
        expect.objectContaining({ id: toast.id, message: 'Échec de la copie dans le presse-papiers' }),
      ])
    } finally {
      errorLog.mockRestore()
      await act(() => changeLanguage('en-US'))
    }
  })
  it('disables copying an empty chat', async () => {
    await act(async () => root.render(<AssistantTranscriptCopyButton messages={[]} />))
    expect(container.querySelector('button')!.disabled).toBe(true)
  })
})
