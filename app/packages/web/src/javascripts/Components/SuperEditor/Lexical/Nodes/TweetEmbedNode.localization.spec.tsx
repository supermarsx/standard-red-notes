import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createTweetEmbedNode, TweetEmbedNode } from './TweetEmbedNode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the X reference and its edit form while keeping the link local and the draft focused', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const originalFetch = globalThis.fetch
  const fetchMock = jest.fn()
  globalThis.fetch = fetchMock

  try {
    await act(async () =>
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'x-reference-localization',
            nodes: [TweetEmbedNode],
            editorState: () => $getRoot().append($createTweetEmbedNode({ url: 'https://x.com/author/status/123' })),
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
        </LexicalComposer>,
      ),
    )
    expect(container.textContent).toContain('Post 123 on X')
    const link = container.querySelector('a')!
    await act(async () => changeLanguage('ar'))
    expect(container.querySelector('a')).toBe(link)
    expect(link.getAttribute('href')).toBe('https://twitter.com/author/status/123')
    expect(link.rel).toBe('noopener noreferrer')
    expect(link.textContent).toBe('الفتح على X')
    expect(container.textContent).toContain('المنشور 123 على X')
    expect(container.querySelector('blockquote bdi[dir="ltr"]')?.textContent).toBe('@author')
    expect(container.querySelector('iframe, script, img[src]')).toBeNull()

    await act(async () => container.querySelector('button')!.click())
    const input = container.querySelector('input')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      input.focus()
      setValue?.call(input, 'draft URL')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('input')).toBe(input)
    expect(input.value).toBe('draft URL')
    expect(input.getAttribute('aria-label')).toBe('URL da publicação')
    expect(document.activeElement).toBe(input)
    expect(container.textContent).toContain('Introduza um URL válido')
    expect(fetchMock).not.toHaveBeenCalled()
  } finally {
    globalThis.fetch = originalFetch
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
