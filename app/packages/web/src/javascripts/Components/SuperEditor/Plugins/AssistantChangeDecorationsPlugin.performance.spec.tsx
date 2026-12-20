/** @jest-environment jsdom */
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $createTextNode, $getRoot, LexicalEditor } from 'lexical'
import { NoteType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ASSISTANT_CHANGE_DECORATION_MS, AssistantChangeDecorationsPlugin } from './AssistantChangeDecorationsPlugin'

let mockLedger: unknown
jest.mock('@/Assistant/useAssistantChangeLedger', () => ({ useAssistantChangeLedger: () => mockLedger }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('skips selection-only serialization and localizes the active marker without restarting its timer', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  let editor: LexicalEditor
  let serialize: jest.SpyInstance | undefined
  function Seed() {
    const [current] = useLexicalComposerContext()
    useEffect(() => {
      editor = current
      current.update(() => $getRoot().append($createParagraphNode().append($createTextNode('Assistant text'))), {
        discrete: true,
      })
      const after = {
        title: 'Test note',
        text: JSON.stringify(current.getEditorState().toJSON()),
        previewPlain: 'Assistant text',
        noteType: NoteType.Super,
      }
      mockLedger = {
        note: { uuid: 'note', ...after, preview_plain: after.previewPlain },
        records: [
          {
            changeId: 'change',
            noteUuid: 'note',
            status: 'applied',
            createdAt: new Date().toISOString(),
            operations: [{ affected: [{ path: [0] }] }],
            undo: { after },
          },
        ],
      }
    }, [current])
    return null
  }
  mockLedger = { records: [] }
  const render = () =>
    root.render(
      <LexicalComposer
        initialConfig={{
          namespace: 'ai-highlight-performance',
          onError: (error) => {
            throw error
          },
        }}
      >
        <RichTextPlugin contentEditable={<ContentEditable />} placeholder={null} ErrorBoundary={LexicalErrorBoundary} />
        <Seed />
        <AssistantChangeDecorationsPlugin noteUuid="note" />
      </LexicalComposer>,
    )
  try {
    act(render)
    act(render)
    act(() => jest.advanceTimersByTime(0))
    const marked = container.querySelector('[data-assistant-change-marker]')
    expect(marked?.getAttribute('data-assistant-change-marker')).toBe('AI changed')
    serialize = jest.spyOn(Object.getPrototypeOf(editor!.getEditorState()), 'toJSON')
    act(() => editor!.update(() => $getRoot().getFirstChild()?.selectEnd(), { discrete: true }))
    expect(serialize).not.toHaveBeenCalled()
    act(() =>
      editor!.update(() => $getRoot().append($createParagraphNode().append($createTextNode('Human edit'))), {
        discrete: true,
      }),
    )
    expect(serialize).toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(3_000))
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[data-assistant-change-marker]')).toBe(marked)
    expect(marked?.getAttribute('data-assistant-change-marker')).toBe('Alterado pela IA')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Blocos alterados pela IA nesta nota: 1.')
    act(() => jest.advanceTimersByTime(ASSISTANT_CHANGE_DECORATION_MS - 3_000))
    expect(container.querySelector('[data-assistant-change-marker]')).toBeNull()
  } finally {
    serialize?.mockRestore()
    act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
