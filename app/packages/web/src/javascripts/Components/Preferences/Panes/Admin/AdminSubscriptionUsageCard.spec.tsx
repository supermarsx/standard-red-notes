/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addToast } from '@standardnotes/toast'
import { confirmDialog } from '@standardnotes/ui-services'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AdminSubscriptionUsageCard from './AdminSubscriptionUsageCard'

jest.mock('@standardnotes/toast', () => ({
  addToast: jest.fn(),
  ToastType: { Error: 'error', Success: 'success' },
}))
jest.mock('@standardnotes/ui-services', () => ({ confirmDialog: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates loaded usage and unpair warnings when the locale changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.mocked(confirmDialog).mockResolvedValue(true)
  const usage = {
    tokens: {
      fiveHour: { usedTokens: 12_300, resetsAt: new Date(Date.now() + 9_030_000).toISOString() },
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

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Utilização das subscrições')
    const tokenCount = new Intl.NumberFormat('pt-PT', { notation: 'compact', maximumFractionDigits: 1 }).format(12_300)
    expect(container.textContent).toContain(`Tokens utilizados: ${tokenCount}`)
    expect(container.textContent).toContain('reinicia em')
    expect(container.textContent).toContain('Utilizado por My profile')
    expect(container.textContent).toContain('My account')
    expect(assistantSubscriptionUsage).toHaveBeenCalledTimes(1)

    const removeButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Desassociar',
    )
    expect(removeButton).toBeDefined()
    await act(async () => removeButton?.click())
    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('Perfis de assistente ou de servidor afetados: 1') }),
    )
    expect(assistantSubscriptionUnpair).toHaveBeenCalledWith(pairing.id, true, undefined)
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Subscrição «my-pairing» desemparelhada.' }),
    )
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
