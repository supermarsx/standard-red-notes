/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MAX_ASSISTANT_ATTACHMENTS } from '@/Assistant/attachments'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AssistantComposer from './AssistantComposer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('keeps the same typing area after Send, explains the running controls, and routes Enter without submitting IME text', () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const props = {
    input: 'follow up',
    configured: true,
    onInput: jest.fn(),
    onSend: jest.fn(),
    onSteer: jest.fn(),
    onQueue: jest.fn(),
    onStop: jest.fn(),
  }
  try {
    act(() => root.render(<AssistantComposer {...props} running={false} />))
    const input = container.querySelector('textarea')!
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(props.onSend).toHaveBeenCalledTimes(1)
    act(() => root.render(<AssistantComposer {...props} running />))
    expect(container.querySelector('textarea')).toBe(input)
    expect(input.getAttribute('aria-describedby')).toBeTruthy()
    expect(container.textContent).toContain('Guide response adds instructions now.')
    const click = (title: string) =>
      act(() => (container.querySelector(`[title="${title}"]`) as HTMLButtonElement).click())
    click('Send this message after the current response finishes')
    click('Stop this response and clear queued messages')
    expect(props.onQueue).toHaveBeenCalledTimes(1)
    expect(props.onStop).toHaveBeenCalledTimes(1)
    act(() => root.render(<AssistantComposer {...props} running stopping />))
    const stopping = container.querySelector<HTMLButtonElement>(
      '[title="Stop this response and clear queued messages"]',
    )!
    expect(stopping.disabled).toBe(true)
    expect(stopping.textContent).toContain('Stopping')
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(props.onSteer).not.toHaveBeenCalled()
    act(() => root.render(<AssistantComposer {...props} running />))
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })))
    expect(props.onSteer).not.toHaveBeenCalled()
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(props.onSteer).toHaveBeenCalledTimes(1)
    act(() => root.render(<AssistantComposer {...props} running allowSteering={false} />))
    expect(container.querySelector('[title^="Add guidance"]')).toBeNull()
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(props.onQueue).toHaveBeenCalledTimes(2)
    expect(props.onSteer).toHaveBeenCalledTimes(1)
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, shiftKey: true })))
    expect(props.onSteer).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

it('shows compact attachment previews, removes files and queues attachment-only messages instead of silently steering', () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const props = {
    input: '',
    configured: true,
    onInput: jest.fn(),
    onSend: jest.fn(),
    onSteer: jest.fn(),
    onQueue: jest.fn(),
    onStop: jest.fn(),
    onFiles: jest.fn(),
    onRemoveAttachment: jest.fn(),
    attachments: [{ kind: 'text' as const, name: 'note.txt', text: 'reference' }],
  }
  try {
    act(() => root.render(<AssistantComposer {...props} running={false} />))
    expect(container.textContent).toContain('note.txt')
    const send = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Send')!
    expect(send.disabled).toBe(false)
    act(() => send.click())
    expect(props.onSend).toHaveBeenCalledTimes(1)
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Remove note.txt"]')!.click())
    expect(props.onRemoveAttachment).toHaveBeenCalledWith(0)
    act(() => root.render(<AssistantComposer {...props} running />))
    act(() =>
      container.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(props.onQueue).toHaveBeenCalledTimes(1)
    expect(props.onSteer).not.toHaveBeenCalled()
    expect(container.querySelector('[title^="Add guidance"]')).toBeNull()
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

it('relocalizes the attachment limit and queue tooltip while preserving the draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const props = {
    input: 'follow up',
    configured: true,
    running: true,
    onInput: jest.fn(),
    onSend: jest.fn(),
    onSteer: jest.fn(),
    onQueue: jest.fn(),
    onStop: jest.fn(),
    onFiles: jest.fn(),
  }

  try {
    act(() => root.render(<AssistantComposer {...props} imagesAllowed />))
    const input = container.querySelector('textarea')!
    const attach = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Attach')!
    expect(attach.title).toContain(`Attach up to ${MAX_ASSISTANT_ATTACHMENTS} UTF-8 text files or images`)

    await act(() => changeLanguage('ar'))
    const max = new Intl.NumberFormat('ar').format(MAX_ASSISTANT_ATTACHMENTS)
    expect(attach.title).toContain(`الحد الأقصى: ${max}.`)
    expect(attach.title).toContain('تُرسل الملفات إلى مزوّد الذكاء الاصطناعي المحدد.')
    expect(container.querySelector('textarea')).toBe(input)
    expect(input.value).toBe('follow up')
    expect(container.querySelector('[aria-label="اختيار مرفقات للمساعد"]')).not.toBeNull()
    const queue = container.querySelector<HTMLButtonElement>('[title="إرسال هذه الرسالة بعد انتهاء الرد الحالي"]')!
    act(() => queue.click())
    expect(props.onQueue).toHaveBeenCalledTimes(1)

    act(() => root.render(<AssistantComposer {...props} />))
    expect(attach.title).toContain('إدخال الصور غير مفعّل لهذا النموذج.')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
