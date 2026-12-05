/**
 * @jest-environment jsdom
 *
 * Render contract for `BlockStyleGalleryBar` after the block-section restack
 * (task t37): the gallery bar is now a PURE full-width squares track — the
 * "Edit styles" pill button moved OUT to the caller's first-line button row, so
 * it must no longer appear inside this component. jsdom has no ResizeObserver
 * and reports a 0px `getBoundingClientRect`, so we install a no-op observer plus
 * a 2000px-wide `getBoundingClientRect` (the width the effect reads on mount) to
 * make every preview square fit inline (no overflow "▾" / Popover), then assert
 * the squares render and the Edit-styles control is absent here. (2000px, not
 * 1000px, so all 16 squares — grown from the 7 new block styles in task t40 —
 * still fit inline at GALLERY_SQUARE_WIDTH=88+gap.)
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { createHeadlessEditor } from '@lexical/headless'
import { $createParagraphNode, $createTextNode, $getRoot, $isElementNode } from 'lexical'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { STYLED_BLOCK_NODE_OVERRIDES } from '../../Lexical/Nodes/StyledBlockNodes'
import { applyTypographyBlockToSelection } from './typographyGallery'
import BlockStyleGalleryBar from '@/Components/SuperEditor/Plugins/ToolbarPlugin/BlockStyleGallery'
import {
  GALLERY_BLOCKS,
  GalleryBlockDescriptor,
  orderGalleryBlocks,
} from '@/Components/SuperEditor/Plugins/ToolbarPlugin/typographyGallery'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// The gallery's overflow toggle renders a (closed) Popover whose subtree reads
// the ApplicationProvider + AndroidBackHandler contexts (they throw when
// absent); the very first render happens at a 0px track width — before the
// ResizeObserver effect widens it — so that Popover mounts at least once. Wrap
// every mount in both contexts, backed by a minimal fake app (same pattern as
// NoteTabBar.spec).
const fakeApp = {
  addAndroidBackHandlerEventListener: () => () => undefined,
  setAndroidBackHandlerFallbackListener: () => undefined,
  addNativeMobileEventListener: () => () => undefined,
} as never

// A real ResizeObserver.observe fires asynchronously, so the effect's initial
// width comes from getBoundingClientRect; mirror that here (no-op observer +
// stubbed width) rather than firing the callback synchronously.
class MockResizeObserver {
  constructor(_cb: ResizeObserverCallback) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let container: HTMLElement
let root: Root
let originalGetBoundingClientRect: typeof Element.prototype.getBoundingClientRect

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  // jsdom has no matchMedia; the (closed) overflow Popover's useMediaQuery needs it.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  originalGetBoundingClientRect = Element.prototype.getBoundingClientRect
  Element.prototype.getBoundingClientRect = function () {
    return {
      width: 2000,
      height: 40,
      top: 0,
      left: 0,
      right: 2000,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect
  }
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  Element.prototype.getBoundingClientRect = originalGetBoundingClientRect
})

const render = (
  extraProps: {
    activeBlockType?: string
    activeBlockStyle?: string
    blocks?: GalleryBlockDescriptor[]
    onApplyBlock?: (descriptor: GalleryBlockDescriptor) => void
  } = {},
) => {
  act(() => {
    root.render(
      createElement(ApplicationProvider, {
        application: fakeApp,
        children: createElement(AndroidBackHandlerProvider, {
          application: fakeApp,
          children: createElement(BlockStyleGalleryBar, {
            profile: null,
            onApplyBlock: () => undefined,
            ...extraProps,
          }),
        }),
      }),
    )
  })
}

it('updates an open overflow palette in place, returns keyboard focus on Escape, and applies the original style', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const wideRect = Element.prototype.getBoundingClientRect
  Element.prototype.getBoundingClientRect = function () {
    return { ...wideRect.call(this), width: 120, right: 120 }
  }
  const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value: () => ({ finished: Promise.resolve(), cancel: () => undefined }),
  })
  const onApplyBlock = jest.fn()
  try {
    render({ activeBlockType: 'h1', onApplyBlock })
    const overflow = container.querySelector<HTMLButtonElement>('button[aria-expanded]')!
    const visibleCount = overflow.textContent?.trim()
    expect(overflow.getAttribute('aria-label')).toBe(`More block styles (${visibleCount})`)
    await act(async () => overflow.click())
    expect(overflow.getAttribute('aria-expanded')).toBe('true')
    await act(() => changeLanguage('ja'))
    expect(overflow.getAttribute('aria-label')).toBe(`その他のブロックスタイル（${visibleCount} 件）`)
    expect(container.querySelector('button[aria-pressed=true]')?.getAttribute('aria-label')).toBe(
      i18n.t('editor:contextHeadingNumber', { level: 1 }),
    )
    const getSquare = () => document.querySelector<HTMLButtonElement>('[data-popover] button[title="強い強調"]')!
    expect(getSquare()?.textContent).toContain('強く強調したテキスト')
    await act(async () => {
      getSquare().focus()
      getSquare().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(overflow.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(overflow)
    await act(async () => overflow.click())
    await act(async () => getSquare().click())
    expect(overflow.getAttribute('aria-expanded')).toBe('false')
    expect(onApplyBlock).toHaveBeenCalledTimes(1)
    expect(onApplyBlock.mock.calls[0][0]).toBe(GALLERY_BLOCKS.find(({ key }) => key === 'strong'))
    render({ activeBlockType: 'h6' })
    expect(container.textContent).toContain(i18n.t('editor:none'))
  } finally {
    await act(() => changeLanguage('en-US'))
    if (originalAnimate) {
      Object.defineProperty(Element.prototype, 'animate', originalAnimate)
    } else {
      Reflect.deleteProperty(Element.prototype, 'animate')
    }
  }
})

describe('BlockStyleGalleryBar (post-restack)', () => {
  it('applies the complete chosen style through an actual gallery click', async () => {
    const editor = createHeadlessEditor({
      nodes: [HeadingNode, QuoteNode, ...STYLED_BLOCK_NODE_OVERRIDES],
      onError: (error) => {
        throw error
      },
    })
    editor.update(
      () => {
        const text = $createTextNode('Original text').setFormat('italic').setStyle('font-size: 40px;')
        $getRoot().append($createParagraphNode().append(text).setStyle('color: red; font-style: italic;'))
        text.select(3, 3)
      },
      { discrete: true },
    )
    render({ onApplyBlock: (descriptor) => applyTypographyBlockToSelection(editor, descriptor, null) })
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Strong"]')!.click())
    editor.update(() => undefined, { discrete: true })
    editor.getEditorState().read(() => {
      const block = $getRoot().getFirstChild()
      expect($isElementNode(block) && block.getStyle()).toBe('font-weight: 700')
      expect(
        $isElementNode(block) &&
          block.getAllTextNodes().every((text) => text.getFormat() === 0 && text.getStyle() === ''),
      ).toBe(true)
    })
  })
  it('renders every block-style preview square inline when the track is wide', () => {
    render()
    // Each square is a <button> titled with its block label; a wide track fits
    // them all inline (no overflow toggle).
    const squareButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      GALLERY_BLOCKS.some((d) => b.getAttribute('title') === d.label),
    )
    expect(squareButtons.length).toBe(GALLERY_BLOCKS.length)
    expect(container.textContent).toContain('Heading 1')
    expect(container.textContent).toContain('Checklist')
  })

  it('no longer renders an "Edit styles" control (it moved to the caller\'s first line)', () => {
    render()
    expect(container.textContent).not.toContain('Edit styles')
    const editStyles = Array.from(container.querySelectorAll('button')).filter((b) =>
      (b.getAttribute('title') ?? '').startsWith('Edit styles'),
    )
    expect(editStyles.length).toBe(0)
  })

  it('exposes a single full-width track (w-full) as the measured root', () => {
    render()
    const rootEl = container.firstElementChild as HTMLElement
    expect(rootEl).not.toBeNull()
    expect(rootEl.className).toContain('w-full')
  })

  it('wraps each preview in a fit-scaling layer (transform: scale) so oversized samples stay visible', () => {
    render()
    const scaled = Array.from(container.querySelectorAll('div')).filter((d) =>
      (d.getAttribute('style') ?? '').includes('scale('),
    )
    // Each inline square has one scaling wrapper.
    expect(scaled.length).toBe(GALLERY_BLOCKS.length)
  })

  it('renders the new default order: first square is Normal, second is Normal (spaced)', () => {
    render()
    const squareButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      GALLERY_BLOCKS.some((d) => b.getAttribute('title') === d.label),
    )
    expect(squareButtons[0]?.getAttribute('title')).toBe('Normal')
    expect(squareButtons[1]?.getAttribute('title')).toBe('Normal (spaced)')
  })

  it('honours an injected block order: a reordered `blocks` prop renders Code first', () => {
    render({ blocks: orderGalleryBlocks(['code']) })
    const squareButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      GALLERY_BLOCKS.some((d) => b.getAttribute('title') === d.label),
    )
    expect(squareButtons[0]?.getAttribute('title')).toBe('Code')
    // The injected order is still the complete set (merge appends the rest).
    expect(squareButtons.length).toBe(GALLERY_BLOCKS.length)
  })

  it('marks the square matching the active block type as pressed (and only that one)', () => {
    render({ activeBlockType: 'h1' })
    const squareButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      GALLERY_BLOCKS.some((d) => b.getAttribute('title') === d.label),
    )
    const heading1 = squareButtons.find((b) => b.getAttribute('title') === 'Heading 1')
    expect(heading1?.getAttribute('aria-pressed')).toBe('true')
    // After dedup there is exactly ONE "Heading 1" (the leading slot); the track no
    // longer contains it. Every other titled square is not pressed.
    for (const button of squareButtons) {
      if (button.getAttribute('title') !== 'Heading 1') {
        expect(button.getAttribute('aria-pressed')).toBe('false')
      }
    }
  })
})

describe('BlockStyleGalleryBar leading "current style" indicator', () => {
  // Titled preview-square buttons in DOM order. The persistent leading indicator
  // is the sole copy of the active style; the track holds only the non-active ones.
  const titledSquares = () =>
    Array.from(container.querySelectorAll('button')).filter((b) =>
      GALLERY_BLOCKS.some((d) => b.getAttribute('title') === d.label),
    )

  it('renders the active style up front ONCE (leading slot only, not duplicated in the track)', () => {
    render({ activeBlockType: 'h1' })
    const squares = titledSquares()
    // The very first titled square is the active "Heading 1", pressed.
    expect(squares[0]?.getAttribute('title')).toBe('Heading 1')
    expect(squares[0]?.getAttribute('aria-pressed')).toBe('true')
    // Dedup: the active style shows ONLY in the leading slot — its in-track copy is removed.
    expect(squares.filter((b) => b.getAttribute('title') === 'Heading 1').length).toBe(1)
    // The leading slot is the sole active square; every other titled square is unpressed.
    for (const b of squares.slice(1)) {
      expect(b.getAttribute('aria-pressed')).toBe('false')
    }
    // Total titled = leading + (palette − the one deduped active) = GALLERY_BLOCKS.length.
    expect(squares.length).toBe(GALLERY_BLOCKS.length)
  })

  it('tracks the active type live: re-rendering with a new active type updates the leading square', () => {
    render({ activeBlockType: 'h1' })
    expect(titledSquares()[0]?.getAttribute('title')).toBe('Heading 1')
    // Same root, new active block type → the leading square follows the selection.
    render({ activeBlockType: 'quote' })
    const squares = titledSquares()
    expect(squares[0]?.getAttribute('title')).toBe('Quote')
    expect(squares[0]?.getAttribute('aria-pressed')).toBe('true')
    // Quote is now deduped from the track → it appears once (leading only); the
    // previously-active Heading 1 returns to the track exactly once.
    expect(squares.filter((b) => b.getAttribute('title') === 'Heading 1').length).toBe(1)
    expect(squares.filter((b) => b.getAttribute('title') === 'Quote').length).toBe(1)
  })

  it('shows a neutral "None" placeholder (no titled duplicate) when the active block has no gallery match', () => {
    render({ activeBlockType: 'h6' })
    // h6 → resolveActiveGalleryKey null → leading slot is the placeholder.
    expect(container.textContent).toContain('None')
    // The placeholder is NOT a titled descriptor button, so the titled-square count
    // stays exactly the palette size (no leading duplicate).
    expect(titledSquares().length).toBe(GALLERY_BLOCKS.length)
    // No square is pressed (nothing in the palette matches h6).
    for (const b of titledSquares()) {
      expect(b.getAttribute('aria-pressed')).toBe('false')
    }
  })
})
