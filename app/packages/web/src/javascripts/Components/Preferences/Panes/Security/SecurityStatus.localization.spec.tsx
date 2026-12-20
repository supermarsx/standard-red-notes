/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ContentType, MobileUnlockTiming } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import BiometricsLock from './BiometricsLock'
import Encryption from './Encryption'
import MultitaskingPrivacy from './MultitaskingPrivacy'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels encryption and device privacy controls while preserving their state', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  let selectedTiming = MobileUnlockTiming.OnQuit
  const setMobileBiometricsTiming = jest.fn((timing: MobileUnlockTiming) => (selectedTiming = timing))
  const setMobileScreenshotPrivacyEnabled = jest.fn()
  const setAndroidScreenshotPrivacy = jest.fn()
  const application = {
    hasAccount: () => true,
    hasPasscode: () => true,
    isEncryptionAvailable: () => true,
    items: {
      getItems: ([type]: string[]) => {
        return type === ContentType.TYPES.File ? [] : [{ content_type: ContentType.TYPES.Note }]
      },
    },
    device: { getDeviceBiometricsAvailability: async () => true, setAndroidScreenshotPrivacy },
    protections: {
      getMobileBiometricsTimingOptions: () =>
        [MobileUnlockTiming.OnQuit, MobileUnlockTiming.Immediately].map((key) => ({
          key,
          selected: key === selectedTiming,
        })),
      hasBiometricsEnabled: () => true,
      setMobileBiometricsTiming,
      getMobileScreenshotPrivacyEnabled: () => false,
      setMobileScreenshotPrivacyEnabled,
    },
  } as never
  jest.mocked(useApplication).mockReturnValue(application)
  const button = (label: string) =>
    Array.from(host.querySelectorAll('button')).find((item) => item.textContent === label)!

  try {
    await act(async () => {
      root.render(
        <>
          <Encryption />
          <BiometricsLock application={application} />
          <MultitaskingPrivacy application={application} />
        </>,
      )
    })
    expect(host.textContent).toContain('End-to-end encryption is enabled.')
    expect(host.textContent).toContain('Notes: 1')
    expect(button('On quit').getAttribute('aria-pressed')).toBe('true')

    await act(() => changeLanguage('en-GB'))
    expect(host.textContent).toContain('Notes in the bin: 0')

    await act(() => changeLanguage('pt-PT'))
    expect(host.textContent).toContain('A encriptação de ponta a ponta está ativa.')
    expect(host.textContent).toContain('Notas: 1')
    expect(button('Ao sair').getAttribute('aria-pressed')).toBe('true')
    await act(async () => button('Imediatamente').click())
    expect(setMobileBiometricsTiming).toHaveBeenCalledWith(MobileUnlockTiming.Immediately)

    await act(async () => button('Ativar privacidade do ecrã').click())
    expect(setMobileScreenshotPrivacyEnabled).toHaveBeenCalledWith(true)
    expect(setAndroidScreenshotPrivacy).toHaveBeenCalledWith(true)
    await act(() => changeLanguage('ar'))
    expect(host.textContent).toContain(`الملاحظات: ${new Intl.NumberFormat('ar').format(1)}`)
    expect(button('إيقاف خصوصية الشاشة')).toBeDefined()
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
