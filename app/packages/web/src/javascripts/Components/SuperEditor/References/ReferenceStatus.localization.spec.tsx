/** @jest-environment jsdom */

import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHeadlessEditor } from '@lexical/headless'
import { LinkNode } from '@lexical/link'
import { $isListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createTableNode, TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $getRoot } from 'lexical'
import type { SNNote } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $setFigureCaption } from '../Captions/captionIndex'
import { CaptionManager } from '../Captions/CaptionManager'
import { CrossReferenceTools } from './CrossReferenceTools'

let editor: ReturnType<typeof createHeadlessEditor>
const note = { uuid: 'note', getAppDomainValue: () => undefined } as unknown as SNNote

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [editor] }))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => ({ items: { findItem: () => note } }) }))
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
  default: ({
    actions,
    children,
  }: {
    actions: { label: string; onClick: () => void; disabled?: boolean }[]
    children: ReactNode
  }) => (
    <div>
      {children}
      {actions.map(({ label, onClick, disabled }) => (
        <button key={label} onClick={onClick} disabled={disabled}>
          {label}
        </button>
      ))}
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeAll(() => initializeI18n())
beforeEach(async () => {
  await changeLanguage('en-US')
  editor = createHeadlessEditor({ nodes: [LinkNode, ListNode, ListItemNode, TableNode, TableRowNode, TableCellNode] })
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

it('relocalizes the caption notice without rebuilding the saved index', async () => {
  editor.update(
    () => {
      const table = $createTableNode()
      $getRoot().append(table)
      $setFigureCaption(table.getKey(), 'Author caption')
    },
    { discrete: true },
  )

  await act(async () => root.render(<CaptionManager editable />))
  await click('Manage captions')
  await click('Create or refresh table of captions')
  const notice = container.querySelector('[role="status"]')
  expect(notice?.textContent).toBe('The caption index was updated in the note.')
  const saved = editor.getEditorState().toJSON()

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="status"]')).toBe(notice)
  expect(notice?.textContent).toBe('A lista de legendas foi atualizada na nota.')
  expect(editor.getEditorState().toJSON()).toEqual(saved)

  await act(() => changeLanguage('ar'))
  const label = `جدول ${new Intl.NumberFormat('ar').format(1)}`
  expect(container.querySelector('li')?.textContent).toContain(label)
  expect(editor.getEditorState().toJSON()).toEqual(saved)

  await click('إنشاء فهرس التسميات التوضيحية أو تحديثه')
  expect(editor.getEditorState().read(() => $getRoot().getChildren().find($isListNode)?.getTextContent())).toBe(
    `${label} — Author caption`,
  )
})

it('relocalizes the cursor prompt and refresh result without rerunning the action', async () => {
  await act(async () => root.render(<CrossReferenceTools note={note} editable />))
  await click('Insert cross-reference')
  const notice = container.querySelector('[role="status"]')
  expect(notice?.textContent).toBe('Place the cursor in the note to insert a reference.')

  await act(() => changeLanguage('pt-PT'))
  expect(notice?.textContent).toBe('Coloque o cursor na nota para inserir uma referência.')
  await click('Atualizar referências cruzadas')
  expect(notice?.textContent).toBe('Atualizadas (0) · Em falta (0)')
  const update = jest.spyOn(editor, 'update')
  try {
    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('[role="status"]')).toBe(notice)
    expect(notice?.textContent).toBe('Updated (0) · Missing (0)')
    expect(update).not.toHaveBeenCalled()
  } finally {
    update.mockRestore()
  }
})
