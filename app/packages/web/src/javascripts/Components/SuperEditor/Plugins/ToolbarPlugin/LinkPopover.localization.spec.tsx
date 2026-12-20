/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { $createLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  COMMAND_PRIORITY_NORMAL,
  createEditor,
  TextNode,
} from 'lexical'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ElementIds } from '@/Constants/ElementIDs'
import { useElementResize } from '@/Hooks/useElementRect'
import LinkEditor from './LinkEditor'
import LinkViewer from './LinkViewer'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
jest.mock('@/Hooks/useElementRect', () => ({ useElementResize: jest.fn() }))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const originalUrl = 'https://example.com/original'
let tile: HTMLDivElement
let root: Root
let editor: ReturnType<typeof createEditor>
let linkNode: LinkNode
let linkTextNode: TextNode

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  tile = document.createElement('div')
  tile.id = ElementIds.SuperEditor
  const editorRoot = tile.appendChild(document.createElement('div'))
  const reactRoot = tile.appendChild(document.createElement('div'))
  document.body.appendChild(tile)
  root = createRoot(reactRoot)
  editor = createEditor({
    nodes: [LinkNode],
    onError: (error) => {
      throw error
    },
  })
  editor.setRootElement(editorRoot)
  editor.update(
    () => {
      linkNode = $createLinkNode(originalUrl)
      linkTextNode = $createTextNode('Original text')
      $getRoot().append($createParagraphNode().append(linkNode.append(linkTextNode)))
    },
    { discrete: true },
  )
})

afterEach(async () => {
  act(() => root.unmount())
  editor.setRootElement(null)
  tile.remove()
  toastStore.set([])
  jest.clearAllMocks()
  await changeLanguage('en-US')
})

it('updates field labels without changing a draft or submitting it', async () => {
  const onClose = jest.fn()
  const toggle = jest.fn(() => true)
  editor.registerCommand(TOGGLE_LINK_COMMAND, toggle, COMMAND_PRIORITY_NORMAL)
  act(() =>
    root.render(
      <LinkEditor
        editor={editor}
        isMobile
        linkNode={linkNode}
        linkTextNode={linkTextNode}
        setIsEditingLink={onClose}
      />,
    ),
  )
  const address = tile.querySelector<HTMLInputElement>('[aria-label="Link address"]')!
  const text = tile.querySelector<HTMLInputElement>('[aria-label="Link text"]')!
  const newUrl = 'https://example.com/%E2%9C%93'
  act(() => {
    address.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(address, newUrl)
    address.dispatchEvent(new Event('input', { bubbles: true }))
    text.focus()
  })

  await act(() => changeLanguage('pt-PT'))
  await act(async () => {
    jest.mocked(useElementResize).mock.lastCall?.[1]()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  expect(tile.querySelector('[aria-label="Endereço da ligação"]')).toBe(address)
  expect(tile.querySelector('[aria-label="Texto da ligação"]')).toBe(text)
  expect(text.value).toBe('Original text')
  expect(document.activeElement).toBe(text)
  expect(address.value).toBe(newUrl)
  expect(toggle).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()

  const save = [...tile.querySelectorAll('button')].find((button) => button.textContent === 'Guardar')!
  act(() => save.click())
  expect(toggle).toHaveBeenCalledTimes(1)
  expect(toggle).toHaveBeenCalledWith(newUrl, editor)
  expect(onClose).toHaveBeenCalledWith(false)
})

it('keeps copying the same URL and reports completion in the current language', async () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  let finishCopy!: () => void
  const writeText = jest.fn(() => new Promise<void>((resolve) => (finishCopy = resolve)))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  try {
    act(() => root.render(<LinkViewer editor={editor} isMobile linkNode={linkNode} setIsEditingLink={jest.fn()} />))
    const copy = tile.querySelector<HTMLButtonElement>('[aria-label="Copy link"]')!
    act(() => copy.click())
    await act(() => changeLanguage('pt-PT'))
    expect(tile.querySelector('[aria-label="Copiar ligação"]')).toBe(copy)
    expect(tile.querySelector('[aria-label="Editar ligação"]')).not.toBeNull()
    expect(tile.querySelector('[aria-label="Remover ligação"]')).not.toBeNull()
    expect(writeText).toHaveBeenCalledWith(originalUrl)
    await act(() => finishCopy())
    const [toast] = toastStore.get()
    expect(toast).toMatchObject({
      type: ToastType.Success,
      message: 'Copiado para a área de transferência',
    })
    await act(() => changeLanguage('en-US'))
    expect(toastStore.get()).toEqual([expect.objectContaining({ id: toast.id, message: 'Copied to clipboard' })])
  } finally {
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  }
})
