/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { EditorNavigationAids } from './EditorNavigationAids'
import * as geometry from './geometry'
import { ScreenNavigationControls } from '../../Layout/ScreenNavigationControls'
import {
  DEFAULT_NOTE_LAYOUT,
  normalizeNoteLayout,
  saveNoteLayout,
  NOTE_LAYOUT_SETTINGS_CHANGED_EVENT,
} from '../../Layout/layoutSettings'

const unregister = jest.fn()
const registerRootListener = jest.fn((_listener: (root: HTMLElement | null) => void) => unregister)
const editor = { registerRootListener }
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [editor] }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  localStorage.clear()
  jest.clearAllMocks()
  registerRootListener.mockReturnValue(unregister)
})

it('does no geometry work while disabled and releases root listeners when switched off', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() =>
      root.render(
        <EditorNavigationAids noteUuid="note">
          <div data-editor-fixture="true">Content</div>
        </EditorNavigationAids>,
      ),
    )
    const originalContent = host.querySelector('[data-editor-fixture]')
    expect(registerRootListener).not.toHaveBeenCalled()
    expect(host.querySelector('.srn-line-gutter')).toBeNull()
    act(() => {
      saveNoteLayout('note', normalizeNoteLayout({ lineNumbers: true }))
      window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
    })
    expect(registerRootListener).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.srn-line-gutter')).not.toBeNull()
    expect(host.querySelector('[data-editor-fixture]')).toBe(originalContent)
    act(() => {
      saveNoteLayout('note', DEFAULT_NOTE_LAYOUT)
      window.dispatchEvent(new Event(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT))
    })
    expect(unregister).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.srn-line-gutter')).toBeNull()
    expect(host.querySelector('[data-editor-fixture]')).toBe(originalContent)
  } finally {
    act(() => root.unmount())
  }
})

it('renders labelled off-by-default Layout controls and sends independent preference patches', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const change = jest.fn()
  try {
    act(() => root.render(<ScreenNavigationControls layout={DEFAULT_NOTE_LAYOUT} onChange={change} />))
    const controls = Array.from(host.querySelectorAll('input'))
    expect(controls.map((control) => [control.closest('label')?.textContent, control.checked])).toEqual([
      ['Line numbers', false],
      ['Minimap', false],
    ])
    act(() => controls[0].click())
    expect(change).toHaveBeenLastCalledWith({ lineNumbers: true })
    act(() => controls[1].click())
    expect(change).toHaveBeenLastCalledWith({ minimap: true })
  } finally {
    act(() => root.unmount())
  }
})

it('relabels the focused minimap and visible line numbers without restarting the editor listener', async () => {
  jest.useFakeTimers()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const canvas = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const NumberFormat = Intl.NumberFormat
  const formatter = jest
    .spyOn(Intl, 'NumberFormat')
    .mockImplementation((locale, options) => new NumberFormat(locale === 'ar' ? 'ar-u-nu-arab' : locale, options))
  const measure = jest
    .spyOn(geometry, 'collectVisualLines')
    .mockReturnValue([{ top: 0, height: 20, left: 0, right: 40 }])
  try {
    saveNoteLayout('note', normalizeNoteLayout({ minimap: true, lineNumbers: true }))
    act(() =>
      root.render(
        <EditorNavigationAids noteUuid="note">
          <div data-editor-content="">Content</div>
        </EditorNavigationAids>,
      ),
    )
    const content = host.querySelector<HTMLElement>('[data-editor-content]')!
    Object.defineProperty(content, 'clientHeight', { value: 80 })
    act(() => registerRootListener.mock.calls[0][0](content))
    await act(() => jest.advanceTimersByTimeAsync(120))
    const lineNumber = host.querySelector('.srn-line-gutter span')
    expect(lineNumber?.textContent).toBe('1')
    const minimap = host.querySelector<HTMLButtonElement>('[aria-label="Document minimap"]')!
    act(() => minimap.focus())

    await act(async () => {
      await changeLanguage('pt-BR')
    })

    expect(host.querySelector('[aria-label="Minimapa do documento"]')).toBe(minimap)
    expect(minimap.getAttribute('aria-description')).toContain('Clique para rolar.')
    await act(() => changeLanguage('ar'))
    expect(host.querySelector('.srn-line-gutter span')).toBe(lineNumber)
    expect(lineNumber?.textContent).toBe('١')
    expect(document.activeElement).toBe(minimap)
    expect(registerRootListener).toHaveBeenCalledTimes(1)
    expect(measure).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    host.remove()
    canvas.mockRestore()
    measure.mockRestore()
    formatter.mockRestore()
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
