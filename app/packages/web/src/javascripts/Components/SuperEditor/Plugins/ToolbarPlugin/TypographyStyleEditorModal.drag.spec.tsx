/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PrefKey } from '@standardnotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import TypographyStyleEditorModal from './TypographyStyleEditorModal'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => undefined }))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Dropdown/Dropdown', () => ({ __esModule: true, default: () => null }))
jest.mock('./BlockStyleGallery', () => ({ BlockStylePreview: () => null }))
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
      [...container.querySelectorAll('button')].find((node) => node.textContent === 'reorderBlockStyles')?.click(),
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
    expect(setPreference).toHaveBeenCalledWith(PrefKey.BlockStyleGalleryOrder, [
      ...keys.slice(1, 4),
      keys[0],
      ...keys.slice(4),
    ])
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
