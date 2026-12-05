/** @jest-environment jsdom */
import i18next from 'i18next'
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { buildI18nResources } from '@/Internationalization/Resources'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { CustomPageSizeFields, PageLayoutFields } from './PageLayoutFields'
import { DEFAULT_NOTE_LAYOUT, normalizeNoteLayout, NoteLayout } from './layoutSettings'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('edits custom dimensions on commit and refuses invalid dimensions without changing saved layout', async () => {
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
  } finally {
    await act(async () => root.unmount())
    container.remove()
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
  } finally {
    await act(async () => root.unmount())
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
