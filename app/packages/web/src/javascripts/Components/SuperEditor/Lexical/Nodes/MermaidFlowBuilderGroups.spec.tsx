/** @jest-environment jsdom */
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { loadMermaidFlowGrammar, parseMermaidFlowSource } from './MermaidFlowDoc'
import MermaidFlowBuilderGroups from './MermaidFlowBuilderGroups'
import type { MermaidFlowEdit } from './MermaidOracle'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const fixture = [
  'flowchart LR',
  '  subgraph outer[Plan]',
  '    A[Collect inputs]',
  '    subgraph inner[Delivery]',
  '      direction BT',
  '      B[Deploy]',
  '    end',
  '  end',
  '  C[Outside]',
].join('\n')
let source: string
let host: HTMLElement
let root: Root
let edit: jest.Mock<void, [MermaidFlowEdit]>

function render(query = '', disabled = false) {
  const parsed = parseMermaidFlowSource(source)
  root.render(
    <MermaidFlowBuilderGroups
      reading={parsed.reading!}
      document={parsed}
      disabled={disabled}
      query={query}
      edit={edit}
    />,
  )
}

beforeAll(() => loadMermaidFlowGrammar())
beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  source = fixture
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  edit = jest.fn((operation: MermaidFlowEdit) => {
    const parsed = parseMermaidFlowSource(source)
    const plan = operation(parsed, parsed.reading!)
    if (!plan.ok) {
      throw Error(plan.reason)
    }
    source = plan.text
    render()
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

it('shows source order, nested membership and local directions, including on a member search', () => {
  const groups = () => [...host.querySelectorAll('li')].map((row) => row.getAttribute('aria-label'))
  expect(groups()).toEqual(['Group outer', 'Group inner'])
  expect(host.querySelector('[aria-label="Group outer"]')?.textContent).toContain('Members: 2')
  expect(host.querySelector('[aria-label="Group inner"]')?.textContent).toContain('In outer')
  act(() => render('Deploy'))
  expect(groups()).toEqual(['Group inner'])
  const direction = host.querySelector<HTMLSelectElement>('[aria-label="Direction of group inner"]')!
  expect(direction.value).toBe('BT')
  act(() => {
    direction.value = ''
    direction.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(source).toBe(fixture.replace('      direction BT\n', ''))
})

it('creates a nested group from selected direct members, retitles it, then ungroups it while preserving each node', () => {
  act(() => button('+ Add group').click())
  act(() => type(host.querySelector<HTMLInputElement>('input:not([type="checkbox"])')!, 'Review'))
  const parent = [...host.querySelectorAll('select')].find((select) =>
    select.parentElement?.textContent?.startsWith('Parent group'),
  )!
  act(() => {
    parent.value = 'outer'
    parent.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const members = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  expect(members.map((input) => input.parentElement?.textContent)).toEqual(['Collect inputs (A)'])
  act(() => members[0].click())
  act(() => button('Create group').click())
  const reading = () => parseMermaidFlowSource(source).reading!
  expect(reading().groups.find((group) => group.id === 'G1')).toMatchObject({ title: 'Review', nodes: ['A'] })
  expect(reading().groups.find((group) => group.id === 'outer')?.nodes).toContain('G1')
  act(() => button('Rename group G1').click())
  act(() => type(host.querySelector<HTMLTextAreaElement>('[aria-label="Title of group G1"]')!, 'Review queue'))
  act(() => button('Save').click())
  expect(reading().groups.find((group) => group.id === 'G1')?.title).toBe('Review queue')
  act(() => button('Remove group G1').click())
  expect(
    reading()
      .groups.find((group) => group.id === 'outer')
      ?.nodes.sort(),
  ).toEqual(['A', 'inner'])
  expect(
    reading()
      .nodes.map((node) => node.id)
      .sort(),
  ).toEqual(['A', 'B', 'C'])
})

it('keeps a refused creation draft and blocks edits when the builder is disabled', () => {
  edit.mockImplementation(() => {})
  act(() => button('+ Add group').click())
  const input = host.querySelector<HTMLInputElement>('input:not([type="checkbox"])')!
  act(() => type(input, 'My group'))
  act(() => button('Create group').click())
  expect(input.isConnected).toBe(true)
  expect(input.value).toBe('My group')
  act(() => render('', true))
  expect(button('Create group').disabled).toBe(true)
  expect(button('Remove group outer').disabled).toBe(true)
  expect(host.querySelector<HTMLSelectElement>('[aria-label="Direction of group outer"]')?.disabled).toBe(true)
  act(() => button('Remove group outer').click())
  expect(edit).toHaveBeenCalledTimes(1)
})

it('edits multiline group titles as readable text without dropping their quotes or line breaks', () => {
  source = fixture.replace('inner[Delivery]', 'inner["Ship #quot;A#quot;<br/>Next"]')
  act(() => render())
  act(() => button('Rename group inner').click())
  const input = host.querySelector<HTMLTextAreaElement>('[aria-label="Title of group inner"]')!
  expect(input.value).toBe('Ship "A"\nNext')
  act(() => type(input, input.value + ' step'))
  act(() => button('Save').click())
  expect(source).toContain('inner["Ship #quot;A#quot;<br/>Next step"]')
})
