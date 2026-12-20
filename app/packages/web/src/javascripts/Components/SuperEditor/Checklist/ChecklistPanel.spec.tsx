/** @jest-environment jsdom */
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Toolbar } from '@ariakit/react'
import { createHeadlessEditor } from '@lexical/headless'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createTextNode, $getRoot, $createParagraphNode, $setSelection } from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ChecklistPanel } from './ChecklistPanel'
import { InsertChecklistTotalButton } from './ChecklistTotalsPlugin'
import { CHECKLIST_DUE_ACTION_ATTR } from './ChecklistDueControls'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $getChecklistPersonalTicks, $setChecklistPersonalTick, $isChecklistPerPerson } from './checklistPersonalTicks'
import {
  $getChecklistFlags,
  $getChecklistTodoId,
  $setChecklistFlags,
  $setChecklistTodoId,
} from '../Lexical/Nodes/ChecklistItemNode'

jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
}))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
  MediaQueryBreakpoints: { md: 'min-md' },
}))

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: jest.fn() }))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplicationOrNull: jest.fn(() => undefined) }))
jest.mock('@/Components/Comments/CommentsPanel', () => ({
  __esModule: true,
  default: ({ anchor }: { anchor?: { todoId: string } }) => (
    <div data-comment-target={anchor?.todoId ?? 'whole-note'} />
  ),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const flushChanges = jest.fn()
const openReview = jest.fn()
beforeAll(() => {
  initializeI18n()
})
beforeEach(async () => {
  await changeLanguage('en-US')
  jest.mocked(useApplicationOrNull).mockReturnValue(undefined)
  flushChanges.mockClear()
  openReview.mockClear()
})

function Sections() {
  const [section, setSection] = useState<'checklist' | 'review'>('checklist')
  return (
    <Toolbar className="super-toolbar">
      <ChecklistPanel
        note={{ uuid: 'note-1' } as never}
        activeSection={section}
        onOpenReview={() => {
          openReview()
          setSection('review')
        }}
        flushChanges={flushChanges}
      />
    </Toolbar>
  )
}

it('retains the total target across keyboard focus and closes the popover when editing stops', async () => {
  const editor = createHeadlessEditor({ namespace: 'total-focus', nodes: [ListNode, ListItemNode] })
  editor.update(
    () => {
      const item = $createListItemNode(false).append($createTextNode('Item'))
      $getRoot().append($createListNode('check').append(item))
      item.selectEnd()
    },
    { discrete: true },
  )
  jest.spyOn(editor, 'getRootElement').mockReturnValue(null)
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(
        <Toolbar>
          <InsertChecklistTotalButton />
        </Toolbar>,
      ),
    )
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Insert checklist total"]')!
    await act(async () => {
      trigger.focus()
      editor.update(() => $setSelection(null), { discrete: true })
    })
    await act(async () => trigger.click())
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const insert = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Insert live total',
    )
    expect(insert?.disabled).toBe(false)
    await act(async () => editor.setEditable(false))
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-disabled')).toBe('true')
    expect(container.contains(insert!)).toBe(false)
    await act(async () => trigger.click())
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('does not assign a task identity after readonly changes before a queued comment-target update', async () => {
  const editor = createHeadlessEditor({
    namespace: 'panel-deferred',
    nodes: [ListNode, ListItemNode],
    onError: (error) => {
      throw error
    },
  })
  editor.update(
    () =>
      $getRoot().append(
        $createListNode('check').append($createListItemNode(false).append($createTextNode('Legacy task'))),
      ),
    { discrete: true },
  )
  editor.update(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.selectEnd(), { discrete: true })
  jest.spyOn(editor, 'getRootElement').mockReturnValue(null)
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<Sections />))
  const originalUpdate = editor.update.bind(editor)
  let pending: (() => void) | undefined
  const queuedUpdate = jest.spyOn(editor, 'update').mockImplementation((callback) => {
    pending = callback
  })
  await act(async () =>
    [...container.querySelectorAll('button')]
      .find((button) => button.getAttribute('aria-label') === 'Item comments')!
      .click(),
  )
  expect(pending).toBeDefined()
  await act(async () => {
    editor.setEditable(false)
    originalUpdate(() => pending!(), { discrete: true })
  })
  editor.getEditorState().read(() => {
    expect(
      $getChecklistTodoId(($getRoot().getFirstChild() as ListNode).getFirstChild() as ListItemNode),
    ).toBeUndefined()
  })
  expect(container.querySelector('[data-comment-target]')).toBeNull()
  expect(openReview).not.toHaveBeenCalled()
  queuedUpdate.mockRestore()
  await act(async () => root.unmount())
  container.remove()
})

it('shows only the current task controls, pins without reordering, and follows caret-only changes', async () => {
  const editor = createHeadlessEditor({
    namespace: 'panel',
    nodes: [ListNode, ListItemNode],
    onError: (error) => {
      throw error
    },
  })
  editor.update(
    () => {
      const list = $createListNode('check')
      const first = $createListItemNode(false).append($createTextNode('First task'))
      const second = $createListItemNode(false).append($createTextNode('Important task'))
      $setChecklistTodoId(first, 'todo-first')
      $setChecklistTodoId(second, 'todo-important')
      $setChecklistFlags(second, { priority: 'high' })
      list.append(first, second)
      $getRoot().append(list)
    },
    { discrete: true },
  )
  editor.update(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.selectEnd(), { discrete: true })
  jest.spyOn(editor, 'getRootElement').mockReturnValue(null)
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<Sections />))
  const dropdown = (label: string) =>
    [...container.querySelectorAll<HTMLElement>('[role="combobox"]')].find(
      (button) => document.getElementById(button.getAttribute('aria-labelledby')!)?.textContent === label,
    )
  expect(container.querySelectorAll('[role="combobox"]')).toHaveLength(2)
  expect(dropdown('Priority for First task')).toBeDefined()
  const groups = [...container.querySelectorAll('.super-toolbar-group')]
  expect(groups.map((group) => group.querySelector(':scope > span')?.textContent)).toEqual([
    'Selected checklist item',
    'Item settings',
    'Organize',
  ])
  for (const group of groups) {
    const commands = group.querySelector(':scope > .super-ribbon-commands')!
    expect(commands.children).toHaveLength(3)
    expect(group.classList.contains('flex-shrink-0')).toBe(true)
    expect(group.querySelectorAll('svg').length).toBeGreaterThanOrEqual(3)
  }
  const schedule = container.querySelector<HTMLButtonElement>('[aria-label="Due date and recurrence…"]')!
  const toolbar = schedule.closest('.super-toolbar')!
  Object.defineProperty(toolbar, 'scrollWidth', { value: 800 })
  Object.defineProperty(toolbar, 'clientWidth', { value: 320 })
  schedule.scrollIntoView = jest.fn()
  await act(async () => schedule.focus())
  expect(schedule.scrollIntoView).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
  const item = document.createElement('li')
  item.innerHTML = `<ul><li><div class="checklist-due-shell"><button ${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"></button></div></li></ul>
    <div class="checklist-due-shell"><button ${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"></button></div>`
  const open = jest.fn()
  item.querySelector(':scope > .checklist-due-shell button')!.addEventListener('click', open)
  const element = jest.spyOn(editor, 'getElementByKey').mockReturnValue(item)
  await act(async () => schedule.click())
  expect(open).toHaveBeenCalledTimes(1)
  expect(element).toHaveBeenCalledWith(
    editor.getEditorState().read(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.getKey()),
  )
  element.mockRestore()
  expect(container.textContent).not.toContain('Important task')
  const firstRow = container
  flushChanges.mockClear()
  await act(async () =>
    [...firstRow.querySelectorAll('button')]
      .find((button) => button.getAttribute('aria-label') === 'Pin item')!
      .click(),
  )
  editor.getEditorState().read(() => {
    const list = $getRoot().getFirstChild() as ListNode
    expect(list.getFirstChild()?.getTextContent()).toBe('First task')
    expect($getChecklistFlags(list.getFirstChild() as ListItemNode).pinned).toBe(true)
  })
  expect(flushChanges).toHaveBeenCalledTimes(1)
  await act(async () =>
    editor.update(() => ($getRoot().getFirstChild() as ListNode).getLastChild()!.selectEnd(), { discrete: true }),
  )
  expect(dropdown('Priority for Important task')).toBeDefined()
  expect(dropdown('Priority for First task')).toBeUndefined()
  // A dropdown may take focus; a null selection must retain its target.
  await act(async () => editor.update(() => $setSelection(null), { discrete: true }))
  expect(dropdown('Priority for Important task')).toBeDefined()
  await act(async () =>
    editor.update(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.selectEnd(), { discrete: true }),
  )
  await act(async () =>
    [...firstRow.querySelectorAll('button')]
      .find((button) => button.getAttribute('aria-label') === 'Item comments')!
      .click(),
  )
  expect(openReview).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[data-comment-target]')).toBeNull()
  expect(container.querySelector('[aria-label="Checklist tasks"]')?.hasAttribute('hidden')).toBe(true)
  expect(container.querySelector('[aria-label="Review comments"]')).toBeNull()
  await act(async () => editor.setEditable(false))
  expect(
    [...container.querySelectorAll<HTMLButtonElement>('[role="combobox"]')].every((select) => select.disabled),
  ).toBe(true)
  await act(async () => {
    editor.setEditable(true)
    editor.update(
      () => {
        const paragraph = $createParagraphNode().append($createTextNode('Outside tasks'))
        $getRoot().append(paragraph)
        paragraph.selectEnd()
      },
      { discrete: true },
    )
  })
  expect(container.querySelector('[aria-label="Selected checklist item"]')).toBeNull()
  expect(container.textContent).toContain('Place the cursor')
  await act(async () =>
    editor.update(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.selectEnd(), { discrete: true }),
  )
  await act(async () =>
    editor.update(
      () => {
        $setSelection(null)
        ;($getRoot().getFirstChild() as ListNode).getFirstChild()!.remove()
      },
      { discrete: true },
    ),
  )
  expect(container.querySelector('[aria-label="Selected checklist item"]')).toBeNull()
  await act(async () => root.unmount())
  container.remove()
})

