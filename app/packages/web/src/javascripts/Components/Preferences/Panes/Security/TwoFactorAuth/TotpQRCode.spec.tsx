/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MfaServiceInterface } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { TwoFactorActivation } from './TwoFactorActivation'
import SaveSecretKey from './SaveSecretKey'
import ScanQRCode from './ScanQRCode'
import Verification from './Verification'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('local authenticator QR enrollment', () => {
  const secret = 'JBSWY3DPEHPK3PXP'
  let mfa: MfaServiceInterface
  let activation: TwoFactorActivation
  let enabled: jest.Mock
  beforeAll(() => {
    initializeI18n()
  })

  beforeEach(async () => {
    await changeLanguage('en-US')
    mfa = { enableMfa: jest.fn().mockResolvedValue(undefined) } as unknown as MfaServiceInterface
    enabled = jest.fn()
    activation = new TwoFactorActivation(mfa, 'a+b /雪@example.test', secret, jest.fn(), enabled)
  })
  it('initializes the actual observable activation and uses canonical issuer/account URI encoding', () => {
    expect(activation.activationStep).toBe('scan-qr-code')
    const uri = new URL(activation.qrCode)
    expect(uri.protocol).toBe('otpauth:')
    expect(uri.hostname).toBe('totp')
    expect(decodeURIComponent(uri.pathname.slice(1))).toBe('Standard Red Notes:a+b /雪@example.test')
    expect(uri.searchParams.get('issuer')).toBe('Standard Red Notes')
    expect(uri.searchParams.get('secret')).toBe(secret)
    expect(uri.searchParams.get('algorithm')).toBe('SHA1')
    expect(uri.searchParams.get('digits')).toBe('6')
    expect(uri.searchParams.get('period')).toBe('30')
  })
  it.each([
    ['scan', ScanQRCode],
    ['save-secret', SaveSecretKey],
  ])('shows a locally generated QR, copyable key and native app link in the %s view', async (_name, Component) => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(createElement(Component, { activation })))
      const qr = container.querySelector('svg[aria-label="Authenticator setup QR code"]')
      expect(qr).not.toBeNull()
      expect(qr?.querySelector('path')).not.toBeNull()
      const link = container.querySelector('a')
      expect(link?.getAttribute('href')).toBe(activation.qrCode)
      expect(link?.textContent).toBe('Open in authenticator app')
      expect(container.querySelector('input')?.value).toBe(secret)
      expect(container.querySelector('img')).toBeNull()
      expect(container.querySelector('button[title="Copy to clipboard"]')).not.toBeNull()

      await act(async () => changeLanguage('pt-PT'))
      expect(container.querySelector('button[title="Copiar para a área de transferência"]')).not.toBeNull()
      expect(qr?.getAttribute('aria-label')).toBe('Código QR de configuração da aplicação de autenticação')
      expect(link?.textContent).toBe('Abrir na aplicação de autenticação')
      expect(container.querySelector('input')?.value).toBe(secret)
      expect(link?.getAttribute('href')).toBe(activation.qrCode)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
  it('downloads the same secret key under the current interface language filename', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const downloads: string[] = []
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    const createObjectURL = jest.fn<string, [Blob]>(() => 'blob:authenticator-key')
    const revokeObjectURL = jest.fn()
    const originalURL = window.URL
    window.URL = Object.assign(class extends originalURL {}, { createObjectURL, revokeObjectURL })
    try {
      await act(() => root.render(createElement(SaveSecretKey, { activation })))
      const download = container.querySelector<HTMLButtonElement>('button[aria-label="Download"]')!
      await act(() => download.click())
      await act(() => changeLanguage('fr'))
      expect(container.querySelector('button[aria-label="Télécharger"]')).toBe(download)
      await act(() => download.click())

      expect(downloads).toEqual(['standardrednotes_2fa_key.txt', 'standardrednotes_clé_2fa.txt'])
      expect(revokeObjectURL).toHaveBeenCalledTimes(2)
      for (const [blob] of createObjectURL.mock.calls) {
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsText(blob)
        })
        expect(content).toBe(secret)
      }
    } finally {
      window.URL = originalURL
      click.mockRestore()
      await act(() => root.unmount())
      container.remove()
    }
  })
  it('keeps secret confirmation and current authenticator-code verification before enabling', async () => {
    activation.openSaveSecretKey()
    activation.openVerification()
    activation.setInputSecretKey('wrong-secret')
    activation.setInputOtpToken('123456')
    activation.enable2FA()
    expect(activation.verificationStatus).toBe('invalid-secret')
    expect(mfa.enableMfa).not.toHaveBeenCalled()
    activation.setInputSecretKey(secret)
    activation.enable2FA()
    await Promise.resolve()
    expect(mfa.enableMfa).toHaveBeenCalledWith(secret, '123456')
    expect(activation.activationStep).toBe('success')
    expect(enabled).not.toHaveBeenCalled()
    activation.finishActivation()
    expect(enabled).toHaveBeenCalledTimes(1)
  })

  it('updates a visible verification error without resetting the entered key or code', async () => {
    activation.openSaveSecretKey()
    activation.openVerification()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    try {
      await act(async () => root.render(createElement(Verification, { activation })))
      const [keyInput, codeInput] = container.querySelectorAll('input')
      await act(async () => {
        setValue.call(keyInput, 'mistyped-key')
        keyInput.dispatchEvent(new Event('input', { bubbles: true }))
        setValue.call(codeInput, '123456')
        codeInput.dispatchEvent(new Event('input', { bubbles: true }))
        activation.enable2FA()
      })
      expect(container.textContent).toContain('Incorrect secret key.')

      await act(async () => changeLanguage('ru'))
      expect(container.textContent).toContain('Неверный секретный ключ.')
      expect(keyInput.value).toBe('mistyped-key')
      expect(codeInput.value).toBe('123456')
      expect(mfa.enableMfa).not.toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
