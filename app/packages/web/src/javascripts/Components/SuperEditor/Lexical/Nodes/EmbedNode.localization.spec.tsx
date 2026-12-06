/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createEmbedNode, EmbedNode } from './EmbedNode'
import { $createYouTubeNode, YouTubeNode } from './YouTubeNode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates video embed controls and warnings without reloading the iframe or committing a draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const unsupported = 'https://example.invalid/video'
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () =>
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'video-embed-localization',
            nodes: [EmbedNode, YouTubeNode],
            editorState: () =>
              $getRoot().append(
                $createEmbedNode({ url: unsupported }),
                $createEmbedNode({ url: 'https://vimeo.com/12345' }),
                $createEmbedNode(),
                $createYouTubeNode('dQw4w9WgXcQ'),
              ),
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin contentEditable={<ContentEditable />} ErrorBoundary={LexicalErrorBoundary} />
        </LexicalComposer>,
      ),
    )
    const frame = container.querySelector('iframe')!
    const youtube = container.querySelector<HTMLIFrameElement>('iframe[src*="youtube.com"]')!
    const link = container.querySelector('a')!
    const input = container.querySelector('input')!
    expect(container.querySelectorAll('iframe')).toHaveLength(2)
    expect(frame.src).toBe('https://player.vimeo.com/video/12345')
    expect(frame.title).toBe('Embedded video')
    expect(youtube.title).toBe('Embedded video')
    expect(link.getAttribute('href')).toBe(unsupported)

    await act(async () => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'https://vimeo.com/')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await changeLanguage('pt-PT')
    })

    expect(container.querySelectorAll('iframe')).toHaveLength(2)
    expect(container.querySelector('iframe')).toBe(frame)
    expect(frame.title).toBe('Vídeo incorporado')
    expect(container.querySelector('iframe[src*="youtube.com"]')).toBe(youtube)
    expect(youtube.title).toBe('Vídeo incorporado')
    expect(youtube.src).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ')
    expect(frame.src).toBe('https://player.vimeo.com/video/12345')
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-presentation')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(container.textContent).toContain('Use o bloco «Incorporar site»')
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('https://vimeo.com/')
    expect(input.getAttribute('aria-label')).toBe('URL do vídeo')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
