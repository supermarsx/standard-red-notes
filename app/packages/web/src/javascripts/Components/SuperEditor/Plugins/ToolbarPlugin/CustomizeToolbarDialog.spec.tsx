/**
 * @jest-environment jsdom
 */
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import CustomizeToolbarDialog from './CustomizeToolbarDialog'
import { DEFAULT_SUPER_TOOLBAR_CONFIG, SuperToolbarConfig, ToolbarButtonId, ToolbarGroupId } from './ToolbarConfig'

it('retains saved customization and localizes the row selector while the dialog is open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  const root = createRoot(container)
  const save = jest.fn()
  const App = () => {
    const [config, setConfig] = useState<SuperToolbarConfig>({
      ...DEFAULT_SUPER_TOOLBAR_CONFIG,
      groupOrder: [ToolbarGroupId.Find],
      hiddenButtonIds: [ToolbarButtonId.FindNext],
      groupRows: { ...DEFAULT_SUPER_TOOLBAR_CONFIG.groupRows, [ToolbarGroupId.Find]: 1 },
    })
    return (
      <CustomizeToolbarDialog
        config={config}
        onChange={(next) => {
          save(next)
          setConfig(next)
        }}
        onClose={() => undefined}
      />
    )
  }

  try {
    await act(async () => root.render(<App />))
    const threeRows = container.querySelector<HTMLButtonElement>('button[aria-label="Set Find to 3 rows"]')!
    expect(threeRows.textContent).toBe('3')
    expect(threeRows.getAttribute('aria-pressed')).toBe('false')
    const next = container.querySelector<HTMLInputElement>('input[aria-label="Show Find next"]')!
    expect(next.checked).toBe(false)
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Move Find next up"]')!.click())
    expect(save.mock.lastCall?.[0].buttonOrder.find).toEqual(['search', 'findNext', 'findReplace'])

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('input[aria-label="Mostrar Localizar seguinte"]')).toBe(next)
    expect(next.checked).toBe(false)
    expect(save).toHaveBeenCalledTimes(1)
    await act(async () => next.click())
    expect(save.mock.lastCall?.[0]).toMatchObject({
      buttonOrder: { find: ['search', 'findNext', 'findReplace'] },
      groupOrder: ['find'],
      hiddenButtonIds: [],
    })

    await act(() => changeLanguage('ar'))
    const count = new Intl.NumberFormat('ar').format(3)
    expect(threeRows.textContent).toBe(count)
    expect(threeRows.getAttribute('aria-label')).toBe(`تعيين عدد صفوف «بحث» إلى ${count}`)
    expect(save).toHaveBeenCalledTimes(2)
    await act(async () => threeRows.click())
    expect(threeRows.getAttribute('aria-pressed')).toBe('true')
    expect(save.mock.lastCall?.[0].groupRows.find).toBe(3)
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})
