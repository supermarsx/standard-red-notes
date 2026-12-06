/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ImageResizer from './ImageResizer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the physical resize corners while an image drag continues', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const image = document.createElement('div')
  jest.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 180, 120))
  const targetRef = { current: image }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const onResize = jest.fn()
  const onResizeEnd = jest.fn()

  try {
    act(() => root.render(<ImageResizer active targetRef={targetRef} onResize={onResize} onResizeEnd={onResizeEnd} />))
    const corners = Array.from(container.querySelectorAll('[aria-label]'))
    const names = () => corners.map((corner) => corner.getAttribute('aria-label'))
    expect(names()).toEqual([
      'Resize image from the top left',
      'Resize image from the top right',
      'Resize image from the bottom left',
      'Resize image from the bottom right',
    ])
    act(() => {
      corners[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 180 }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(names()).toEqual([
      'Redimensionar a imagem pelo canto superior esquerdo',
      'Redimensionar a imagem pelo canto superior direito',
      'Redimensionar a imagem pelo canto inferior esquerdo',
      'Redimensionar a imagem pelo canto inferior direito',
    ])
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 210 }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 220 }))
    })
    expect(onResize).toHaveBeenCalledWith(210)
    expect(onResizeEnd).toHaveBeenCalledTimes(1)
    expect(onResizeEnd).toHaveBeenCalledWith(220)
  } finally {
    act(() => {
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 220 }))
      root.unmount()
    })
    container.remove()
    await changeLanguage('en-US')
  }
})
