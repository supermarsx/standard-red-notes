import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, LANGUAGE_STORAGE_KEY, setDeviceLanguageChoice } from './i18n'
import { saveInterfaceLanguageChoice, useActiveInterfaceLanguage } from './useInterfaceLanguage'

const application = {
  sessions: { getUser: () => undefined },
  addEventObserver: () => () => undefined,
  httpOnlyJsonRequest: async () => ({ ok: true, data: {} }),
} as unknown as WebApplication

function Interface() {
  useActiveInterfaceLanguage(application, true)
  const { t } = useTranslation(['common', 'navigation', 'editor'])
  const [note, setNote] = useState('Draft')
  return (
    <>
      <h1>{t('navigation:notes')}</h1>
      <h2>{t('editor:layoutPageSize')}</h2>
      <h3>{t('editor:watermarkColor')}</h3>
      <button onClick={() => setNote('Unsaved draft')}>{t('edit')}</button>
      <button onClick={() => void saveInterfaceLanguageChoice(application, 'pt-PT')}>Português</button>
      <output>{note}</output>
    </>
  )
}

it('changes mounted labels and document language while preserving an unsaved draft', async () => {
  initializeI18n()
  setDeviceLanguageChoice('en')
  await changeLanguage('en')
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(() => root.render(<Interface />))
    const [edit, language] = container.querySelectorAll('button')
    await act(() => edit.click())
    await act(() => language.click())
    expect(container.querySelector('h1')?.textContent).toBe('Notas')
    expect(edit.textContent).toBe('Editar')
    expect(container.querySelector('output')?.textContent).toBe('Unsaved draft')
    expect(document.documentElement.lang).toBe('pt-PT')

    await act(() => saveInterfaceLanguageChoice(application, 'de'))
    expect(container.querySelector('h2')?.textContent).toBe('Seitengröße')
    expect(container.querySelector('output')?.textContent).toBe('Unsaved draft')
    expect(document.documentElement.lang).toBe('de')

    await act(() => saveInterfaceLanguageChoice(application, 'en-GB'))
    expect(container.querySelector('h3')?.textContent).toBe('Colour')
    expect(document.documentElement.lang).toBe('en-GB')
    expect(container.querySelector('output')?.textContent).toBe('Unsaved draft')

    await act(() => {
      setDeviceLanguageChoice('en')
      window.dispatchEvent(new StorageEvent('storage', { key: LANGUAGE_STORAGE_KEY }))
    })
    expect(container.querySelector('h1')?.textContent).toBe('Notes')
    expect(container.querySelector('h3')?.textContent).toBe('Color')
    expect(document.documentElement.lang).toBe('en-US')
    expect(container.querySelector('output')?.textContent).toBe('Unsaved draft')
  } finally {
    await act(() => root.unmount())
    setDeviceLanguageChoice('auto')
  }
})
