/** @jest-environment jsdom */
import { act, useEffect } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { $createParagraphNode, $createTextNode, $getRoot, LexicalEditor } from 'lexical'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { Platform } from '@standardrednotes/snjs'
import { KeyboardModifier, SUPER_TOGGLE_SEARCH } from '@standardrednotes/ui-services'
import { SearchPlugin } from './SearchPlugin'
import { OPEN_SUPER_SEARCH_COMMAND, OPEN_SUPER_SEARCH_REPLACE_COMMAND } from './searchCommands'

jest.mock('@/Hooks/useLifecycleAnimation', () => {
  const setElement = () => undefined
  return { useLifecycleAnimation: ({ open }: { open: boolean }) => [open, setElement] }
})
jest.mock('@/Components/KeyboardServiceProvider', () => ({
  useKeyboardService: () => ({
    keyboardShortcutForCommand: (command: symbol) => {
      if (command === SUPER_TOGGLE_SEARCH) {
        return { command, key: 'Escape', modifiers: [KeyboardModifier.Shift], platform: Platform.LinuxWeb }
      }
      return undefined
    },
  }),
}))
jest.mock('./SearchHighlightRenderer', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  return {
    canUseCSSHiglights: true,
    SearchHighlightRenderer: React.forwardRef(function Highlights(_props, ref) {
      React.useImperativeHandle(ref, () => ({
        clearHighlights: () => undefined,
        highlightMultipleRanges: () => undefined,
        setActiveHighlight: () => undefined,
      }))
      return React.createElement('div', { 'data-search-highlights': true })
    }),
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let editor: LexicalEditor
let container: HTMLElement
let root: Root
function CaptureEditor() {
  const [current] = useLexicalComposerContext()
  useEffect(() => {
    editor = current
  }, [current])
  return null
}
beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(async () => {
  container = document.createElement('div')
  container.style.transform = 'translateZ(0)'
  container.style.overflow = 'hidden'
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root.render(
      <ApplicationProvider application={{ keyboardService: { addCommandHandlers: () => () => undefined } } as never}>
        <LexicalComposer
          initialConfig={{
            namespace: 'find-panel-layer',
            onError: (error) => {
              throw error
            },
            editorState: () => $getRoot().append($createParagraphNode().append($createTextNode('A searchable note'))),
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <CaptureEditor />
          <SearchPlugin />
        </LexicalComposer>
      </ApplicationProvider>,
    ),
  )
})

it('relocalizes the open Find and Replace panel while preserving the query, focus and regex diagnostics', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)
  })
  const panel = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  const query = panel.querySelector<HTMLInputElement>('input[placeholder="Search"]')!
  const replace = panel.querySelector<HTMLInputElement>('input[placeholder="Replace"]')!
  const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(() => {
    panel.querySelector<HTMLInputElement>('[title="Use regular expression"] input')!.click()
    setNativeValue?.call(query, '[')
    query.dispatchEvent(new Event('input', { bubbles: true }))
    setNativeValue?.call(replace, 'Draft replacement')
    replace.dispatchEvent(new Event('input', { bubbles: true }))
    replace.focus()
  })
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(panel.querySelector('[role="alert"]')?.textContent).toBe('The regular expression is invalid.')
  try {
    await act(() => changeLanguage('pt-PT'))
    expect(panel.getAttribute('aria-label')).toBe('Localizar e substituir na nota')
    expect(panel.querySelector('[role="alert"]')?.textContent).toBe('A expressão regular é inválida.')
    expect(panel.querySelector('summary')?.textContent).toBe('Detalhes da análise')
    expect(panel.querySelector('details code')?.textContent).toContain('[')
    expect(replace.getAttribute('aria-label')).toBe('Substituir por')
    expect(query.value).toBe('[')
    expect(replace.value).toBe('Draft replacement')
    expect(document.activeElement).toBe(replace)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('relabels the shortcut in an open Find toolbar tooltip after a language change', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_COMMAND, undefined)
  })
  const close = document.querySelector<HTMLButtonElement>('[data-super-search-panel] [aria-label="Close"]')!
  expect(close.title).toBe('Close (Shift+Esc)')

  try {
    await act(() => changeLanguage('fr'))
    expect(close.title).toBe('Fermer (Maj+Échap)')
    expect(close.getAttribute('aria-label')).toBe('Fermer')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('relabels the match navigation and replacement key hints in the open panel', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)
  })
  const panel = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button[title]')]
  expect(buttons.map((button) => button.title)).toEqual(
    expect.arrayContaining([
      'Previous match (Shift + Enter)',
      'Next match (Enter)',
      'Replace (Ctrl + Enter)',
      'Replace all (Ctrl + Alt + Enter)',
    ]),
  )

  try {
    await act(() => changeLanguage('de'))
    expect(buttons.map((button) => button.title)).toEqual(
      expect.arrayContaining([
        'Vorheriger Treffer (Umschalt + Eingabe)',
        'Nächster Treffer (Eingabe)',
        'Ersetzen (Strg + Eingabe)',
        'Alle ersetzen (Strg + Alt + Eingabe)',
      ]),
    )
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('opens Find above the editor context and keeps its highlight layer beside the note', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_COMMAND, undefined)
  })
  const panel = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  expect(panel.parentElement).toBe(document.body)
  expect(container.contains(panel)).toBe(false)
  expect(panel.getAttribute('aria-label')).toBe('Find in note')
  expect(document.querySelector('[data-search-highlights]')?.parentElement).toBe(editor.getRootElement()?.parentElement)
  await act(async () => panel.querySelector<HTMLButtonElement>('[title^="Close"]')!.click())
  expect(document.querySelector('[data-super-search-panel]')).toBeNull()
})

