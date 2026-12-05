/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getNodeByKey, $getRoot, type LexicalEditor } from 'lexical'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { $createQrCodeNode, $isQrCodeNode, QrCodeNode, type QrCodeData } from './QrCodeNode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates QR controls in place while preserving the rendered code, stored payload, and unsaved draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const data: QrCodeData = { version: 1, text: 'https://example.test/receipt', size: 256, errorCorrection: 'Q' }
  let editor: LexicalEditor | undefined
  let nodeKey = ''
  function Seed() {
    const [composerEditor] = useLexicalComposerContext()
    useEffect(() => {
      editor = composerEditor
      composerEditor.update(
        () => {
          const node = $createQrCodeNode(data)
          nodeKey = node.getKey()
          $getRoot().clear().append(node)
        },
        { discrete: true },
      )
    }, [composerEditor])
    return null
  }

  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'qr-locale',
            nodes: [QrCodeNode],
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable aria-label="Editor" />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <Seed />
        </LexicalComposer>,
      )
    })
    const block = container.querySelector('[data-qr-block="true"]')!
    const svg = block.querySelector('svg')
    const paths = [...(svg?.querySelectorAll('path') ?? [])].map((path) => path.getAttribute('d'))
    expect(paths.length).toBeGreaterThan(0)
    const draft = block.querySelector('textarea')!
    draft.focus()
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    act(() => {
      setValue.call(draft, 'Unsaved QR content')
      draft.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(() => changeLanguage('pt-PT'))
    expect(block.querySelector('[aria-label="Conteúdo do código QR"]')).toBe(draft)
    expect(draft.value).toBe('Unsaved QR content')
    expect(document.activeElement).toBe(draft)
    expect(block.querySelector('[aria-label="Definir o tamanho para 256 px"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(block.querySelector<HTMLSelectElement>('[aria-label="Nível de correção de erros"]')?.value).toBe('Q')
    expect(block.querySelector('svg')).toBe(svg)
    expect(svg?.querySelector('title')?.textContent).toBe('Código QR')
    expect([...(svg?.querySelectorAll('path') ?? [])].map((path) => path.getAttribute('d'))).toEqual(paths)
    expect(
      editor?.getEditorState().read(() => {
        const node = $getNodeByKey(nodeKey)
        return $isQrCodeNode(node) ? node.getData() : undefined
      }),
    ).toEqual(data)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
