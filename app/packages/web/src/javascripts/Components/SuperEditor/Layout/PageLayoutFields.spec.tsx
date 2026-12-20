/** @jest-environment jsdom */
import i18next from 'i18next'
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { buildI18nResources } from '@/Internationalization/Resources'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { CustomPageSizeFields, PageBandFields, PageColumnFields, PageLayoutFields } from './PageLayoutFields'
import { WatermarkFields } from './WatermarkFields'
import { DEFAULT_NOTE_LAYOUT, normalizeNoteLayout, NoteLayout } from './layoutSettings'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('preserves custom dimensions and localizes the allowed range after rejecting invalid input', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  let saved = normalizeNoteLayout({ ...DEFAULT_NOTE_LAYOUT, pageSizeId: 'custom' })
  function Harness() {
    const [layout, setLayout] = useState(saved)
    return (
      <CustomPageSizeFields
        layout={layout}
        onChange={(patch) => {
          saved = normalizeNoteLayout({ ...layout, ...patch })
          setLayout(saved)
        }}
      />
    )
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Harness />))
    const width = container.querySelector<HTMLInputElement>('input')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      width.focus()
      set.call(width, '145.5')
      width.dispatchEvent(new Event('input', { bubbles: true }))
      width.blur()
    })
    expect(saved.customPageWidthMm).toBe(145.5)
    await act(async () => {
      width.focus()
      set.call(width, '99999')
      width.dispatchEvent(new Event('input', { bubbles: true }))
      width.blur()
    })
    expect(saved.customPageWidthMm).toBe(145.5)
    expect(container.querySelector('[role="alert"]')).not.toBeNull()

    await act(() => changeLanguage('es'))
    const number = new Intl.NumberFormat('es').format
    expect(container.textContent).toContain(
      `Dimensiones en milímetros antes de aplicar la orientación (${number(10)}–${number(2000)} mm).`,
    )
    expect(saved.customPageWidthMm).toBe(145.5)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('exposes every layout family including complete header/footer styles', async () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(<PageLayoutFields layout={DEFAULT_NOTE_LAYOUT} onChange={(_patch: Partial<NoteLayout>) => {}} />),
    )
    for (const label of [
      'Page size',
      'Orientation',
      'Margins',
      'Text columns',
      'Number format',
      'Number location',
      'Number alignment',
      'Start at page',
      'Header font',
      'Footer font',
      'Header bold',
      'Footer underline',
      'Show document outline',
      'Show bookmarks in outline',
    ]) {
      expect(container.textContent).toContain(label)
    }
    await act(() => changeLanguage('es'))
    expect(container.textContent).toContain('Mostrar el esquema del documento')
    expect(container.textContent).toContain('Mostrar marcadores en el esquema')
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})

it('updates mounted page layout labels and preserves page tokens when switching to European Portuguese', async () => {
  const i18n = i18next.createInstance()
  await i18n.init({
    lng: 'en',
    fallbackLng: 'en',
    ns: ['editor'],
    resources: buildI18nResources(),
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <PageLayoutFields layout={DEFAULT_NOTE_LAYOUT} onChange={() => {}} />
        </I18nextProvider>,
      ),
    )
    expect(container.textContent).toContain('Header underline')
    await act(async () => {
      await i18n.changeLanguage('pt-PT')
    })
    expect(container.textContent).toContain('Cabeçalho sublinhado')
    expect(container.textContent).toContain('Tipo de letra do rodapé')
    expect(container.textContent).toContain('Utilize {page} e {total} para os números de página.')
    expect(container.textContent).not.toContain('Header underline')
  } finally {
    await act(async () => root.unmount())
  }
})

