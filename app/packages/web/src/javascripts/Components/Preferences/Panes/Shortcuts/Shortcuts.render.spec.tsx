/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { Environment, Platform } from '@standardrednotes/snjs'
import { KeyboardService } from '@standardrednotes/ui-services'
import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import Shortcuts from './Shortcuts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
let keyboardService: KeyboardService

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  localStorage.clear()
  keyboardService = new KeyboardService(Platform.LinuxWeb, Environment.Web)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const application = { platform: Platform.LinuxWeb, keyboardService } as WebApplication
  await act(async () => root.render(<Shortcuts application={application} />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  keyboardService.deinit()
  container.remove()
})

const button = (label: string) =>
  Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!

it('keeps the active category and filters by localized command names after a live switch', async () => {
  const category = container.querySelector('select')!
  await act(async () => {
    category.value = 'Formatting'
    category.dispatchEvent(new Event('change', { bubbles: true }))
  })

  await act(async () => changeLanguage('pt-PT'))
  expect(category.value).toBe('Formatting')
  expect(category.selectedOptions[0].textContent).toBe('Formatação')
  expect(category.querySelector('option[value="General"]')?.textContent).toBe('Geral')
  const search = container.querySelector<HTMLInputElement>('[aria-label="Pesquisar atalhos de teclado"]')!
  const setSearch = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setSearch.call(search, 'negrito')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(container.querySelector('[aria-label="Alterar atalho de Negrito"]')).not.toBeNull()
  expect(container.querySelector('[aria-label="Alterar atalho de Itálico"]')).toBeNull()
  await act(async () => {
    setSearch.call(search, 'itálico'.normalize('NFD'))
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(container.querySelector('[aria-label="Alterar atalho de Itálico"]')).not.toBeNull()
})

it('translates an import conflict on language changes and leaves saved shortcuts intact', async () => {
  const before = keyboardService.exportShortcutOverrides()
  const textarea = container.querySelector('textarea')!
  const setTextarea = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  const incoming = JSON.stringify({
    version: 1,
    shortcuts: { SUPER_FORMAT_BOLD: { key: 'i', modifiers: ['Control'] } },
  })
  await act(async () => {
    setTextarea.call(textarea, incoming)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => button('Import shortcuts').click())
  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    '“Bold” and “Italic” use the same shortcut.',
  )

  await act(async () => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    '«Negrito» e «Itálico» utilizam o mesmo atalho.',
  )
  expect(textarea.value).toBe(incoming)
  expect(keyboardService.exportShortcutOverrides()).toBe(before)
})
