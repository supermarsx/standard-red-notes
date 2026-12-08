/** @jest-environment jsdom */
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot, type LexicalEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createMusicStaffNode, MusicStaffNode } from './MusicStaffNode'
import { $createTimingDiagramNode, TimingDiagramNode } from './TimingDiagramNode'

jest.mock('abcjs', () => ({
  renderAbc: (target: HTMLElement) => {
    target.replaceChildren(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  },
}))

jest.mock('wavedrom', () => ({
  renderWaveForm: (index: number, _source: object, prefix: string) => {
    document.getElementById(prefix + index)?.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let editor: LexicalEditor

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function CaptureEditor() {
  const [composerEditor] = useLexicalComposerContext()
  useEffect(() => {
    editor = composerEditor
  }, [composerEditor])
  return null
}

async function mount(timingSource: string) {
  await act(async () => {
    root.render(
      <LexicalComposer
        initialConfig={{
          namespace: 'notation-localization',
          nodes: [MusicStaffNode, TimingDiagramNode],
          editorState: () => {
            $getRoot().append($createMusicStaffNode(), $createTimingDiagramNode({ version: 1, source: timingSource }))
          },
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
        <CaptureEditor />
      </LexicalComposer>,
    )
  })
}

it('updates controls and invalid WaveJSON messages while keeping a music draft and rendering intact', async () => {
  await mount('{')
  const music = container.querySelector('[data-music-staff-block]')!
  const timing = container.querySelector('[data-timing-block]')!
  const musicSvg = music.querySelector('svg')
  const storedState = editor.getEditorState().toJSON()
  const error = timing.querySelector('[role="status"]')
  expect(musicSvg).not.toBeNull()
  expect(error?.textContent).toContain('invalid JSON')
  expect(timing.querySelector('details code')?.textContent).toBeTruthy()
  expect(timing.querySelector('details')?.open).toBe(false)

  await act(async () => music.querySelector('button')!.click())
  const draft = music.querySelector('textarea')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setValue.call(draft, 'X:1\nK:C\nC D E F')
    draft.dispatchEvent(new Event('input', { bubbles: true }))
  })

  await act(() => changeLanguage('pt-PT'))
  expect(music.querySelector('[aria-label="Notação ABC"]')).toBe(draft)
  expect(music.querySelector('button')?.textContent).toBe('Concluído')
  expect(draft.value).toBe('X:1\nK:C\nC D E F')
  expect(document.activeElement).toBe(draft)
  expect(error?.textContent).toContain('não contém JSON válido')
  expect(timing.querySelector('summary')?.textContent).toBe('Detalhes técnicos')
  expect(music.querySelector('svg')).toBe(musicSvg)
  expect(editor.getEditorState().toJSON()).toEqual(storedState)
})

it('retains the rendered timing diagram and left-to-right source in a right-to-left interface', async () => {
  const source = '{"signal":[{"name":"clk","wave":"p..."}]}'
  await mount(source)
  const timing = container.querySelector('[data-timing-block]')!
  const svg = timing.querySelector('svg')
  expect(svg).not.toBeNull()
  await act(async () => timing.querySelector('button')!.click())
  const draft = timing.querySelector('textarea')!

  await act(() => changeLanguage('ar'))
  expect(document.documentElement.dir).toBe('rtl')
  expect(timing.querySelector('[aria-label="مصدر WaveJSON"]')).toBe(draft)
  expect(draft.dir).toBe('ltr')
  expect(draft.value).toBe(source)
  expect(timing.querySelector('svg')).toBe(svg)
})