it('relabels paper formats, orientation and custom margins without changing the saved layout', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const layout = normalizeNoteLayout({ ...DEFAULT_NOTE_LAYOUT, pageSizeId: 'letter', marginId: 'custom' })
  const onChange = jest.fn()

  try {
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <PageLayoutFields layout={layout} onChange={onChange} />
        </I18nextProvider>,
      ),
    )
    expect(container.textContent).toContain('Portrait')
    expect(container.textContent).toContain('Top margin (mm)')

    await act(async () => changeLanguage('pt-BR'))
    expect(container.textContent).toContain('Retrato')
    expect(container.textContent).toContain('Carta (EUA)')
    expect(container.textContent).toContain('Margem superior (mm)')

    await act(async () => changeLanguage('ja'))
    expect(container.textContent).toContain('印刷の向き')
    expect(container.textContent).toContain('US レター')
    expect(container.textContent).toContain('上余白（mm）')
    expect(onChange).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('localizes column presets, widths and validation without changing the column values', async () => {
  const i18n = initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const layout = normalizeNoteLayout({
    ...DEFAULT_NOTE_LAYOUT,
    pageSizeId: 'custom',
    customPageWidthMm: 220,
    marginId: 'custom',
    customMargin: '1cm',
    columns: 2,
    columnSizing: { gapMm: 10, separator: false, weights: [1, 3] },
  })
  const onChange = jest.fn()

  try {
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <PageColumnFields layout={layout} onChange={onChange} showPresetOptions />
        </I18nextProvider>,
      ),
    )
    const firstWeight = [...container.querySelectorAll('label')].find(
      (label) => label.textContent === 'Column 1 width ratio (47.5 mm)',
    )!
    const input = firstWeight.querySelector('input')!

    await act(() => changeLanguage('es'))
    expect(container.textContent).toContain('Columna central ancha')
    expect(container.textContent).toContain('Al imprimir desde el navegador, todas las columnas tienen el mismo ancho.')
    expect(firstWeight.textContent).toContain('Proporción de ancho de la columna 1 (47,5')

    await act(() => changeLanguage('ar'))
    const number = new Intl.NumberFormat('ar').format
    const width = new Intl.NumberFormat('ar', { style: 'unit', unit: 'millimeter' }).format(47.5)
    expect(firstWeight.textContent).toBe(`نسبة عرض العمود ${number(1)} (${width})`)
    expect(input.value).toBe('1')

    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      input.focus()
      set.call(input, '1001')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.blur()
    })
    expect(firstWeight.querySelector('[role="alert"]')?.textContent).toBe(
      `أدخل قيمة من ${number(0.01)} إلى ${number(1000)}.`,
    )
    expect(onChange).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('localizes watermark controls and measurements while preserving user-entered text', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const watermark = { ...DEFAULT_NOTE_LAYOUT.watermark, text: 'My signed copy', enabled: true }
  const layout = { ...DEFAULT_NOTE_LAYOUT, watermark }
  const onChange = jest.fn()

  try {
    await act(async () => root.render(<WatermarkFields layout={layout} onChange={onChange} />))
    const text = container.querySelector('textarea')!
    const preset = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Draft')!

    await act(() => changeLanguage('es'))
    expect(container.querySelector('figure')?.getAttribute('aria-label')).toBe('Vista previa de la marca de agua')
    expect(preset.textContent).toBe('Borrador')
    expect(text.value).toBe('My signed copy')

    await act(() => changeLanguage('ar'))
    const percent = new Intl.NumberFormat('ar', { style: 'percent' })
    const degrees = new Intl.NumberFormat('ar', { style: 'unit', unit: 'degree', unitDisplay: 'narrow' })
    const accessibleValues = Array.from(container.querySelectorAll('input[type="range"]'), (range) =>
      range.getAttribute('aria-valuetext'),
    )
    expect(accessibleValues).toEqual([
      `${new Intl.NumberFormat('ar').format(watermark.fontSizePt)} نقطة`,
      percent.format(watermark.opacityPercent / 100),
      degrees.format(watermark.rotation),
      percent.format(watermark.positionX / 100),
      percent.format(watermark.positionY / 100),
    ])
    expect(container.querySelector('textarea')).toBe(text)
    expect(text.value).toBe('My signed copy')
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => preset.click())
    expect(onChange).toHaveBeenCalledWith({ watermark: { ...watermark, text: 'مسودة', color: undefined } })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('localizes page-number examples and footer styling while preserving the configured values', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const layout = {
    ...DEFAULT_NOTE_LAYOUT,
    header: { ...DEFAULT_NOTE_LAYOUT.header, text: '{page} / {total}' },
    footer: { ...DEFAULT_NOTE_LAYOUT.footer, fontId: 'mono' as const, color: '#112233', italic: true },
  }
  const onChange = jest.fn()

  try {
    await act(async () => root.render(<PageBandFields layout={layout} onChange={onChange} />))
    const format = container.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(format.textContent).toContain('Page 1')

    await act(() => changeLanguage('ar'))
    const number = new Intl.NumberFormat('ar').format
    expect(format.textContent).toContain(`صفحة ${number(1)}`)
    await act(async () => {
      format.focus()
      format.click()
    })
    const list = document.getElementById(format.getAttribute('aria-controls')!)!
    expect(format.closest('.srn-ribbon-fields')).not.toBeNull()
    expect(list.classList.contains('srn-ribbon-popup')).toBe(true)
    const options = Array.from(list.querySelectorAll('[role="option"]'), (option) => option.textContent)
    expect(options).toEqual([number(1), `${number(1)} / ${number(5)}`, `صفحة ${number(1)}`])
    expect(container.textContent).toContain('{page}')
    expect(container.textContent).toContain('{total}')
    expect(container.querySelector<HTMLInputElement>('input[value="{page} / {total}"]')?.value).toBe('{page} / {total}')
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => format.click())
    const footer = Array.from(container.querySelectorAll('fieldset')).find(
      (field) => field.querySelector('legend')?.textContent === 'تذييل الصفحة',
    )!
    expect(footer.textContent).toContain('محاذاة التذييل')
    expect(footer.textContent).toContain('ثابت العرض')
    const italic = Array.from(footer.querySelectorAll('label')).find((label) => label.textContent === 'تذييل بخط مائل')!
    expect(italic.querySelector('input')?.checked).toBe(true)
    const automatic = Array.from(footer.querySelectorAll('button')).find((button) => button.textContent === 'تلقائي')!
    await act(async () => automatic.click())
    expect(onChange).toHaveBeenCalledWith({ footer: { ...layout.footer, color: undefined } })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
