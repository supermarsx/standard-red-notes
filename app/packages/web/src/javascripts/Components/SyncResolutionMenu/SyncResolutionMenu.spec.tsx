import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SyncResolutionMenu from './SyncResolutionMenu'

it('keeps recovery instructions open while translating them and closes with the same button', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const close = jest.fn()

  try {
    await act(() => root.render(<SyncResolutionMenu close={close} />))
    expect(container.textContent).toContain('Download a backup first.')
    const closeButton = container.querySelector('button')
    expect(closeButton?.textContent).toBe('Close')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Descarregue primeiro uma cópia de segurança.')
    expect(closeButton?.textContent).toBe('Fechar')
    await act(() => changeLanguage('ru'))
    expect(container.textContent).toContain('Сначала скачайте резервную копию.')
    expect(closeButton?.textContent).toBe('Закрыть')
    await act(() => closeButton?.click())
    expect(close).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
