/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import { DEFAULT_TYPOGRAPHY_PROFILE } from '@standardrednotes/models'
import { useApplication } from '@/Components/ApplicationProvider'
import usePreference from '@/Hooks/usePreference'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { ModalAction } from '@/Components/Modal/Modal'
import TypographyStyleEditorModal from './TypographyStyleEditorModal'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children, title, actions }: { children: React.ReactNode; title: string; actions: ModalAction[] }) => (
    <div role="dialog" aria-label={title}>
      {children}
      {actions.map((action) => (
        <button key={action.type} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
    </div>
  ),
}))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.mocked(usePreference).mockReset()
})

it('writes the drop order through the same synced preference as the arrow controls', async () => {
  const setPreference = jest.fn()
  jest.mocked(useApplication).mockReturnValue({ setPreference } as never)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const previous = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
  const hit = jest.fn()
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit })
  try {
    await act(async () => root.render(<TypographyStyleEditorModal isOpen close={jest.fn()} />))
    await act(async () =>
      [...container.querySelectorAll('button')].find((node) => node.textContent === 'Reorder')?.click(),
    )
    const rows = [...container.querySelectorAll<HTMLElement>('[data-style-order-key]')]
    const keys = rows.map((row) => row.dataset.styleOrderKey)
    expect(rows.length).toBeGreaterThan(3)
    const drag = rows[0].querySelector('button')!
    const capture = jest.fn()
    Object.defineProperty(drag, 'setPointerCapture', { value: capture })
    hit.mockReturnValue(rows[3])
    const fire = (name: string) =>
      drag.dispatchEvent(
        Object.assign(new MouseEvent(name, { bubbles: true, button: 0, clientY: 40 }), { pointerId: 1 }),
      )
    await act(async () => {
      fire('pointerdown')
      fire('pointermove')
      fire('pointerup')
    })
    expect(capture).toHaveBeenCalledWith(1)
    expect(container.querySelector('[role=status]')?.textContent).toBe(`Normal is now in position 4 of ${rows.length}.`)
    expect(setPreference).toHaveBeenCalledWith(PrefKey.BlockStyleGalleryOrder, [
      ...keys.slice(1, 4),
      keys[0],
      ...keys.slice(4),
    ])
    await act(() => changeLanguage('ar'))
    const numbers = new Intl.NumberFormat('ar')
    expect(container.querySelector('[role=status]')?.textContent).toContain(
      `في الموضع ${numbers.format(4)} من ${numbers.format(rows.length)}`,
    )
  } finally {
    await act(async () => root.unmount())
    container.remove()
    if (previous) {
      Object.defineProperty(document, 'elementFromPoint', previous)
    } else {
      Reflect.deleteProperty(document, 'elementFromPoint')
    }
  }
})

it('updates previews, controls and saved-order announcements live while preserving custom names and CSS values', async () => {
  const i18n = initializeI18n()
  const profile = {
    ...DEFAULT_TYPOGRAPHY_PROFILE,
    id: 'my-profile',
    name: 'Default',
    blocks: { paragraph: { fontFamily: 'Georgia, serif', textTransform: 'uppercase' } },
  }
  jest
    .mocked(usePreference)
    .mockImplementation((key) => (key === PrefKey.TypographyProfiles ? [profile] : undefined) as never)
  const setPreference = jest.fn()
  jest.mocked(useApplication).mockReturnValue({ setPreference } as never)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const clickButton = async (label: string) => {
    const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  try {
    await act(async () => root.render(<TypographyStyleEditorModal isOpen close={jest.fn()} profileId={profile.id} />))
    expect(container.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Edit styles — Default')
    await act(() => changeLanguage('ja'))
    expect(container.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('スタイルを編集 — Default')
    expect(container.textContent).toContain('標準の本文')
    expect(container.textContent).toContain('フォントの太さ')
    const family = container.querySelector<HTMLInputElement>('input[placeholder*="Georgia"]')
    expect(family?.value).toBe('Georgia, serif')
    expect(family?.labels?.[0]?.textContent).toBe(i18n.t('editor:fontFamily'))
    expect(family?.placeholder).toBe('例：Georgia, serif · google:Inter')
    expect(container.textContent).toContain(i18n.t('editor:uppercase'))
    await clickButton(i18n.t('notes:colorLabel'))
    const swatch = container.querySelector<HTMLInputElement>('input[type=color]')!
    expect(swatch.getAttribute('aria-label')).toBe(
      i18n.t('editor:styleEditorSwatch', { field: i18n.t('editor:textColor') }),
    )
    const colorText = swatch.parentElement?.querySelector<HTMLInputElement>('input[type=text]')
    expect(colorText?.labels?.[0]?.textContent).toBe(i18n.t('editor:textColor'))
    await clickButton(i18n.t('editor:reorderBlockStyles'))
    const row = container.querySelector('[data-style-order-key="normalSpaced"]')!
    const drag = row.querySelector('button')!
    expect(row.querySelectorAll('button')[1].getAttribute('aria-label')).toContain('標準（段落間隔あり）')
    expect(drag.getAttribute('aria-label')).toBe(i18n.t('editor:dragBlockStyle', { style: '標準（段落間隔あり）' }))
    await act(async () => row.querySelectorAll('button')[1].click())
    expect(container.querySelector('[role=status]')?.textContent).toMatch(
      /「標準（段落間隔あり）」は全\d+項目中1番目になりました。/,
    )
    expect(setPreference).toHaveBeenCalledWith(
      PrefKey.BlockStyleGalleryOrder,
      expect.arrayContaining(['normalSpaced', 'paragraph']),
    )
    await clickButton(i18n.t('common:save'))
    expect(setPreference).toHaveBeenCalledWith(
      PrefKey.TypographyProfiles,
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Default',
          blocks: expect.objectContaining({ paragraph: expect.objectContaining(profile.blocks.paragraph) }),
        }),
      ]),
    )
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
