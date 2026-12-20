/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { FeatureStatus, NativeFeatureIdentifier, PrefKey } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import LabsPane from './Labs'

jest.mock('@/Hooks/usePremiumModal', () => ({ usePremiumModal: () => ({ activate: jest.fn() }) }))
jest.mock('@/FeatureTrunk', () => ({
  ...jest.requireActual('@/FeatureTrunk'),
  featureTrunkVaultsEnabled: () => true,
}))
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => true,
}))

it('translates feature descriptions and switch names while preserving Labs actions', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')

  const toggleExperimentalFeature = jest.fn()
  const setPreference = jest.fn()
  const application = {
    features: {
      getExperimentalFeatures: () => [NativeFeatureIdentifier.TYPES.Vaults],
      isExperimentalFeatureEnabled: () => false,
      getFeatureStatus: () => FeatureStatus.Entitled,
      toggleExperimentalFeature,
    },
    getPreference: () => false,
    setPreference,
    addSingleEventObserver: () => () => undefined,
  } as never
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    act(() => root.render(<LabsPane application={application} />))
    const gestures = container.querySelector<HTMLInputElement>('input[aria-label="Pane switch gestures"]')
    const vaults = container.querySelector<HTMLInputElement>('input[aria-label="Private vaults"]')
    expect(gestures).not.toBeNull()
    expect(vaults).not.toBeNull()

    await act(() => changeLanguage('ru'))
    expect(gestures?.getAttribute('aria-label')).toBe('Жесты для переключения панелей')
    expect(vaults?.getAttribute('aria-label')).toBe('Приватные хранилища')
    expect(container.textContent).toContain('в отдельных зашифрованных хранилищах')
    act(() => {
      gestures?.click()
      vaults?.click()
    })
    expect(setPreference).toHaveBeenCalledWith(PrefKey.PaneGesturesEnabled, true)
    expect(toggleExperimentalFeature).toHaveBeenCalledWith(NativeFeatureIdentifier.TYPES.Vaults)
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})
