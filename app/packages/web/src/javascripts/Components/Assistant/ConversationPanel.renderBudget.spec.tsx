/** @jest-environment jsdom */
import { act, type ReactNode, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType } from '@standardrednotes/snjs'
import { MessageBubble, ToolActivity, type ToolEntry } from './ConversationPanel'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { AssistantChangeActionError, assistantChangeActionErrorKey } from '@/Assistant/assistantChangeActionError'
import { getAssistantCopy } from '@/Assistant/assistantCopy'
import AssistantChangeDiff from './AssistantChangeDiff'
import AssistantMessageContent from './AssistantMessageContent'

jest.mock('./AssistantMessageActions', () => ({
  __esModule: true,
  default: ({ children }: { children: (ref: RefObject<HTMLDivElement | null>) => ReactNode }) => (
    <div>{children({ current: null })}</div>
  ),
}))
jest.mock('./AssistantChangeDiff', () => ({ __esModule: true, default: jest.fn(() => null) }))
jest.mock('./AssistantMessageContent', () => ({ __esModule: true, default: jest.fn(() => null) }))
jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('keeps historical messages and unchanged tool cards out of repeated stream renders', () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const apply = jest.fn()
  const remove = jest.fn()
  const snapshot = { title: 'Note', text: 'old', previewPlain: 'old', noteType: NoteType.Plain }
  const tool: ToolEntry = {
    id: 'change',
    name: 'notes.update',
    args: {},
    outcome: 'succeeded',
    noteChange: {
      noteUuid: 'note',
      noteTitle: 'Note',
      before: snapshot,
      after: snapshot,
      patch: Array.from({ length: 5000 }, (_, i) => `+line ${i}`).join('\n'),
      addedLines: 5000,
      removedLines: 0,
      truncated: false,
    },
  }
  const history = { id: 'old', kind: 'assistant' as const, text: 'Earlier answer', tools: [tool] }
  let active = { id: 'live', kind: 'assistant' as const, text: 'Now', tools: [tool], streaming: true }
  const render = () =>
    root.render(
      <>
        <MessageBubble message={history} onApplyNoteChange={apply} onRemoveMessage={remove} />
        <MessageBubble message={active} onApplyNoteChange={apply} onRemoveMessage={remove} />
      </>,
    )
  try {
    act(render)
    expect(AssistantChangeDiff).not.toHaveBeenCalled()
    act(() => {
      for (const details of container.querySelectorAll<HTMLDetailsElement>('details.group\\/activity')) {
        details.open = true
        details.dispatchEvent(new Event('toggle'))
      }
    })
    expect(AssistantChangeDiff).toHaveBeenCalledTimes(2)
    for (let i = 0; i < 30; i++) {
      active = { ...active, text: active.text + ' next', tools: [...active.tools] }
      act(render)
    }
    // Both old and active tool references are unchanged; their diff render work stays fixed.
    expect(AssistantChangeDiff).toHaveBeenCalledTimes(2)
    const contentCalls = jest.mocked(AssistantMessageContent).mock.calls
    expect(contentCalls.filter(([props]) => props.text === 'Earlier answer')).toHaveLength(1)
    expect(contentCalls).toHaveLength(32)
    active = { ...active, tools: [{ ...tool, noteChangePending: true }] }
    act(render)
    expect(AssistantChangeDiff).toHaveBeenCalledTimes(3)
  } finally {
    act(() => root.unmount())
  }
})

it('relabels an already refused chat change action when the interface language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const snapshot = { title: 'Note', text: 'old', previewPlain: 'old', noteType: NoteType.Plain }
  const error = new AssistantChangeActionError('noteChanged', 'Private implementation detail')
  const tool: ToolEntry = {
    id: 'change',
    name: 'notes.update',
    args: {},
    outcome: 'succeeded',
    noteChangeError: assistantChangeActionErrorKey(error),
    noteChange: {
      noteUuid: 'note',
      noteTitle: 'Note',
      before: snapshot,
      after: { ...snapshot, text: 'new' },
      patch: '-old\n+new',
      addedLines: 1,
      removedLines: 1,
      truncated: false,
    },
  }
  try {
    act(() => root.render(<ToolActivity tool={tool} onApplyNoteChange={jest.fn()} />))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('The note changed again')
    await act(() => changeLanguage('ru'))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Заметка снова изменилась')
    expect(container.textContent).not.toContain('Private implementation detail')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('relabels the failure detail for a web tool in the open activity', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const tool: ToolEntry = {
    id: 'search',
    name: 'web.search',
    args: {},
    outcome: 'failed',
    describeFailure: () => getAssistantCopy('assistantWebQueryRequired'),
  }
  try {
    act(() => root.render(<ToolActivity tool={tool} onApplyNoteChange={jest.fn()} />))
    container.querySelector('details')!.open = true
    expect(container.textContent).toContain('A non-empty "query" string is required.')
    await act(() => changeLanguage('fr'))
    expect(container.textContent).toContain('La chaîne « query » doit être renseignée.')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
