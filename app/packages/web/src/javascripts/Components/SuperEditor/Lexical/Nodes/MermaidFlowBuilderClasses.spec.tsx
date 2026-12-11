/** @jest-environment jsdom */
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import MermaidFlowBuilderClasses from './MermaidFlowBuilderClasses'
import { loadMermaidFlowGrammar, parseMermaidFlowSource } from './MermaidFlowDoc'
import type { MermaidFlowEdit } from './MermaidOracle'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let source: string
let host: HTMLElement
let root: Root
let edit: jest.Mock<Promise<boolean>, [MermaidFlowEdit]>

function render(query = '', disabled = false) {
  const { reading } = parseMermaidFlowSource(source)
  root.render(<MermaidFlowBuilderClasses classes={reading!.classes} disabled={disabled} query={query} edit={edit} />)
}

beforeAll(() => loadMermaidFlowGrammar())
beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  source = [
    'flowchart LR',
    '  A:::notice --> B',
    '  classDef notice color:#e00,stroke-dasharray:5\\,3',
    '  classDef quiet fill:#eee',
  ].join('\n')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  edit = jest.fn(async (operation: MermaidFlowEdit) => {
    const parsed = parseMermaidFlowSource(source)
    const plan = operation(parsed, parsed.reading!)
    if (!plan.ok) {
      return false
    }
    source = plan.text
    render()
    return true
  })
  act(() => render())
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (element) => element.getAttribute('aria-label') === label || element.textContent === label,
  )!
function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
async function expand() {
  await act(async () => {
    host.querySelector('summary')!.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

it('starts collapsed and searches by class name or declaration without changing the diagram', async () => {
  expect(host.querySelector('summary')?.textContent).toBe('Styles (2)')
  expect(host.querySelector('details')?.open).toBe(false)
  expect(host.querySelector('li')).toBeNull()
  await expand()
  act(() => render('#eee'))
  expect(host.querySelectorAll('li')).toHaveLength(1)
  expect(host.querySelector('li')?.textContent).toContain('quiet')
  act(() => render('NOTICE', true))
  expect(button('Edit style notice').disabled).toBe(true)
  expect(button('+ Add style').disabled).toBe(true)
  try {
    await act(() => changeLanguage('tr'))
    act(() => render('FILL'))
    expect(host.querySelectorAll('li')).toHaveLength(1)
    expect(host.querySelector('li')?.textContent).toContain('quiet')
  } finally {
    await act(() => changeLanguage('en-US'))
  }
  expect(edit).not.toHaveBeenCalled()
})

it('retains invalid declarations, protects existing names on create, and allows correction and retry', async () => {
  const before = source
  await expand()
  act(() => button('+ Add style').click())
  const id = host.querySelector('input')!
  const declarations = host.querySelector('textarea')!
  act(() => type(id, 'quiet'))
  act(() => type(declarations, 'broken'))
  expect(button('Create style').disabled).toBe(true)
  act(() => type(id, 'active'))
  await act(async () => button('Create style').click())
  expect(source).toBe(before)
  expect(id.value).toBe('active')
  expect(declarations.value).toBe('broken')
  expect(host.querySelector('[role=status]')?.textContent).toContain('could not be saved')
  act(() => type(declarations, 'fill:#e3f2fd,stroke:#1565c0'))
  await act(async () => button('Create style').click())
  expect(source).toContain('classDef active fill:#e3f2fd,stroke:#1565c0')
  expect(button('Edit style active')).toBeTruthy()
  expect(host.querySelector('textarea')).toBeNull()
})

it('updates only the selected definition, escaping literal commas and avoiding derived text styles', async () => {
  const before = source
  await expand()
  act(() => button('Edit style notice').click())
  expect(host.querySelector('input')?.readOnly).toBe(true)
  const declarations = host.querySelector('textarea')!
  expect(declarations.value).toBe('color:#e00,stroke-dasharray:5\\,3')
  expect(button('Save style').disabled).toBe(true)
  act(() => type(declarations, declarations.value.replace('#e00', '#770000')))
  await act(async () => button('Save style').click())
  expect(source).toBe(before.replace('#e00', '#770000'))
})
