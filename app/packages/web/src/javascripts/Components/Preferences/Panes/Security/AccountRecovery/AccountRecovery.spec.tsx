import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { accountRecovery } from '@/Internationalization/Resources/en/accountRecovery'
import AccountRecovery from './AccountRecovery'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

async function enterPassword(input: HTMLInputElement): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'draft password')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(async () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
})

afterEach(async () => {
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
  await act(async () => root.unmount())
  container.remove()
})

it('provides every account recovery translation in each selectable locale', async () => {
  const i18n = initializeI18n()
  for (const language of SUPPORTED_LOCALE_CODES) {
    await changeLanguage(language)
    for (const key of Object.keys(accountRecovery)) {
      expect(i18n.getResource(language, 'settings', key)).toEqual(expect.stringMatching(/\S/))
    }
    if (!language.startsWith('en-')) {
      expect(i18n.getResource(language, 'settings', 'accountRecoveryDeleteWarning')).not.toBe(
        accountRecovery.accountRecoveryDeleteWarning,
      )
    }
  }
})

it('updates the recovery screen and confirmation without reloading status or losing a password draft', async () => {
  const application = {
    getAccountRecoveryStatus: {
      execute: jest.fn().mockResolvedValue({ isFailed: () => false, getValue: () => 'legacy' }),
    },
    disableAccountRecovery: { execute: jest.fn() },
  }
  await act(async () => root.render(<AccountRecovery application={application as never} />))
  const input = container.querySelector<HTMLInputElement>('input[type="password"]')!
  expect(input.placeholder).toBe('Current account password')

  await enterPassword(input)
  await act(async () => changeLanguage('pt-PT'))
  expect(input.value).toBe('draft password')
  expect(input.placeholder).toBe('Palavra-passe atual da conta')
  expect(container.textContent).toContain('Foram encontrados dados de recuperação antigos')
  expect(application.getAccountRecoveryStatus.execute).toHaveBeenCalledTimes(1)

  const deleteButton = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Eliminar dados de recuperação antigos',
  )
  expect(deleteButton?.disabled).toBe(false)
  await act(async () => deleteButton?.click())
  const dialog = document.querySelector('.sk-modal')
  expect(dialog?.textContent).toContain('deixarão de funcionar')
  expect(dialog?.textContent).toContain('Eliminar os dados de recuperação antigos?')
  expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Eliminar dados de recuperação antigos')
  await act(() => changeLanguage('en-US'))
  expect(document.querySelector('.sk-modal')).toBe(dialog)
  expect(dialog?.textContent).toContain(accountRecovery.accountRecoveryDeleteLegacyTitle)
  expect(input.value).toBe('draft password')
  expect(application.disableAccountRecovery.execute).not.toHaveBeenCalled()
})

it('preserves the one-time code and its display direction after switching to Arabic', async () => {
  const recoveryCode = 'srn-123456:example'
  const application = {
    getAccountRecoveryStatus: {
      execute: jest.fn().mockResolvedValue({ isFailed: () => false, getValue: () => 'disabled' }),
    },
    enableAccountRecovery: {
      execute: jest.fn().mockResolvedValue({ isFailed: () => false, getValue: () => recoveryCode }),
    },
  }
  await act(async () => root.render(<AccountRecovery application={application as never} />))
  await enterPassword(container.querySelector<HTMLInputElement>('input[type="password"]')!)
  const enableButton = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Enable account recovery',
  )
  expect(enableButton?.disabled).toBe(false)
  await act(async () => enableButton?.click())
  expect(container.querySelector('textarea')?.value).toBe(recoveryCode)
  expect(container.textContent).toContain('This code is shown once')

  await act(async () => changeLanguage('ar'))
  const codeField = container.querySelector('textarea')
  expect(codeField?.value).toBe(recoveryCode)
  expect(codeField?.dir).toBe('ltr')
  expect(codeField?.getAttribute('aria-label')).toBe('رمز استرداد الحساب الجديد')
  expect(container.textContent).toContain('يظهر هذا الرمز مرة واحدة فقط')
})
