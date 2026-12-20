/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Webhooks from './Webhooks'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

it('relabels selected events and the secret panel without changing their protocol values', async () => {
  await changeLanguage('en-US')
  const createdAt = '2026-07-14T20:00:00Z'
  const createWebhook = jest.fn().mockResolvedValue({ status: 200, data: { secret: 'example-signing-secret' } })
  const listWebhooks = jest.fn().mockResolvedValue({
    status: 200,
    data: {
      availableEvents: ['item.created', 'test.unknownEvent'],
      webhooks: [
        {
          uuid: 'hook-1',
          userUuid: null,
          targetUrl: 'https://user:password@receiver.example.test/private-path?token=hidden-token',
          events: ['item.created', 'test.unknownEvent'],
          enabled: true,
          createdAt,
        },
      ],
    },
  })
  const deleteWebhook = jest.fn().mockResolvedValue({ status: 200, data: {} })
  const application = {
    legacyApi: { createWebhook, listWebhooks, deleteWebhook },
    featuresController: { isAdminUser: () => true },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

  try {
    await act(async () => root.render(<Webhooks application={application} />))
    const table = container.querySelector('table')!
    expect(table.textContent).toContain('https://receiver.example.test')
    expect(table.outerHTML).not.toMatch(/password|private-path|hidden-token/)
    expect(container.querySelector('[aria-label="Target URL"]')).toBeNull()
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
    const filter = async (value: string) =>
      act(async () => {
        setValue.call(search, value)
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await filter('private-path')
    expect(container.querySelector('table')).toBeNull()
    await filter('receiver item.created')
    expect(container.querySelector('table')).toBeTruthy()
    await act(async () => button('Create a webhook').click())
    expect(container.querySelector('table')).toBeNull()
    const url = container.querySelector<HTMLInputElement>('[aria-label="Target URL"]')!
    const createdEvent = container.querySelector<HTMLInputElement>('[name="webhook-event-item.created"]')!
    const unknownEvent = container.querySelector<HTMLInputElement>('[name="webhook-event-test.unknownEvent"]')!
    const global = container.querySelector<HTMLInputElement>('[aria-label="Global (all users)"]')!
    expect(container.textContent).toContain('A note or other item was created')

    await act(async () => {
      setValue.call(url, 'https://receiver.example.test/new')
      url.dispatchEvent(new Event('input', { bubbles: true }))
      global.click()
    })
    await act(async () => changeLanguage('pt-PT'))
    expect(url.getAttribute('aria-label')).toBe('URL de destino')
    expect(url.value).toBe('https://receiver.example.test/new')
    expect(global.checked).toBe(true)
    expect(container.textContent).toContain('Foi criada uma nota ou outro elemento')
    expect(container.textContent).toContain('test.unknownEvent')
    expect(listWebhooks).toHaveBeenCalledTimes(1)

    await act(async () => button('Criar').click())
    expect(toastStore.get().at(-1)).toMatchObject({ type: ToastType.Error, message: 'Selecione pelo menos um evento.' })
    expect(createWebhook).not.toHaveBeenCalled()

    await act(async () => {
      createdEvent.click()
      unknownEvent.click()
    })
    await act(async () => button('Criar').click())
    expect(createWebhook).toHaveBeenCalledWith({
      targetUrl: 'https://receiver.example.test/new',
      events: ['item.created', 'test.unknownEvent'],
      global: true,
    })
    expect(container.textContent).toContain('Copie agora o segredo de assinatura do webhook')
    const code = [...container.querySelectorAll('code')]
    expect(code.map((node) => node.textContent)).toEqual(['X-SRN-Signature', 'example-signing-secret'])

    await act(async () => changeLanguage('ru'))
    expect(container.textContent).toContain('Скопируйте секрет подписи вебхука')
    expect(code.at(-1)?.textContent).toBe('example-signing-secret')
    await act(async () => changeLanguage('en-US'))
    await act(async () => button('Done').click())
    expect(container.innerHTML).not.toContain('example-signing-secret')
    expect(container.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('receiver item.created')
    await act(async () => button('Manage').click())
    expect(container.querySelector('table')).toBeNull()
    expect(container.textContent).toContain('receiver.example.test/private-path')
    expect(container.innerHTML).not.toContain('example-signing-secret')
    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain(new Date(createdAt).toLocaleString('pt-PT'))
    await act(async () => changeLanguage('ru'))
    await act(async () => button('Удалить').click())
    const dialog = document.querySelector('.sk-modal')
    expect(dialog?.textContent).toContain('Удалить этот вебхук? Отправка событий по этому URL прекратится сразу.')
    expect(dialog?.textContent).toContain('Удаление вебхука')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    const confirm = dialog?.querySelector<HTMLButtonElement>('#button-1')
    expect(confirm?.textContent?.trim()).toBe('Eliminar')
    expect(deleteWebhook).not.toHaveBeenCalled()
    listWebhooks.mockResolvedValueOnce({ status: 200, data: { webhooks: [] } })
    await act(async () => confirm?.click())
    expect(deleteWebhook).toHaveBeenCalledWith('hook-1')
    expect(container.textContent).not.toContain('private-path')
    expect(container.querySelector('[role="status"]')).toBeTruthy()
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
  }
})

it('keeps personal webhooks user-scoped and clears the one-time secret on Back', async () => {
  await changeLanguage('en-US')
  const createWebhook = jest.fn().mockResolvedValue({ status: 200, data: { secret: 'personal-secret' } })
  const application = {
    legacyApi: {
      createWebhook,
      listWebhooks: async () => ({ status: 200, data: { webhooks: [] } }),
    },
    featuresController: { isAdminUser: () => false },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = async (label: string) =>
    act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent?.trim().endsWith(label))!
        .click()
    })

  try {
    await act(async () => root.render(<Webhooks application={application} />))
    expect(container.textContent).toContain('You have no webhooks.')
    await click('Create a webhook')
    expect(container.textContent).not.toContain('Global (all users)')
    const url = container.querySelector<HTMLInputElement>('[aria-label="Target URL"]')!
    const targetUrl = 'https://receiver.example.test/personal'
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(url, targetUrl)
      url.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('[name="webhook-event-item.updated"]')!.click()
    })
    await click('Create')
    expect(createWebhook).toHaveBeenCalledWith({ targetUrl, events: ['item.updated'], global: undefined })
    expect(container.textContent).toContain('personal-secret')
    await click('Back')
    expect(container.innerHTML).not.toContain('personal-secret')
    await click('Create a webhook')
    expect(container.innerHTML).not.toContain('personal-secret')
    expect(container.querySelector<HTMLInputElement>('[aria-label="Target URL"]')?.value).toBe('')
    expect(container.querySelector<HTMLInputElement>('[name="webhook-event-item.updated"]')?.checked).toBe(false)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
  }
})
