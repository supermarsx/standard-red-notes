/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

import Email from './Email'

jest.mock('@/Components/Dropdown/Dropdown', () => ({
  __esModule: true,
  default: ({
    label,
    items,
    value,
    onChange,
  }: {
    label: string
    items: { value: string; label: string }[]
    value: string
    onChange: (value: string) => void
  }) =>
    createElement(
      'select',
      {
        'aria-label': label,
        value,
        onChange: (event: React.ChangeEvent<HTMLSelectElement>) => onChange(event.target.value),
      },
      items.map((item) => createElement('option', { key: item.value, value: item.value }, item.label)),
    ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('lets the account choose an email language independently of the sign-in alert entitlement', async () => {
  initializeI18n()
  const updateSetting = jest.fn().mockResolvedValue(undefined)
  const getRawSettingValue = jest.fn().mockReturnValue('fr')
  const application = {
    features: { getFeatureStatus: () => undefined },
    sessions: { getUser: () => ({}) },
    settings: {
      listSettings: async () => ({
        getRawSettingValue,
        getSettingValue: (_key: unknown, fallback: unknown) => fallback,
      }),
      updateSetting,
    },
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await changeLanguage('pt-PT')
    await act(async () => root.render(createElement(Email, { application: application as never })))
    const dropdown = container.querySelector('select')!
    expect(dropdown.getAttribute('aria-label')).toBe('Idioma dos e-mails da conta')
    expect(dropdown.value).toBe('fr')
    expect(getRawSettingValue).toHaveBeenCalledWith('ACCOUNT_EMAIL_LOCALE', 'en-US')

    await act(async () => {
      dropdown.value = 'ja'
      dropdown.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(updateSetting).toHaveBeenCalledWith({ value: 'ACCOUNT_EMAIL_LOCALE' }, 'ja', false)
    expect(dropdown.value).toBe('ja')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
