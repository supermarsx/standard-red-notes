/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Platform } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { ModalAction } from '../Modal/Modal'
import AddSmartViewModal from './AddSmartViewModal'
import { AddSmartViewModalController } from './AddSmartViewModalController'

jest.mock('../ApplicationProvider', () => ({ useApplication: () => ({}) }))
jest.mock('../Popover/Popover', () => () => null)
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ title, children, actions }: { title: string; children: React.ReactNode; actions: ModalAction[] }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions.map((action) => (
        <button key={action.type} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
    </section>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('translates an open smart view while retaining template edits, custom JSON and the selected rule', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const createSmartView = jest.fn().mockResolvedValue(undefined)
  const controller = new AddSmartViewModalController({
    items: { getDisplayableNotesAndFiles: () => [] },
    mutator: { createSmartView },
    vaultDisplayService: {},
  } as unknown as WebApplication)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const get = <T extends HTMLElement>(selector: string) => {
    const element = host.querySelector<T>(selector)
    if (!element) {
      throw new Error('Missing element: ' + selector)
    }
    return element
  }
  const button = (label: string) => {
    const element = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
    if (!element) {
      throw new Error('Missing button: ' + label)
    }
    return element
  }
  const input = async (control: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    const prototype = control instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    await act(() => {
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(control, value)
      control.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  try {
    await act(() => root.render(<AddSmartViewModal controller={controller} platform={Platform.LinuxWeb} />))
    await act(() => button('Pinned notes').click())
    const title = get<HTMLInputElement>('#smart-view-title')
    expect(title.value).toBe('Pinned notes')
    await input(title, 'Équipe · チーム')
    await act(() => button('Add another condition').click())
    await input(get<HTMLInputElement>('input[aria-label="Value"]'), 'Meu texto')
    const rules = JSON.parse(JSON.stringify(controller.predicateController.toJson()))
    await act(() => changeLanguage('pt-BR'))
    expect(button('Notas fixadas')).toBeDefined()
    expect(get('h1').textContent).toBe('Criar uma nova visualização inteligente')
    expect(title.value).toBe('Équipe · チーム')
    expect(controller.predicateController.toJson()).toEqual(rules)
    expect(get<HTMLSelectElement>('select[aria-label="Campo"]').value).toBe('pinned')
    expect(get<HTMLInputElement>('input[aria-label="Valor"]').value).toBe('Meu texto')
    await act(() => get('#tab-control-custom').click())
    const json = get<HTMLTextAreaElement>('textarea')
    await act(() => button('Validar').click())
    expect(get('#custom-predicate-validation').textContent).toContain('Digite uma regra')
    await input(json, '{"keypath": "title",')
    expect(get('#custom-predicate-validation').textContent).toContain('JSON inválido')
    await act(() => changeLanguage('de'))
    expect(get('#custom-predicate-validation').textContent).toContain('Ungültiges JSON')
    expect(get('textarea')).toBe(json)
    expect(json.value).toBe('{"keypath": "title",')
    expect(button('Prüfen')).toBeDefined()
    const custom = '{"keypath":"text","operator":"includes","value":"raw-原稿"}'
    await input(json, custom)
    await act(() => changeLanguage('ja'))
    expect(get<HTMLTextAreaElement>('textarea').value).toBe(custom)
    expect(get('textarea').getAttribute('aria-invalid')).toBe('false')
    await act(() => get('#tab-control-builder').click())
    expect(controller.predicateController.toJson()).toEqual(rules)
    await act(() => changeLanguage('en-US'))
    await act(() => button('Save').click())
    expect(createSmartView).toHaveBeenCalledTimes(1)
    expect(createSmartView.mock.calls[0][0].title).toBe('Équipe · チーム')
    expect(createSmartView.mock.calls[0][0].predicate.toJson()).toEqual(rules)

    await input(title, 'Custom')
    await act(() => get('#tab-control-custom').click())
    await input(get('textarea'), custom)
    await act(() => changeLanguage('fr'))
    await act(() => button('Enregistrer').click())
    expect(createSmartView.mock.calls[1][0].predicate.toJson()).toEqual(JSON.parse(custom))
  } finally {
    await act(() => root.unmount())
    host.remove()
  }
})
