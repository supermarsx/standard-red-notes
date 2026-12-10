import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeI18n, LANGUAGE_STORAGE_KEY } from '@/Internationalization/i18n'
import SharedView from './SharedView'

jest.mock('./shareCrypto', () => ({ decryptShare: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('loads the browser-selected locale for a public reader with no account or saved language', async () => {
  const browserLanguages = jest.spyOn(navigator, 'languages', 'get').mockReturnValue(['ar-EG', 'en-US'])
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const previousUrl = window.location.href
  localStorage.removeItem(LANGUAGE_STORAGE_KEY)
  window.history.replaceState(null, '', '/?shared=public-test')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    const i18n = initializeI18n()
    // The production entry calls the same bootstrap. Wait for its own language
    // selection to install the supplemental bundle without choosing a language here.
    await act(async () => {
      await new Promise<void>((resolve) => {
        const installed = () => {
          if (i18n.language === 'ar' && i18n.getResource('ar', 'sharing', 'sharedAttachmentUnavailable')) {
            i18n.off('languageChanged', installed)
            resolve()
          }
        }
        i18n.on('languageChanged', installed)
        installed()
      })
      root.render(<SharedView shareId="public-test" />)
    })

    expect(container.textContent).toContain('مفتاح فك التشفير مفقود من الرابط')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(container.querySelector('code[dir="ltr"]')?.textContent).toBe('missing-key')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    window.history.replaceState(null, '', previousUrl)
    browserLanguages.mockRestore()
    consoleError.mockRestore()
  }
})
