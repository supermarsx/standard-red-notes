/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import { publishAssistantDirective } from '@/Assistant/assistantDirectives'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import EditorContextResearchActions from './EditorContextResearchActions'

jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))
jest.mock('@/Assistant/assistantDirectives', () => ({
  publishAssistantDirective: jest.fn(() => ({ id: 'directive' })),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest
    .mocked(publishAssistantDirective)
    .mockReturnValue({ id: 'directive' } as ReturnType<typeof publishAssistantDirective>)
})

it('sends the selected excerpt only and rechecks access before opening Google', async () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const search = jest.spyOn(window, 'open').mockReturnValue(null)
  const publish = jest.mocked(publishAssistantDirective)
  const text = 'A & B # 42'
  let allowed = true
  const application = {
    getPreference: (key: PrefKey, fallback: unknown) => (key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback),
    hasAccount: () => true,
    sessions: { getUser: () => ({ uuid: 'account' }) },
    items: { findItem: () => ({ uuid: 'source' }) },
    isAuthorizedToRenderItem: () => allowed,
  } as unknown as WebApplication

  try {
    await act(async () =>
      root.render(
        <menu>
          <EditorContextResearchActions
            application={application}
            noteUuid="source"
            text={text}
            close={jest.fn()}
            showDialog={jest.fn()}
          />
        </menu>,
      ),
    )
    const buttons = Array.from(container.querySelectorAll('button'))
    const explain = buttons.find((button) => /contextExplainAI|Explain with AI/.test(button.textContent ?? ''))!
    const google = buttons.find((button) => /contextSearchGoogle|Search Google/.test(button.textContent ?? ''))!
    await act(async () => explain.click())
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        noteUuid: 'source',
        accountScope: 'account',
        selectedText: text,
        contextKind: 'selection',
      }),
    )
    await act(() => changeLanguage('pt-PT'))
    expect(explain.textContent).toBe('Explicar com IA')
    await act(async () => explain.click())
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instruction: expect.stringMatching(/^Explica esta seleção em profundidade/),
        selectedText: text,
      }),
    )
    await act(async () => google.click())
    expect(search).toHaveBeenCalledWith(
      'https://www.google.com/search?q=A+%26+B+%23+42',
      '_blank',
      'noopener,noreferrer',
    )

    allowed = false
    await act(async () => google.click())
    expect(search).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
  }
})

it('relabels unavailable actions and keeps an open question when the interface language changes', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let signedIn = false
  const application = {
    getPreference: (key: PrefKey, fallback: unknown) => (key === PrefKey.AssistantConnectionMode ? 'proxy' : fallback),
    hasAccount: () => signedIn,
    sessions: { getUser: () => (signedIn ? { uuid: 'account' } : undefined) },
    items: { findItem: () => ({ uuid: 'source' }) },
    isAuthorizedToRenderItem: () => true,
  } as unknown as WebApplication
  const renderMenu = () =>
    root.render(
      <menu>
        <EditorContextResearchActions
          application={application}
          noteUuid="source"
          text="exact excerpt"
          close={jest.fn()}
          showDialog={(title: ReactNode, form) =>
            root.render(
              <section>
                <h2>{title}</h2>
                {form(jest.fn())}
              </section>,
            )
          }
        />
      </menu>,
    )
  try {
    await act(renderMenu)
    const ask = container.querySelector('button')!
    expect(ask.disabled).toBe(true)
    expect(ask.title).toBe('Sign in to use the AI assistant.')
    await act(() => changeLanguage('pt-PT'))
    expect(ask.title).toBe('Inicie sessão para utilizar o assistente de IA.')
    expect(ask.textContent).toBe('Perguntar à IA…')
    signedIn = true
    await act(renderMenu)
    await act(async () => ask.click())
    const question = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(question, 'My own question')
      question.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('h2')?.textContent).toBe('Ask AI…')
    expect(container.querySelector('label')?.textContent).toContain('Ask about the selected text')
    expect(question.value).toBe('My own question')
    await act(async () => container.querySelector('button')!.click())
    expect(publishAssistantDirective).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instruction: expect.stringContaining('My own question'),
        selectedText: 'exact excerpt',
      }),
    )
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
