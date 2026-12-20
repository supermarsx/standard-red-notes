/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { clearSharedServerAccessKey, readSharedServerAccessKey } from '@standardrednotes/snjs'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ServerAccessKey from './ServerAccessKey'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the controls without saving or clearing the draft, then saves and clears in the new language', async () => {
  initializeI18n()
  clearSharedServerAccessKey()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<ServerAccessKey />))
    const input = host.querySelector('input')!
    await act(async () => {
      input.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'example-device-key')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => {
      await changeLanguage('pt-PT')
    })
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('example-device-key')
    expect(input.getAttribute('aria-label')).toBe('Chave para este dispositivo')
    expect(host.querySelector('strong')?.textContent).toBe('chave de acesso ao servidor')
    expect(readSharedServerAccessKey()).toBeUndefined()
    expect(toastStore.get()).toEqual([])

    const buttons = () => Array.from(host.querySelectorAll('button'))
    await act(async () =>
      buttons()
        .find((button) => button.textContent === 'Guardar')
        ?.click(),
    )
    expect(readSharedServerAccessKey()).toBe('example-device-key')
    expect(toastStore.get().at(-1)).toMatchObject({
      type: ToastType.Success,
      message: 'A chave de acesso ao servidor foi guardada neste dispositivo. Será incluída nos novos pedidos.',
    })

    expect(buttons()).toHaveLength(2)
    await act(async () => buttons()[1].click())
    expect(input.value).toBe('')
    expect(readSharedServerAccessKey()).toBeUndefined()
    expect(toastStore.get().at(-1)).toMatchObject({
      type: ToastType.Success,
      message: 'A chave de acesso ao servidor foi removida deste dispositivo.',
    })
  } finally {
    await act(async () => root.unmount())
    host.remove()
    toastStore.set([])
    clearSharedServerAccessKey()
    await changeLanguage('en-US')
  }
})