it('opens Find in read mode without offering replacement controls', async () => {
  const before = editor.getEditorState().toJSON()
  await act(async () => {
    editor.setEditable(false)
    editor.dispatchCommand(OPEN_SUPER_SEARCH_COMMAND, undefined)
  })
  const panel = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  expect(panel.getAttribute('aria-label')).toBe('Find in note')
  expect(panel.querySelector('input')).not.toBeNull()
  expect(panel.textContent).not.toContain('Replace')
  expect(editor.getEditorState().toJSON()).toEqual(before)
})

it('retires replacement controls immediately when an open panel enters read mode', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)
  })
  expect(document.querySelector('[placeholder="Replace"]')).not.toBeNull()
  await act(async () => {
    editor.setEditable(false)
  })
  expect(document.querySelector('[placeholder="Replace"]')).toBeNull()
  expect(document.querySelector('[data-super-search-panel]')?.getAttribute('aria-label')).toBe('Find in note')
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)
  })
  expect(document.querySelector('[placeholder="Replace"]')).toBeNull()
})

it('keeps the minimized Find bubble in the overlay layer and restores Find and Replace', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_REPLACE_COMMAND, undefined)
  })
  const panel = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  expect(panel.getAttribute('aria-label')).toBe('Find and replace in note')
  await act(async () => panel.querySelector<HTMLButtonElement>('[title^="Minimize"]')!.click())
  const bubble = document.querySelector<HTMLElement>('[data-super-search-panel]')!
  expect(bubble.parentElement).toBe(document.body)
  await act(async () => bubble.querySelector('button')!.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })))
  expect(document.querySelector('[data-super-search-panel]')?.getAttribute('aria-label')).toBe(
    'Find and replace in note',
  )
})

it('moves into and out of the native fullscreen overlay root while Find is open', async () => {
  await act(async () => {
    editor.dispatchCommand(OPEN_SUPER_SEARCH_COMMAND, undefined)
  })
  const descriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenElement')
  try {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: container })
    await act(async () => {
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    expect(document.querySelector('[data-super-search-panel]')?.parentElement).toBe(container)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
    await act(async () => {
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    expect(document.querySelector('[data-super-search-panel]')?.parentElement).toBe(document.body)
  } finally {
    if (descriptor) {
      Object.defineProperty(document, 'fullscreenElement', descriptor)
    } else {
      Reflect.deleteProperty(document, 'fullscreenElement')
    }
  }
})
