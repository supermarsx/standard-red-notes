import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createWebEmbedNode, WebEmbedNode } from './WebEmbedNode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the embed warning and accessibility labels while preserving the explicit load decision', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const url = 'https://example.invalid/page'
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () =>
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'web-embed-localization',
            nodes: [WebEmbedNode],
            editorState: () => $getRoot().append($createWebEmbedNode({ url, height: 360 })),
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
        </LexicalComposer>,
      ),
    )
    expect(container.textContent).toContain('Embedding a website can be dangerous')
    expect(container.querySelector('iframe')).toBeNull()

    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Incorporar um site pode ser perigoso')
    expect(container.querySelector('iframe')).toBeNull()
    const load = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Carregar página',
    )
    expect(load).toBeDefined()
    await act(async () => load?.click())
    const frame = container.querySelector('iframe')
    expect(frame?.title).toBe(`Site incorporado: ${url}`)
    const sandbox = frame?.getAttribute('sandbox')
    expect(sandbox).toContain('allow-scripts')

    await act(async () => changeLanguage('ar'))
    expect(container.querySelector('iframe')).toBe(frame)
    expect(frame?.title).toBe(`موقع إلكتروني مضمّن: ${url}`)
    expect(frame?.getAttribute('src')).toBe(url)
    expect(frame?.getAttribute('sandbox')).toBe(sandbox)
    expect(frame?.getAttribute('referrerpolicy')).toBe('no-referrer')
    const fallbackLink = Array.from(container.querySelectorAll('a')).find(
      (link) => link.textContent === 'افتحها في علامة تبويب جديدة',
    )
    expect(fallbackLink?.getAttribute('href')).toBe(url)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
