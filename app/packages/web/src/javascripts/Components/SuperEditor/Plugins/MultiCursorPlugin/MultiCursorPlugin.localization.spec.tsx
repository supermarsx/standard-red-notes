/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import type { WebApplication } from '@/Application/WebApplication'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $createParagraphNode, $createTextNode, $getRoot, $isTextNode, type LexicalEditor } from 'lexical'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import MultiCursorPlugin from './MultiCursorPlugin'

jest.mock('@/Components/Modal/useModalAnimation', () => {
  const setElement = () => undefined
  return { useModalAnimation: (open: boolean) => [open, setElement] }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function EditorProbe({ ready }: { ready: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    ready(editor)
  }, [editor, ready])
  return null
}

it('preserves the replacement draft on language change and reconfirms if matches change', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  let editor!: LexicalEditor
  const application = {
    addNativeMobileEventListener: () => () => undefined,
    addAndroidBackHandlerEventListener: () => () => undefined,
    setAndroidBackHandlerFallbackListener: () => undefined,
  } as unknown as WebApplication
  const readText = () => editor.getEditorState().read(() => $getRoot().getTextContent())
  try {
    await act(async () => {
      root.render(
        <ApplicationProvider application={application}>
          <AndroidBackHandlerProvider application={application}>
            <LexicalComposer
              initialConfig={{
                namespace: 'replace-all-locale',
                editorState: () => $getRoot().append($createParagraphNode().append($createTextNode('draft draft'))),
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
              <EditorProbe ready={(instance) => (editor = instance)} />
              <MultiCursorPlugin />
            </LexicalComposer>
          </AndroidBackHandlerProvider>
        </ApplicationProvider>,
      )
    })
    const editable = host.querySelector<HTMLElement>('[contenteditable="true"]')!
    await act(async () => {
      editable.focus()
      editor.update(
        () => {
          const node = $getRoot().getFirstDescendant()
          if ($isTextNode(node)) {
            node.select(0, 5)
          }
        },
        { discrete: true },
      )
      editable.dispatchEvent(
        new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          code: 'KeyL',
          key: 'L',
          ctrlKey: true,
          shiftKey: true,
        }),
      )
    })

    const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Replace all"]')!
    const field = dialog.querySelector<HTMLInputElement>('input')!
    expect(dialog.textContent).toContain('Replace all 2 occurrences of “draft” with:')
    expect(field.value).toBe('draft')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      field.focus()
      setter?.call(field, 'final')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('[role="dialog"][aria-label="Substituir tudo"]')).toBe(dialog)
    expect(dialog.textContent).toContain('Substituir todas as 2 ocorrências de “draft” por:')
    expect(dialog.querySelector('input')).toBe(field)
    expect(field.value).toBe('final')
    expect(document.activeElement).toBe(field)
    expect(readText()).toBe('draft draft')

    await act(async () => {
      editor.update(
        () => {
          const node = $getRoot().getFirstDescendant()
          if ($isTextNode(node)) {
            node.setTextContent('draft draft draft')
          }
        },
        { discrete: true },
      )
    })
    const approve = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Substituir')!
    await act(async () => approve.click())
    expect(readText()).toBe('draft draft draft')
    expect(dialog.textContent).toContain('Substituir todas as 3 ocorrências de “draft” por:')
    expect(field.value).toBe('final')
    await act(async () =>
      dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    )
    expect(readText()).toBe('final final final')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
