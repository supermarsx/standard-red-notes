/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore } from '@standardrednotes/toast'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AdminSubscriptionUsageCard from './AdminSubscriptionUsageCard'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates loaded usage and unpair warnings when the locale changes', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const usage = {
    tokens: {
      fiveHour: { usedTokens: 12_300, resetsAt: new Date(Date.now() + 9_030_000).toISOString() },
      weekly: { usedTokens: 0, resetsAt: new Date(Date.now() + 7 * 86_400_000).toISOString() },
    },
  }
  const pairing = {
    id: 'my-pairing',
    accountLabel: 'My account',
    referencedByProfiles: [{ id: 'profile-1', name: 'My profile' }],
  }
  const assistantSubscriptionUsage = jest.fn().mockResolvedValue({ ok: true, data: usage })
  const assistantSubscriptionUnpair = jest.fn().mockResolvedValue({ ok: true })
  const serverGetJsonRequest = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: { subscriptions: [pairing] } })
    .mockResolvedValueOnce({ ok: true, data: usage })
    .mockResolvedValue({ ok: true, data: { subscriptions: [] } })
  const application = {
    assistantSubscriptionUsage,
    assistantSubscriptionUnpair,
    serverGetJsonRequest,
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<AdminSubscriptionUsageCard application={application} />))
    expect(container.textContent).toContain('Subscription usage')
    expect(container.querySelector('strong')?.textContent).toContain('OpenAI manages its official quota separately')
    expect(container.textContent?.match(/oldest usage leaves the window in/g)).toHaveLength(2)
    const removeButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Unpair')!
    await act(() => removeButton.click())
    const dialog = document.querySelector('.sk-modal')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!

    await act(() => changeLanguage('ar'))
    const format = new Intl.NumberFormat('ar')
    expect(container.textContent).toContain(`آخر ${format.format(5)} ساعات`)
    expect(container.textContent).toContain(`آخر ${format.format(7)} أيام`)
    expect(container.textContent?.match(/يخرج الاستخدام الأقدم من فترة الاحتساب بعد/g)).toHaveLength(2)

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Utilização das subscrições')
    const tokenCount = new Intl.NumberFormat('pt-PT', { notation: 'compact', maximumFractionDigits: 1 }).format(12_300)
    expect(container.textContent).toContain(`Tokens registados: ${tokenCount}`)
    expect(container.textContent).toContain('a utilização mais antiga sai do período de contagem daqui a')
    expect(container.textContent).toContain('Utilizado por My profile')
    expect(container.textContent).toContain('My account')
    expect(assistantSubscriptionUsage).toHaveBeenCalledTimes(1)

    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Perfis de assistente ou de servidor afetados: 1')
    expect(dialog.textContent).toContain(pairing.id)
    expect(confirm.textContent?.trim()).toBe('Desassociar')
    expect(assistantSubscriptionUnpair).not.toHaveBeenCalled()
    await act(async () => confirm.click())
    expect(assistantSubscriptionUnpair).toHaveBeenCalledWith(pairing.id, true, undefined)
    expect(toastStore.get().at(-1)).toMatchObject({ message: 'Subscrição «my-pairing» desemparelhada.' })
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
    await changeLanguage('en-US')
  }
})
