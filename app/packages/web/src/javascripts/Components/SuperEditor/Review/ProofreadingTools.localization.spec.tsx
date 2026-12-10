/** @jest-environment jsdom */

import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHeadlessEditor } from '@lexical/headless'
import { $createHeadingNode, HeadingNode } from '@lexical/rich-text'
import { $createTableNodeWithDimensions, TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $createParagraphNode, $createTextNode, $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { runOneShotCompletion } from '@/Assistant/selectionActions'
import { ProofreadingTools } from './ProofreadingTools'

let mockEditor: ReturnType<typeof createHeadlessEditor>

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ identifier: 'writing-test', sessions: { getUser: () => undefined } }),
}))
jest.mock('@/Assistant/selectionActions', () => ({
  getSelectionAIAvailability: () => ({ available: true }),
  runOneShotCompletion: jest.fn(),
}))
jest.mock('../Plugins/ToolbarPlugin/ToolbarButton', () => ({
  __esModule: true,
  default: ({ name, onSelect }: { name: ReactNode; onSelect: () => void }) => (
    <button onClick={onSelect}>{name}</button>
  ),
}))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeAll(() => initializeI18n())
beforeEach(async () => {
  await changeLanguage('en-US')
  mockEditor = createHeadlessEditor({ nodes: [HeadingNode, TableNode, TableRowNode, TableCellNode] })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)
  expect(button).toBeDefined()
  await act(async () => button?.click())
}

async function openReview() {
  await act(async () => root.render(<ProofreadingTools />))
  await click('Proofreading and accessibility')
}

it('relocalizes existing accessibility suggestions and their plural count', async () => {
  mockEditor.update(
    () => {
      $getRoot().append(
        $createHeadingNode('h2').append($createTextNode('Author heading')),
        $createTableNodeWithDimensions(2, 2, false),
      )
    },
    { discrete: true },
  )

  await openReview()
  await click('Check on this device')
  const count = container.querySelector('[role="status"]')
  expect(count?.textContent).toBe('2 suggestions')

  await act(() => changeLanguage('es'))
  expect(container.querySelector('[role="status"]')).toBe(count)
  expect(count?.textContent).toBe('2 sugerencias')
  expect(container.textContent).toContain('Este encabezado salta un nivel.')
  expect(container.textContent).toContain('Marca la primera fila como encabezado de la tabla')

  await act(() => changeLanguage('ru'))
  expect(count?.textContent).toBe('2 предложения')
})

it('formats the provider review limit for the active language', async () => {
  mockEditor.update(() => $getRoot().append($createParagraphNode().append($createTextNode('x'.repeat(14001)))), {
    discrete: true,
  })

  await openReview()
  await click('Check with Assistant')
  expect(container.textContent).toContain('Assistant proofreading was limited to the first 14,000 characters.')
  await act(() => changeLanguage('de'))
  expect(container.textContent).toContain(
    'Die Prüfung mit dem Assistenten war auf die ersten 14.000 Zeichen beschränkt.',
  )
  expect(runOneShotCompletion).not.toHaveBeenCalled()
})

it('relocalizes proofreading language names while preserving the choice sent to the provider', async () => {
  mockEditor.update(() => $getRoot().append($createParagraphNode().append($createTextNode('Original note text.'))), {
    discrete: true,
  })
  const provider = jest.mocked(runOneShotCompletion)
  provider.mockResolvedValueOnce('[]')
  await openReview()
  const picker = container.querySelector('select')!
  expect(picker.value).toBe('auto')

  try {
    await act(async () => {
      picker.value = 'pt-PT'
      picker.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(() => changeLanguage('fr'))
    const names = new Intl.DisplayNames('fr', { type: 'language' })
    expect(container.querySelector('select')).toBe(picker)
    expect(picker.value).toBe('pt-PT')
    expect(picker.querySelector('option[value="en"]')?.textContent).toBe(names.of('en'))
    expect(picker.selectedOptions[0].textContent).toBe(names.of('pt-PT'))

    await click('Vérifier avec l’Assistant')
    expect(provider).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      expect.stringContaining('European Portuguese. Check only'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  } finally {
    localStorage.removeItem(JSON.stringify(['srn.writing-review', 'writing-test', 'offline']))
  }
})
