/** @jest-environment jsdom */
import { act, createElement, useEffect } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { $createParagraphNode, $createTextNode, $getRoot, $isTextNode, LexicalEditor } from 'lexical'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { Environment, Platform } from '@standardrednotes/snjs'
import { FORMATTING_COMMANDS, KeyboardModifier, KeyboardService } from '@standardrednotes/ui-services'
import ConfiguredFormattingPlugin from './ConfiguredFormattingPlugin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let editor: LexicalEditor, service: KeyboardService, container: HTMLDivElement, root: Root
function Seed() {
  const [instance] = useLexicalComposerContext()
  useEffect(() => {
    editor = instance
    editor.update(
      () => {
        const text = $createTextNode('Example')
        $getRoot().clear().append($createParagraphNode().append(text))
        text.select(0, 7)
      },
      { discrete: true },
    )
  }, [instance])
  return null
}
beforeEach(async () => {
  localStorage.clear()
  service = new KeyboardService(Platform.LinuxWeb, Environment.Web)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root.render(
      createElement(
        LexicalComposer,
        {
          initialConfig: {
            namespace: 'configured-formatting',
            nodes: [HeadingNode, QuoteNode],
            onError: (e: Error) => {
              throw e
            },
          },
        },
        createElement(RichTextPlugin, {
          contentEditable: createElement(ContentEditable, { 'aria-label': 'note body' }),
          placeholder: null,
          ErrorBoundary: LexicalErrorBoundary,
        }),
        createElement(ConfiguredFormattingPlugin, { keyboardService: service }),
        createElement(Seed),
      ),
    ),
  )
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  service.deinit()
})
const commandKey = (action: string) =>
  FORMATTING_COMMANDS.find((entry) => entry.action === action)!.command.description!
const press = async (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', {
    key,
    code: `Key${key.toUpperCase()}`,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  await act(async () => {
    container.querySelector('[contenteditable]')!.dispatchEvent(event)
  })
  return event
}
const bold = () =>
  editor.getEditorState().read(() => {
    const text = $getRoot().getFirstDescendant()
    return $isTextNode(text) && text.hasFormat('bold')
  })

it('applies a remapped chord once, suppresses its old default, and disables it live', async () => {
  service.setShortcutOverride(commandKey('bold'), { code: 'KeyQ', modifiers: [KeyboardModifier.Ctrl] })
  await press('b')
  expect(bold()).toBe(false)
  const event = await press('q')
  expect(event.defaultPrevented).toBe(true)
  expect(bold()).toBe(true)
  await press('q')
  expect(bold()).toBe(false)
  service.setShortcutOverride(commandKey('bold'), { disabled: true })
  await press('b')
  expect(bold()).toBe(false)
})
it('assigns heading actions and leaves readonly notes and unrelated inputs untouched', async () => {
  service.setShortcutOverride(commandKey('h2'), {
    code: 'KeyH',
    modifiers: [KeyboardModifier.Ctrl, KeyboardModifier.Alt],
  })
  await press('h', { altKey: true })
  expect(container.querySelector('h2')?.textContent).toBe('Example')
  act(() => editor.setEditable(false))
  await press('b')
  expect(bold()).toBe(false)
  const input = document.createElement('input')
  document.body.append(input)
  const event = new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, bubbles: true, cancelable: true })
  input.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  input.remove()
})
