import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { addToast, toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { LocalizedToastContainer } from './LocalizedToastContainer'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the dismiss button on an existing toast when the interface language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  const root = createRoot(host)
  document.body.appendChild(host)
  jest.useFakeTimers()

  try {
    act(() => {
      addToast({ id: 'dismiss-test', type: ToastType.Regular, message: 'Test notification', autoClose: false })
      root.render(<LocalizedToastContainer />)
    })
    const dismiss = host.querySelector<HTMLButtonElement>('[aria-label="Dismiss notification"]')
    expect(dismiss).not.toBeNull()

    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('[aria-label="Dispensar notificação"]')).toBe(dismiss)

    act(() => {
      dismiss!.click()
      jest.runOnlyPendingTimers()
    })
    expect(host.querySelector('button')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
    toastStore.set([])
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
