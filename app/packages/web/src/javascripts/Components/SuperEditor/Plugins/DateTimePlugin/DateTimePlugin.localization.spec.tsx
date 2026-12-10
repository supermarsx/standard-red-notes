/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createLexicalComposerContext, LexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { INSERT_DATETIME_COMMAND } from '../Commands'
import DatetimePlugin from './DateTimePlugin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('formats newly inserted dates and times in the selected language without rewriting earlier insertions', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const context = createLexicalComposerContext(null, null)
  const editor = createEditor({
    onError: (error) => {
      throw error
    },
  })
  const insertDateTime = () => {
    editor.update(
      () => {
        const paragraph = $createParagraphNode().append($createTextNode('Entry '))
        $getRoot().append(paragraph)
        paragraph.selectEnd()
        expect(editor.dispatchCommand(INSERT_DATETIME_COMMAND, 'datetime')).toBe(true)
      },
      { discrete: true },
    )
  }
  const readText = () => editor.getEditorState().read(() => $getRoot().getTextContent())

  jest.useFakeTimers({ now: new Date(2026, 0, 2, 15, 4), doNotFake: ['queueMicrotask', 'nextTick'] })
  try {
    await act(async () =>
      root.render(
        <LexicalComposerContext.Provider value={[editor, context]}>
          <DatetimePlugin />
        </LexicalComposerContext.Provider>,
      ),
    )
    insertDateTime()
    const english = readText().trim()
    expect(english).toMatch(/Friday.* 3:04\sPM/)

    await act(() => changeLanguage('fr'))
    insertDateTime()
    expect(readText()).toContain(english)
    expect(readText()).toMatch(/vendredi.* 15:04/)
  } finally {
    jest.useRealTimers()
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
