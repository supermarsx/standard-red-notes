import { act } from 'react'
import { ElementIds } from './Constants/ElementIDs'
import { setDeviceLanguageChoice, waitForInitialInterfaceLanguage } from './Internationalization/i18n'

let releaseCatalog!: () => void
const mockCatalog = new Promise<void>((resolve) => {
  releaseCatalog = resolve
})
const mockRenderedMessages: string[] = []

jest.mock('./Constants/Version', () => ({ IsWebPlatform: false, IsDesktopPlatform: true, WebAppVersion: 'test' }))
jest.mock('./Branding/DeploymentBrandingDocument', () => ({ startDeploymentBranding: () => () => undefined }))
jest.mock('./Internationalization/loadLocaleTranslations', () => {
  const actual = jest.requireActual<typeof import('./Internationalization/loadLocaleTranslations')>(
    './Internationalization/loadLocaleTranslations',
  )
  return {
    loadLocaleTranslations: async (...args: Parameters<typeof actual.loadLocaleTranslations>) => {
      await mockCatalog
      return actual.loadLocaleTranslations(...args)
    },
  }
})
jest.mock('./Components/ApplicationGroupView/ApplicationGroupView', () => {
  const { useTranslation } = jest.requireActual<typeof import('react-i18next')>('react-i18next')
  return {
    __esModule: true,
    default: () => {
      const { t } = useTranslation('notes')
      const message = t('clipperNoContent')
      mockRenderedMessages.push(message)
      return <p>{message}</p>
    },
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('shows localized loading feedback until the saved language can render the first screen', async () => {
  setDeviceLanguageChoice('fr')
  try {
    await import('./App')
    await act(async () => {
      await window.startApplication!('', { platform: 'web' } as never, false, '')
    })

    const root = document.getElementById(ElementIds.RootId)
    expect(root?.textContent).toContain('Chargement…')
    expect(mockRenderedMessages).toEqual([])

    await act(async () => {
      releaseCatalog()
      await waitForInitialInterfaceLanguage()
    })

    expect(root?.textContent).toBe('Il n’y a aucun contenu à capturer.')
    expect(mockRenderedMessages.every((message) => message === 'Il n’y a aucun contenu à capturer.')).toBe(true)
  } finally {
    releaseCatalog()
    setDeviceLanguageChoice('auto')
  }
})
