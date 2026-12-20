/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Platform } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { loadLocaleTranslations } from '@/Internationalization/loadLocaleTranslations'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { IconNameToSvgMapping } from './IconNameToSvgMapping'
import IconPicker from './IconPicker'
import { iconPickerLabelKeys } from './iconPickerLabels'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the displayed icon names in a grid and a dropdown while keeping stored identifiers', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const onIconChange = jest.fn()

  try {
    await act(async () =>
      root.render(
        <>
          <IconPicker useIconGrid selectedValue="folder" platform={Platform.WindowsWeb} onIconChange={onIconChange} />
          <IconPicker selectedValue="folder" platform={Platform.WindowsWeb} onIconChange={onIconChange} />
        </>,
      ),
    )
    expect(container.querySelector('button[aria-label="Print"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Down arrow"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="PDF file"]')).not.toBeNull()
    const dropdown = container.querySelector('button[aria-haspopup="listbox"]')!
    expect(dropdown.textContent).toBe('Folder')

    await act(async () => changeLanguage('pt-PT'))
    expect(dropdown.textContent).toBe('Pasta')
    expect(container.querySelector('button[aria-label="Seta para baixo"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Ficheiro PDF"]')).not.toBeNull()
    const printIcon = container.querySelector<HTMLButtonElement>('button[aria-label="Imprimir"]')!
    await act(async () => printIcon.click())
    expect(onIconChange).toHaveBeenCalledTimes(1)
    expect(onIconChange).toHaveBeenCalledWith('print')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('provides a label for every icon in each supported catalog', async () => {
  const i18n = initializeI18n()
  expect(Object.keys(iconPickerLabelKeys).sort()).toEqual(Object.keys(IconNameToSvgMapping).sort())
  const missingLabels: string[] = []
  for (const locale of SUPPORTED_LOCALE_CODES) {
    await loadLocaleTranslations(i18n, locale)
    for (const [icon, label] of Object.entries(iconPickerLabelKeys)) {
      const [namespace, key] = label.split(':')
      if (!i18n.getResource(locale, namespace, key)?.trim()) {
        missingLabels.push(`${locale}: ${icon} (${label})`)
      }
    }
  }
  expect(missingLabels).toEqual([])
})