it('shows every personal tick, lets you toggle only yours, and preserves shared completion', async () => {
  let userUuid = 'alice'
  jest.mocked(useApplicationOrNull).mockReturnValue({
    sessions: { getUser: () => ({ uuid: userUuid }) },
    contacts: {
      findContact: (userId: string) => ({
        name: userId === 'bob' ? 'Bob' : 'Alice',
      }),
    },
  } as never)
  const editor = createHeadlessEditor({
    nodes: [ListNode, ListItemNode],
    onError: (error) => {
      throw error
    },
  })
  editor.update(
    () => {
      const item = $createListItemNode(false).append($createTextNode('Review release'))
      $setChecklistTodoId(item, 'todo-release')
      $setChecklistPersonalTick(item, 'bob', true)
      $getRoot().append($createListNode('check').append(item))
    },
    { discrete: true },
  )
  editor.update(() => ($getRoot().getFirstChild() as ListNode).getFirstChild()!.selectEnd(), { discrete: true })
  jest.spyOn(editor, 'getRootElement').mockReturnValue(null)
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Sections />))
    const tick = () => container.querySelector<HTMLButtonElement>('[aria-label="Complete Review release"]')!
    const mode = container.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(mode.textContent).toContain('Single tick')
    expect(container.textContent).not.toContain('Ticked by Bob')
    await act(async () => mode.click())
    const before = editor.getEditorState().toJSON()
    await act(async () => {
      await changeLanguage('pt-PT')
    })
    expect(container.querySelector('[aria-label="Item selecionado da lista de verificação"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Concluir Review release"]')).not.toBeNull()
    expect(container.querySelector('[role="combobox"]')).toBe(mode)
    expect(mode.getAttribute('aria-expanded')).toBe('true')
    const list = document.getElementById(mode.getAttribute('aria-controls')!)!
    expect(container.contains(list)).toBe(false)
    expect(list.classList.contains('srn-ribbon-popup')).toBe(true)
    expect(list.querySelector('[role="option"][aria-selected="true"]')).not.toBeNull()
    expect(mode.textContent).toContain('Marcação única')
    expect(editor.getEditorState().toJSON()).toEqual(before)
    await act(async () =>
      [...document.querySelectorAll<HTMLElement>('[role="option"]')]
        .find((option) => option.textContent === 'Uma marcação por pessoa')!
        .click(),
    )
    expect(container.textContent).toContain('Quem assinalou: Bob')
    await act(async () => {
      await changeLanguage('en-US')
    })
    editor
      .getEditorState()
      .read(() =>
        expect($isChecklistPerPerson(($getRoot().getFirstChild() as ListNode).getFirstChild() as ListItemNode)).toBe(
          true,
        ),
      )
    expect(container.textContent).toContain('Ticked by Bob')
    flushChanges.mockClear()
    await act(async () => tick().click())
    expect(tick().getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelectorAll('[aria-label="Selected checklist item"]')).toHaveLength(1)
    expect(container.textContent).toContain('Ticked by You and Bob')
    expect(flushChanges).toHaveBeenCalledTimes(1)
    await act(async () => tick().click())
    editor.getEditorState().read(() => {
      const item = ($getRoot().getFirstChild() as ListNode).getFirstChild() as ListItemNode
      expect($getChecklistPersonalTicks(item)).toEqual(['bob'])
      expect(item.getChecked()).toBe(false)
    })
    userUuid = 'different-account'
    await act(async () => tick().click())
    editor
      .getEditorState()
      .read(() =>
        expect(
          $getChecklistPersonalTicks(($getRoot().getFirstChild() as ListNode).getFirstChild() as ListItemNode),
        ).toEqual(['bob']),
      )
    await act(async () => editor.setEditable(false))
    expect(tick().getAttribute('aria-disabled')).toBe('true')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it.each([false, true])(
  'organizes from individual ribbon buttons after toolbar focus, respecting latest readonly=%s',
  async (readOnly) => {
    const editor = createHeadlessEditor({
      namespace: 'organize-panel',
      nodes: [ListNode, ListItemNode],
      onError: (error) => {
        throw error
      },
    })
    editor.update(
      () => {
        const done = $createListItemNode(true).append($createTextNode('Done'))
        $getRoot().append(
          $createListNode('check').append(done, $createListItemNode(false).append($createTextNode('Open'))),
        )
        done.selectStart()
      },
      { discrete: true },
    )
    jest.spyOn(editor, 'getRootElement').mockReturnValue(null)
    jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<Sections />))
    const organization = container.querySelector('[aria-label="Checklist organization"]')!
    const buttons = [...organization.querySelectorAll('button')]
    expect(buttons.map((button) => button.getAttribute('aria-disabled') === 'true')).toEqual([true, false, false])
    expect([...organization.querySelectorAll('button')].map((node) => node.getAttribute('aria-label'))).toEqual([
      'Move completed tasks to the end of the selection',
      'Move completed tasks to the end of the heading section',
      'Move this section’s completed tasks to a separate section',
    ])
    expect([...organization.querySelectorAll('button')].map((node) => node.textContent)).toEqual([
      'Selection',
      'Section',
      'Completed',
    ])
    // Losing the editor selection to a ribbon control must retain the range the
    // command was opened for, but never retain an obsolete edit permission.
    await act(async () => editor.update(() => $setSelection(null), { discrete: true }))
    if (readOnly) {
      await act(async () => editor.setEditable(false))
      expect(buttons.every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true)
    }
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Move completed tasks to the end of the heading section"]')!
        .click(),
    )
    editor
      .getEditorState()
      .read(() =>
        expect(($getRoot().getFirstChild() as ListNode).getChildren().map((node) => node.getTextContent())).toEqual(
          readOnly ? ['Done', 'Open'] : ['Open', 'Done'],
        ),
      )
    expect(container.querySelector('[role="menuitem"]')).toBeNull()
    if (!readOnly) {
      expect(flushChanges).toHaveBeenCalled()
      expect(buttons[1].getAttribute('aria-disabled')).toBe('true')
      expect(buttons[2].getAttribute('aria-disabled')).not.toBe('true')
    }
    await act(async () => root.unmount())
    container.remove()
  },
)
