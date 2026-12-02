/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardnotes/snjs'
import { publishAssistantDirective } from '@/Assistant/assistantDirectives'
import type { WebApplication } from '@/Application/WebApplication'
import EditorContextResearchActions from './EditorContextResearchActions'

jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))
jest.mock('@/Assistant/assistantDirectives', () => ({
  publishAssistantDirective: jest.fn(() => ({ id: 'directive' })),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('sends the selected excerpt only and rechecks access before opening Google', async () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const search = jest.spyOn(window, 'open').mockReturnValue(null)
  const publish = jest.mocked(publishAssistantDirective)
  publish.mockReturnValue({ id: 'directive' } as ReturnType<typeof publishAssistantDirective>)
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
