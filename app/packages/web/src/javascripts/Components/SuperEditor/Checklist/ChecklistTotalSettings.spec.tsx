/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import english from '@/Internationalization/Resources/en/checklistTotals'
import german from '@/Internationalization/Resources/supplemental/de.json'
import { ChecklistTotalSettings } from './ChecklistTotalSettings'
import { normalizeChecklistTotal } from './checklistTotals'

it('updates the visible total settings and accessible names without changing the saved title or section names', async () => {
  const instance = createInstance()
  await instance.init({
    lng: 'en-US',
    fallbackLng: false,
    resources: { 'en-US': { editor: english }, de: { editor: german.editor } },
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  const config = normalizeChecklistTotal({ scope: 'sections', sections: ['Food'], title: 'Family budget' })
  try {
    await act(async () => {
      root.render(
        <I18nextProvider i18n={instance}>
          <ChecklistTotalSettings value={config} onChange={jest.fn()} />
        </I18nextProvider>,
      )
    })
    expect(container.querySelector('legend')?.textContent).toBe(english.checklistTotalRecognize)
    await act(async () => {
      await instance.changeLanguage('de')
    })
    expect(container.querySelector('legend')?.textContent).toBe(german.editor.checklistTotalRecognize)
    const label = container.querySelector('input')
    expect(label?.getAttribute('aria-label')).toBe(german.editor.checklistTotalLabelAria)
    expect(label?.value).toBe('Family budget')
    expect(container.querySelector('textarea')?.value).toBe('Food')
    expect(container.querySelector('option[value="sections"]')?.textContent).toBe(german.editor.checklistTotalSections)
  } finally {
    await act(async () => root.unmount())
  }
})
