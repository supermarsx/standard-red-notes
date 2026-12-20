/**
 * @jest-environment jsdom
 *
 * VANISH GUARD for "Change case" in the Paragraph group (task t101).
 *
 * It was declared in the group's `buttons`, had a working renderer, and appeared
 * in the Customize Toolbar dialog as a button you could show or hide — but it was
 * missing from that group's explicit `layout`, and a group with a `layout`
 * renders only the ids that layout names. So it rendered nowhere, and the setting
 * offering to hide it was a setting about nothing.
 *
 * The config-level invariant ("every declared button appears in its own group's
 * layout") is now checked for EVERY group in ToolbarConfig.spec.ts. This file is
 * the other half: proof that the fix reaches the DOM, because a green config
 * assertion is not evidence that a button renders — that is the exact gap this
 * toolbar has fallen through twice before.
 */
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { LocalPrefDefaults, PrefDefaults, PrefKey } from '@standardrednotes/snjs'
import { BlocksEditorComposer } from '../../BlocksEditorComposer'
import ToolbarPlugin from './ToolbarPlugin'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { MAX_FONT_SIZE } from './FontSize'

// Desktop layout; `alwaysShowToolbar` (below) then docks the full ribbon.
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))
jest.mock('@/Hooks/useLifecycleAnimation', () => {
  const setElement = () => undefined
  return { useLifecycleAnimation: ({ open }: { open: boolean }) => [open, setElement] }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
/**
 * Mounting the real 5000-line ToolbarPlugin in jsdom costs several seconds per
 * test, and under a full parallel `yarn test` run it crossed jest's 5s default and
 * failed as a TIMEOUT rather than an assertion — a flake that reads exactly like a
 * broken toolbar. Six specs in this directory mount it, so the cause is shared and
 * the timeout is raised in all of them (precedent: the Collaboration integration
 * specs). This is headroom for a slow mount, not a wait for anything async.
 */
jest.setTimeout(30000)

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const fakeApp = {
  getPreference: (key: string, fallback: unknown) => {
    if (key === PrefKey.AlwaysShowSuperToolbar) {
      return true
    }
    return PrefDefaults[key as PrefKey] ?? fallback
  },
  preferences: {
    getLocalValue: (key: string, fallback: unknown) => LocalPrefDefaults[key as never] ?? fallback,
    setLocalValue: () => undefined,
  },
  addEventObserver: () => () => undefined,
  addAndroidBackHandlerEventListener: () => () => undefined,
  setAndroidBackHandlerFallbackListener: () => undefined,
  addNativeMobileEventListener: () => () => undefined,
  isAuthorizedToRenderItem: () => true,
  vaultLocks: { addEventObserver: () => () => undefined },
  items: { streamItems: () => () => undefined, addObserver: () => () => undefined },
  keyboardService: { addCommandHandler: () => () => undefined },
} as never

let container: HTMLElement
let root: Root

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

const mount = async () => {
  await act(async () => {
    root.render(
      <ApplicationProvider application={fakeApp}>
        <AndroidBackHandlerProvider application={fakeApp}>
          <BlocksEditorComposer initialValue={undefined}>
            <ToolbarPlugin />
          </BlocksEditorComposer>
        </AndroidBackHandlerProvider>
      </ApplicationProvider>,
    )
    await Promise.resolve()
  })
}

const paragraphGroup = () => container.querySelector('[role="group"][aria-label="Paragraph & lists"]')

/** Change case is icon-less: it renders the glyph "aA" plus a chevron. */
const changeCaseButton = () =>
  Array.from(paragraphGroup()?.querySelectorAll('button') ?? []).find((button) => button.textContent?.includes('aA'))

it('accepts localized font size digits and keeps the draft when the language changes', async () => {
  initializeI18n()
  await changeLanguage('ar')
  await mount()
  try {
    const input = container.querySelector<HTMLInputElement>('input[aria-label="حجم الخط"]')!
    const numbers = new Intl.NumberFormat('ar')
    expect(input.value).toBe(numbers.format(16))
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      input.focus()
      setValue.call(input, '٩٩٩')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(input.value).toBe(numbers.format(999))

    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('input[aria-label="Font size"]')).toBe(input)
    expect(input.value).toBe('999')
    expect(document.activeElement).toBe(input)
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(input.value).toBe(String(MAX_FONT_SIZE))
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('translates names in the open text and highlight palettes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  await mount()
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  try {
    act(() => button('Text color').click())
    expect(button('Text color Red')?.textContent).toBe('Red')
    await act(() => changeLanguage('pt-PT'))
    expect(button('Cor do texto Vermelho')?.textContent).toBe('Vermelho')
    expect(button('Cor do texto Ciano')?.textContent).toBe('Ciano')
    act(() => button('Cor de destaque').click())
    expect(button('Cor de destaque Vermelho')).not.toBeNull()
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('translates the action to remove a text outline while its menu is open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  await mount()
  const outline = container.querySelector<HTMLButtonElement>('button[aria-label="Outline (text stroke)"]')!
  const hasAction = (label: string) =>
    Array.from(container.querySelectorAll('button')).some((button) => button.textContent?.trim() === label)
  try {
    act(() => outline.click())
    expect(hasAction('Remove')).toBe(true)
    await act(() => changeLanguage('pt-PT'))
    expect(hasAction('Remover')).toBe(true)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('updates the clipboard options and toolbar button labels while the paste menu is open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  await mount()
  const pasteOptions = container.querySelector<HTMLButtonElement>('button[aria-label="More paste options"]')!
  try {
    act(() => pasteOptions.click())
    const menu = container.querySelector('[aria-label="Paste options"]')
    expect(menu?.textContent).toContain('Paste as image')
    await act(() => changeLanguage('ko'))
    expect(pasteOptions.getAttribute('aria-label')).toBe('붙여넣기 옵션 더 보기')
    expect(container.querySelector('[aria-label="붙여넣기 옵션"]')).toBe(menu)
    expect(menu?.textContent).toContain('이미지로 붙여넣기')
    expect(menu?.textContent).toContain('숨겨진 문자를 제거하고 붙여넣기')
    expect(container.querySelector('button[aria-label="잘라내기 옵션 더 보기"]')).not.toBeNull()
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('localizes paragraph indentation and shading colors while the layout menu is open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  await mount()
  const layout = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-labelledby]')).find((button) =>
    document.getElementById(button.getAttribute('aria-labelledby')!)?.textContent?.startsWith('Paragraph layout'),
  )
  try {
    expect(layout).toBeDefined()
    act(() => layout!.click())
    const yellow = container.querySelector('button[aria-label="Text shading Yellow"]')
    expect(yellow).not.toBeNull()
    await act(() => changeLanguage('zh-CN'))
    expect(container.querySelector('button[aria-label="文本底纹：黄色"]')).toBe(yellow)
    expect(container.textContent).toContain('增大左侧缩进')
    expect(container.textContent).toContain('减小右侧缩进')
    expect(container.textContent).toContain('取消首行缩进')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('translates the open sort dialog title without resetting its selected separator', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  await mount()
  const sortButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-labelledby]')).find(
    (button) => document.getElementById(button.getAttribute('aria-labelledby')!)?.textContent === 'Sort & dedupe lines',
  )
  try {
    expect(sortButton).toBeDefined()
    act(() => sortButton!.click())
    const sortAction = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
      item.textContent?.startsWith('Multi-key sort'),
    )
    expect(sortAction).toBeDefined()
    await act(async () => sortAction!.click())
    const dialog = document.querySelector('[role="dialog"][aria-labelledby]')!
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)
    const separator = dialog.querySelector('select')!
    expect(title?.textContent).toBe('Sort lines')
    act(() => {
      separator.value = 'tab'
      separator.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => changeLanguage('ko'))
    expect(title?.textContent).toBe('줄 정렬')
    expect(dialog.querySelector('select')).toBe(separator)
    expect(separator.value).toBe('tab')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

describe('the Paragraph group renders Change case', () => {
  it('renders the Paragraph group at all', async () => {
    await mount()
    expect(paragraphGroup()).not.toBeNull()
  })

  it('puts a Change case control in it', async () => {
    await mount()
    expect(changeCaseButton()).toBeDefined()
  })

  it('renders it as a reachable toolbar item, not inert markup', async () => {
    await mount()
    const button = changeCaseButton()
    expect(button).toBeDefined()
    // Not natively disabled — Change case opens its own menu and is always usable.
    expect(button!.hasAttribute('disabled')).toBe(false)
  })

  it('renders exactly one of it, in that group and nowhere else', async () => {
    await mount()
    const everywhere = Array.from(container.querySelectorAll('button')).filter((button) =>
      button.textContent?.includes('aA'),
    )
    expect(everywhere).toHaveLength(1)
    expect(paragraphGroup()!.contains(everywhere[0])).toBe(true)
  })

  it('bites: the query finds nothing once the control is taken out of the DOM', async () => {
    // A guard that cannot fail is not a guard — before the layout fix this is
    // exactly the state the toolbar was in, and this is what it looks like.
    await mount()
    changeCaseButton()!.remove()
    expect(changeCaseButton()).toBeUndefined()
  })
})
