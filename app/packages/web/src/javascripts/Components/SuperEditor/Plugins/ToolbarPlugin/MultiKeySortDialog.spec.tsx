/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import MultiKeySortDialog from './MultiKeySortDialog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the open sort dialog without resetting its selected options', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const onApply = jest.fn()

  try {
    await act(() => root.render(<MultiKeySortDialog onApply={onApply} onClose={jest.fn()} />))
    const separator = host.querySelector('select')!
    expect(host.textContent).toContain('Separate fields by')

    await act(() => {
      separator.value = 'tab'
      separator.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(host.textContent).toContain('Separar campos por')
    expect(host.textContent).toContain('Tabulação')
    expect(separator.value).toBe('tab')
    expect(host.querySelector('[aria-label="Sentido da ordenação"]')).toBeTruthy()
    await act(() => {
      ;[...host.querySelectorAll('button')].find((button) => button.textContent === 'Ordenar')!.click()
    })
    expect(onApply).toHaveBeenCalledWith({
      separator: 'tab',
      keys: [{ field: 0, type: 'text', direction: 'asc' }],
    })
  } finally {
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
