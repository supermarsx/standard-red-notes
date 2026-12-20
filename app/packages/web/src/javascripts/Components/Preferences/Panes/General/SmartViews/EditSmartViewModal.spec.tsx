/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import type { ModalAction } from '@/Components/Modal/Modal'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { Platform, type SmartView } from '@standardrednotes/snjs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import EditSmartViewModal from './EditSmartViewModal'
import { EditSmartViewModalController } from './EditSmartViewModalController'

jest.mock('@/Components/Popover/Popover', () => () => null)
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, children, actions }: { title: string; children: React.ReactNode; actions: ModalAction[] }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions.map((action) => (
        <button key={action.type} onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      ))}
    </section>
  ),
}))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes the open edit modal while retaining draft fields, JSON validation and focus', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const save = jest.fn()
  const deleteItem = jest.fn()
  const controller = new EditSmartViewModalController({
    changeAndSaveItem: { execute: save },
    mutator: { deleteItem },
  } as unknown as WebApplication)
  controller.setView({
    title: 'Équipe <&>',
    predicate: { toJson: () => ({ keypath: 'title', operator: 'includes', value: 'team' }) },
  } as unknown as SmartView)

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!
  try {
    await act(() => root.render(<EditSmartViewModal controller={controller} platform={Platform.LinuxWeb} />))
    expect(host.querySelector('h1')?.textContent).toBe('Edit smart view “Équipe <&>”')
    const title = host.querySelector('input')!
    const json = host.querySelector('textarea')!
    const draft = '{"keypath":"title","value":"原稿",'
    await act(() => {
      controller.setTitle('New title · チーム')
      controller.setPredicateJson(draft)
    })
    await act(() => button('Save').click())
    expect(json.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(json)
    json.setSelectionRange(5, 12)

    await act(() => changeLanguage('ru'))

    expect(host.querySelector('h1')?.textContent).toBe('Изменить умное представление «Équipe <&>»')
    expect(json.labels?.[0].textContent).toBe('Свой предикат в формате JSON')
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Не удалось прочитать правило')
    expect(host.querySelector('textarea')).toBe(json)
    expect(document.activeElement).toBe(json)
    expect([json.selectionStart, json.selectionEnd]).toEqual([5, 12])
    expect(json.value).toBe(draft)
    expect(title.value).toBe('New title · チーム')
    expect(save).not.toHaveBeenCalled()

    await act(() => button('Удалить').click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain('Удалить это умное представление? Ваши заметки сохранятся.')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Eliminar esta vista inteligente? As suas notas serão mantidas.')
    expect(confirm.classList.contains('bg-danger')).toBe(true)
    expect(cancel.textContent?.trim()).toBe('Cancelar')
    await act(() => cancel.click())
    expect(deleteItem).not.toHaveBeenCalled()
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
