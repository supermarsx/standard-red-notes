/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot } from 'lexical'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { $createCalloutNode, CalloutNode } from './CalloutNode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels a mounted callout without changing the editable draft or selected variant', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'callout-locale',
            nodes: [CalloutNode],
            editorState: () => {
              $getRoot().append($createCalloutNode({ variant: 'warning', text: 'Original' }))
            },
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
        </LexicalComposer>,
      )
    })
    const text = container.querySelector('textarea')!
    const warning = container.querySelector('button[aria-label="Warning"]')!
    expect(text.placeholder).toBe('Warning…')
    text.value = 'Draft text'
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('textarea')).toBe(text)
    expect(text.placeholder).toBe('Aviso…')
    expect(text.getAttribute('aria-label')).toBe('Texto do destaque')
    expect(text.value).toBe('Draft text')
    expect(warning.getAttribute('aria-label')).toBe('Aviso')
    expect(warning.getAttribute('aria-pressed')).toBe('true')
    expect(warning.getAttribute('title')).toBe('Aviso')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
