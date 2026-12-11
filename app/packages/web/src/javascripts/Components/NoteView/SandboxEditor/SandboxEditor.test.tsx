import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import PlainNotePreview from '@/Components/ContentListView/PlainNotePreview'
import { JsSandboxEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { NoteViewController } from '../Controller/NoteViewController'
import { SandboxEditor } from './SandboxEditor'
import {
  SANDBOX_RUN_MAX_PAYLOAD_BYTES,
  SANDBOX_RUN_PAYLOAD_LIMIT_MESSAGE,
  SANDBOX_CONSOLE_CHANNEL,
  SANDBOX_CONSOLE_TRUNCATION_SUFFIX,
  SandboxDocument,
  SandboxMode,
  createWebSandboxStarter,
  parseSandboxDocument,
  serializeSandboxDocument,
} from './SandboxDocument'

jest.mock('@/Components/Icon/Icon', () => ({
  __esModule: true,
  default: () => <span aria-hidden="true" />,
}))

describe('SandboxEditor execution consent', () => {
  let container: HTMLDivElement
  let root: Root

  beforeAll(() => {
    initializeI18n()
  })

  beforeEach(async () => {
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const renderEditor = (document: SandboxDocument = createWebSandboxStarter(), mode: SandboxMode = 'web') => {
    let flush = () => {}
    const saveAndAwaitLocalPropagation = jest.fn<Promise<void>, [{ text: string }]>().mockResolvedValue(undefined)
    const controller = {
      item: {
        uuid: 'sandbox-note',
        text: serializeSandboxDocument(document),
        locked: false,
      },
      addNoteInnerValueChangeObserver: jest.fn(() => jest.fn()),
      registerEditorFlush(callback: () => void) {
        flush = callback
        return () => undefined
      },
      saveAndAwaitLocalPropagation,
    } as unknown as NoteViewController

    act(() => {
      root.render(
        <>
          <SandboxEditor application={{} as WebApplication} controller={controller} mode={mode} readonly={false} />
          <div data-preview>
            <PlainNotePreview preview="JS Sandbox: 5 chars of JS" editorIdentifier={JsSandboxEditorIdentifier} />
          </div>
        </>,
      )
    })
    return { flush: () => flush(), saveAndAwaitLocalPropagation }
  }

  it('switches code panes without saving the note and still saves code edits', () => {
    const { flush, saveAndAwaitLocalPropagation } = renderEditor()
    const cssPane = [...container.querySelectorAll('button')].find((button) => button.textContent === 'CSS')!
    act(() => cssPane.click())
    act(flush)
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    const css = container.querySelector<HTMLTextAreaElement>('[aria-label="CSS code"]')!
    const value = 'body { color: red; }'
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(css, value)
      css.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(flush)
    expect(saveAndAwaitLocalPropagation).toHaveBeenCalledTimes(1)
    expect(parseSandboxDocument(saveAndAwaitLocalPropagation.mock.calls[0][0].text).document.css).toBe(value)
  })

  it('does not create an executable iframe merely by opening a web sandbox', () => {
    renderEditor()

    expect(container.querySelector('iframe')).toBeNull()
    expect(container.textContent).toContain('Opening and editing it never executes code automatically.')
  })

  it('creates a one-shot runner only after the user presses Run', () => {
    renderEditor()
    const runButton = container.querySelector<HTMLButtonElement>('button[title="Run code"]')

    expect(runButton).not.toBeNull()
    act(() => runButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    const frame = container.querySelector<HTMLIFrameElement>('iframe[title="Web App Sandbox preview"]')
    expect(frame).not.toBeNull()
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame?.getAttribute('src')).toMatch(/^\/sandbox\.html#[a-f0-9]{32}$/)
  })

  it('rejects an oversized UTF-8 snapshot before creating a runner frame', () => {
    renderEditor({
      ...createWebSandboxStarter(),
      html: '😀'.repeat(SANDBOX_RUN_MAX_PAYLOAD_BYTES / 4 + 1),
      css: '',
      js: '',
    })

    const runButton = container.querySelector<HTMLButtonElement>('button[title="Run code"]')
    act(() => runButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(container.querySelector('iframe')).toBeNull()
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(SANDBOX_RUN_PAYLOAD_LIMIT_MESSAGE)
  })

  it('removes the active frame and its persistent preview when stopped', () => {
    renderEditor()
    const runButton = container.querySelector<HTMLButtonElement>('button[title="Run code"]')
    act(() => runButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(container.querySelector('iframe[title="Web App Sandbox preview"]')).not.toBeNull()
    const stopButton = container.querySelector<HTMLButtonElement>('button[title="Stop and reset sandbox"]')
    expect(stopButton).not.toBeNull()
    act(() => stopButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(container.querySelector('iframe')).toBeNull()
    expect(container.querySelector('button[title="Stop and reset sandbox"]')).toBeNull()
    expect(container.textContent).toContain('Press Run to render this sandbox.')
  })

  it('updates preview titles and list summaries without restarting the current frame or changing code', async () => {
    const sandbox = { ...createWebSandboxStarter(), html: '<h1>Original HTML</h1>', js: 'console.log("Original JS")' }
    const draft = '<h1>Unsaved code</h1>'
    renderEditor(sandbox)
    const html = container.querySelector<HTMLTextAreaElement>('[aria-label="HTML code"]')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(html, draft)
      html.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const runButton = container.querySelector<HTMLButtonElement>('button[title="Run code"]')!
    act(() => {
      runButton.click()
      html.focus()
    })
    const frame = container.querySelector('iframe')!
    const source = frame.getAttribute('src')
    expect(container.querySelector('[data-preview]')?.textContent).toContain('JS characters: 5')

    await act(() => changeLanguage('pt-PT'))

    expect(container.querySelector('[aria-label="Código HTML"]')).toBe(html)
    expect(document.activeElement).toBe(html)
    expect(html.value).toBe(draft)
    expect(container.querySelector<HTMLTextAreaElement>('[aria-label="Código JavaScript"]')?.value).toBe(sandbox.js)
    expect(container.querySelector('iframe')).toBe(frame)
    expect(frame.title).toBe('Pré-visualização do ambiente isolado de aplicações Web')
    expect(frame.getAttribute('src')).toBe(source)
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(container.querySelector('[data-preview]')?.textContent).toContain('Caracteres de JavaScript: 5')

    act(() => runButton.click())
    expect(container.querySelector('iframe')?.getAttribute('src')).toMatch(/^\/sandbox\.html\?lang=pt-PT#[a-f0-9]{32}$/)
  })

  it('relocalizes attributed runner diagnostics and leaves authored logs intact', async () => {
    renderEditor({ ...createWebSandboxStarter(), activePane: 'js' }, 'js')
    act(() => container.querySelector<HTMLButtonElement>('button[title="Run code"]')!.click())
    const frame = container.querySelector('iframe')!
    const post = (payload: { message: string; code?: string; truncated?: boolean }, source = frame.contentWindow) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          source,
          data: { channel: SANDBOX_CONSOLE_CHANNEL, level: 'error', ...payload },
        }),
      )

    act(() => {
      post({ message: 'Sandbox worker failed.', code: 'worker-failed' })
      post({ message: 'Sandbox worker failed.' })
      post({ message: `Author output${SANDBOX_CONSOLE_TRUNCATION_SUFFIX}`, truncated: true })
      post({ message: 'Unrelated frame output' }, window)
    })

    await act(() => changeLanguage('pt-PT'))

    expect(container.querySelector('iframe')).toBe(frame)
    expect(frame.title).toBe('Executor do ambiente isolado de JavaScript')
    expect(container.textContent).toContain('O processo do ambiente isolado falhou.')
    expect(container.textContent).toContain('Sandbox worker failed.')
    expect(container.textContent).toContain('Author output\n… [truncado]')
    expect(container.textContent).not.toContain('Unrelated frame output')
  })
})
