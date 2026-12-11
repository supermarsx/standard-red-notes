/**
 * @jest-environment jsdom
 */
import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from 'util'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import TextPreview from './TextPreview'
import { MAX_HIGHLIGHT_BYTES } from './textPreviewContent'
import * as offThreadPreparation from './prepareTextPreviewOffThread'

jest.mock('./textPreview.worker', () => ({
  __esModule: true,
  default: class MockTextPreviewWorker {},
}))

jest.mock('@/Components/Spinner/Spinner', () => ({ __esModule: true, default: () => 'spinner' }))

const codecGlobal = globalThis as unknown as { TextEncoder?: unknown; TextDecoder?: unknown }
if (!codecGlobal.TextEncoder) {
  codecGlobal.TextEncoder = NodeTextEncoder
}
if (!codecGlobal.TextDecoder) {
  codecGlobal.TextDecoder = NodeTextDecoder
}

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('TextPreview', () => {
  let container: HTMLElement
  let root: Root

  beforeEach(async () => {
    initializeI18n()
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function renderText(text: string, fileName: string, mimeType: string): Promise<void> {
    await act(async () => {
      root.render(
        createElement(TextPreview, {
          bytes: new TextEncoder().encode(text),
          fileName,
          mimeType,
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('renders an OpenVPN profile in a read-only highlighted editor', async () => {
    await renderText(
      'client\nremote vpn.example.test 1194\n<ca>\ncertificate\n</ca>',
      'work.ovpn',
      'application/octet-stream',
    )

    const editor = container.querySelector('[role="textbox"]')
    expect(editor?.getAttribute('aria-readonly')).toBe('true')
    expect(container.querySelector('[data-token-kind="keyword"]')?.textContent).toBe('client')
    expect(container.querySelector('[data-token-kind="tag"]')?.textContent).toBe('<ca>')
    expect(container.textContent).toContain('OpenVPN')
  })

  it('renders hostile markup only as escaped React text', async () => {
    await renderText('<script>globalThis.compromised = true</script>', 'example.html', 'text/html')

    expect(container.querySelector('script')).toBeNull()
    expect(container.textContent).toContain('<script>')
    expect((globalThis as { compromised?: boolean }).compromised).toBeUndefined()
  })

  it('allows syntax highlighting and line wrapping to be toggled', async () => {
    await renderText('client\nremote vpn.example.test', 'work.ovpn', 'application/x-openvpn-profile')
    const syntaxButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Syntax',
    )
    const wrapButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Wrap lines',
    )

    act(() => syntaxButton?.click())
    const textarea = container.querySelector('textarea')
    expect(textarea).not.toBeNull()
    expect(textarea?.readOnly).toBe(true)
    expect(textarea?.value).toBe('client\nremote vpn.example.test')

    act(() => wrapButton?.click())
    expect(textarea?.getAttribute('wrap')).toBe('off')
  })

  it('falls back to the plain read-only editor when highlighting would be expensive', async () => {
    await renderText(`client ${'a'.repeat(MAX_HIGHLIGHT_BYTES)}`, 'large.ovpn', 'application/octet-stream')

    const syntaxButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Syntax',
    )
    expect(syntaxButton?.hasAttribute('disabled')).toBe(true)
    expect(container.querySelector('textarea')?.readOnly).toBe(true)
    expect(container.querySelector('[data-token-kind]')).toBeNull()
  })

  it('refuses malformed UTF-8 without exposing a partial preview', async () => {
    await act(async () => {
      root.render(
        createElement(TextPreview, {
          bytes: new Uint8Array([0xc3, 0x28]),
          fileName: 'broken.txt',
          mimeType: 'text/plain',
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'This file is binary or is not valid UTF-8',
    )
    expect(container.querySelector('textarea')).toBeNull()
  })

  it('localizes a processing failure without treating the file as invalid text', async () => {
    const prepare = jest
      .spyOn(offThreadPreparation, 'prepareTextPreviewOffThread')
      .mockRejectedValueOnce(new Error('Text preview worker unavailable'))
    try {
      await renderText('Valid text', 'notes.txt', 'text/plain')
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('There was an error loading the file.')
      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        'Ocorreu um erro ao carregar o ficheiro.',
      )
      expect(prepare).toHaveBeenCalledTimes(1)
    } finally {
      prepare.mockRestore()
    }
  })

  it('forces left-to-right display and exposes bidi controls as visible markers', async () => {
    await renderText('safe\u202eevil', 'profile\u2067.ovpn', 'application/octet-stream')

    const editor = container.querySelector('[role="textbox"]')
    expect(editor?.getAttribute('dir')).toBe('ltr')
    expect(container.textContent).toContain('[U+202E RIGHT-TO-LEFT OVERRIDE]')
    expect(container.textContent).toContain('[U+2067 RIGHT-TO-LEFT ISOLATE]')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Bidirectional control characters')
  })

  it('updates preview controls, the format name, and the accessible label in place', async () => {
    await renderText('<p>Example</p>', 'example.html', 'text/html')
    const toolbar = container.querySelector('[role="toolbar"]')!
    const editor = container.querySelector('[role="textbox"]')!
    const wrap = Array.from(toolbar.querySelectorAll('button')).find((button) => button.textContent === 'Wrap lines')!
    act(() => wrap.click())
    expect(editor.getAttribute('aria-label')).toBe('Read-only preview of example.html')
    expect(container.textContent).toContain('Markup')

    await act(() => changeLanguage('pt-BR'))
    expect(container.querySelector('[role="textbox"]')).toBe(editor)
    expect(editor.getAttribute('aria-label')).toBe('Pré-visualização de example.html em modo somente leitura')
    expect(editor.getAttribute('aria-readonly')).toBe('true')
    expect(toolbar.getAttribute('aria-label')).toBe('Controles da pré-visualização de texto')
    expect(toolbar.textContent).toContain('Sintaxe')
    expect(wrap.textContent).toBe('Quebrar linhas')
    expect(wrap.getAttribute('aria-pressed')).toBe('false')
    expect(container.textContent).toContain('Linguagem de marcação')
    expect(editor.textContent).toBe('<p>Example</p>')
  })

  it('ignores a stale off-thread completion after the preview input changes', async () => {
    let resolveFirst!: (value: import('./textPreviewContent').PreparedTextPreview) => void
    let resolveSecond!: (value: import('./textPreviewContent').PreparedTextPreview) => void
    jest
      .spyOn(offThreadPreparation, 'prepareTextPreviewOffThread')
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (resolveSecond = resolve)))

    await act(async () => {
      root.render(
        createElement(TextPreview, {
          bytes: new Uint8Array([1]),
          fileName: 'first.txt',
          mimeType: 'text/plain',
        }),
      )
      await Promise.resolve()
    })
    await act(async () => {
      root.render(
        createElement(TextPreview, {
          bytes: new Uint8Array([2]),
          fileName: 'second.txt',
          mimeType: 'text/plain',
        }),
      )
      await Promise.resolve()
    })

    await act(async () => {
      resolveFirst({ decoded: { status: 'ready', text: 'stale plaintext', hadBidiControls: false } })
      await Promise.resolve()
    })
    expect(container.textContent).not.toContain('stale plaintext')

    await act(async () => {
      resolveSecond({ decoded: { status: 'ready', text: 'current plaintext', hadBidiControls: false } })
      await Promise.resolve()
    })
    expect(container.querySelector('textarea')?.value).toBe('current plaintext')
  })
})
