/**
 * @jest-environment jsdom
 *
 * VANISH GUARD for the checklist bulk-completion group (task t91).
 *
 * A toolbar group in this file has twice been added, typechecked clean, passed
 * its unit tests — and then silently failed to render, because the group-level
 * "drop groups with nothing renderable" filter in ToolbarPlugin deleted a group
 * whose buttons were all special-cased. Green tsc + green logic tests are
 * therefore NOT evidence that a toolbar button exists.
 *
 * This test mounts the REAL ToolbarPlugin (inside the real composer) and asserts
 * all seven commands survive configuration, tab filtering and grouping.
 */
import { act, useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { registerRichText } from '@lexical/rich-text'
import { $createListItemNode, $createListNode, $isListItemNode, ListItemNode, ListNode } from '@lexical/list'
import { TabIndentationPlugin } from '../TabIndentationPlugin'
import {
  $createTextNode,
  $getRoot,
  $createParagraphNode,
  $setSelection,
  $createNodeSelection,
  LexicalEditor,
} from 'lexical'
import { createRoot, Root } from 'react-dom/client'
import {
  ContentType,
  DecryptedPayload,
  FillItemContent,
  LocalPrefDefaults,
  type NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  PrefDefaults,
  PrefKey,
  SNNote,
} from '@standardrednotes/snjs'
import { BlocksEditorComposer } from '../../BlocksEditorComposer'
import ToolbarPlugin from './ToolbarPlugin'
import { ChecklistTotalsPlugin } from '../../Checklist/ChecklistTotalsPlugin'
import { $calculateChecklistTotals } from '../../Checklist/checklistTotals'
import ApplicationProvider from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'

jest.mock('@/Components/Comments/CommentsPanel', () => ({
  __esModule: true,
  default: ({ anchor }: { anchor?: { todoId: string } }) => (
    <input aria-label="Comment draft" data-comment-target={anchor?.todoId ?? 'note'} />
  ),
}))

let editor: LexicalEditor
function CaptureEditor() {
  const [current] = useLexicalComposerContext()
  useEffect(() => {
    editor = current
    return registerRichText(current)
  }, [current])
  return null
}

// Desktop layout; `alwaysShowToolbar` (below) then docks the full ribbon, which
// is the surface the three buttons live on.
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: (query: string) => query === 'min-md',
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm', md: 'md' },
  MediaQueryBreakpoints: { md: 'min-md' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
/**
 * Mounting the real 5000-line ToolbarPlugin in jsdom costs several seconds per
 * test, and under a full parallel `yarn test` run it crossed jest's 5s default and
 * failed as a TIMEOUT rather than an assertion — a flake that reads exactly like a
 * broken toolbar. Six specs in this directory mount it, so the cause is shared and
 * the timeout is raised in all of them (precedent: the Collaboration integration
 * specs). This is headroom for a slow mount, not a wait for anything async.
 */
jest.setTimeout(30000)

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = new SNNote(
  new DecryptedPayload<NoteContent>(
    {
      uuid: 'note-1',
      content_type: ContentType.TYPES.Note,
      content: FillItemContent<NoteContent>({ title: 'Checklist', text: '' }),
      ...PayloadTimestampDefaults(),
    },
    PayloadSource.Constructor,
  ),
)

const fakeApp = {
  // Docks the ribbon so every group renders (rather than the floating
  // selection mini-toolbar).
  getPreference: (key: string, fallback: unknown) => {
    if (key === PrefKey.AlwaysShowSuperToolbar) {
      return true
    }
    return PrefDefaults[key as PrefKey] ?? fallback
  },
  preferences: {
    getLocalValue: (key: string, fallback: unknown) => LocalPrefDefaults[key as never] ?? fallback,
    setLocalValue: () => undefined,
  },
  addEventObserver: () => () => undefined,
  addAndroidBackHandlerEventListener: () => () => undefined,
  setAndroidBackHandlerFallbackListener: () => undefined,
  addNativeMobileEventListener: () => () => undefined,
  // Render authorization (useItemAuthorization) subscribes to these on mount.
  isAuthorizedToRenderItem: () => true,
  vaultLocks: { addEventObserver: () => () => undefined },
  sessions: { getUser: () => ({ uuid: 'alice' }), isCurrentSessionReadOnly: () => false },
  vaults: { getItemVault: () => undefined },
  items: {
    findItem: () => note,
    streamItems: () => () => undefined,
    addObserver: () => () => undefined,
  },
  keyboardService: { addCommandHandler: () => () => undefined },
} as never

let container: HTMLElement
let root: Root

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  Element.prototype.animate = (() => ({
    finished: Promise.resolve(),
    cancel: () => undefined,
  })) as unknown as typeof Element.prototype.animate
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

const mount = async (withChecklist = true, readonly = false, selectChecklist = true) => {
  await act(async () => {
    root.render(
      <ApplicationProvider application={fakeApp}>
        <AndroidBackHandlerProvider application={fakeApp}>
          <BlocksEditorComposer
            readonly={readonly}
            initialValue={() => {
              if (withChecklist) {
                const item = $createListItemNode(false).append($createTextNode('Task'))
                $getRoot().append($createListNode('check').append(item))
                if (selectChecklist) {
                  item.selectEnd()
                }
              } else {
                $getRoot().append($createParagraphNode())
              }
            }}
          >
            <ToolbarPlugin noteUuid={note.uuid} note={note} />
            <ListPlugin />
            <TabIndentationPlugin />
            <ChecklistTotalsPlugin />
            <CaptureEditor />
          </BlocksEditorComposer>
        </AndroidBackHandlerProvider>
      </ApplicationProvider>,
    )
    await Promise.resolve()
  })
  if (withChecklist && !readonly && selectChecklist) {
    await clickTab('Checklist')
  }
}

const checklistGroup = () => container.querySelector('[role="group"][aria-label="Checklist"]')

describe('checklist bulk-completion toolbar group renders', () => {
  it('puts the Checklist group in the real rendered toolbar', async () => {
    await mount()
    expect(checklistGroup()).not.toBeNull()
  })

  it('renders completion, level and settings buttons inside that group', async () => {
    await mount()
    const group = checklistGroup()
    expect(group).not.toBeNull()
    const buttons = group!.querySelectorAll('button')
    expect(buttons).toHaveLength(7)
    expect(
      Array.from(buttons)
        .slice(0, 3)
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Mark all items completed', 'Mark selected items completed', 'Mark selected items not completed'])
    const stacks = group!.querySelectorAll('.super-ribbon-commands')
    expect(
      Array.from(stacks, (stack) => Array.from(stack.querySelectorAll('button'), (button) => button.textContent)),
    ).toEqual([
      ['Complete all', 'Complete selected', 'Reopen selected'],
      ['Indent', 'Outdent'],
      ['ΣTotal', 'Settings'],
    ])
    expect(group!.closest('.super-toolbar')?.classList.contains('overflow-x-auto')).toBe(true)
  })

  it('renders the group caption so the user can find it', async () => {
    await mount()
    expect(
      Array.from(checklistGroup()!.querySelectorAll('.super-toolbar-group > span'), (caption) => caption.textContent),
    ).toEqual(['Completion', 'Indentation', 'Tools'])
  })

  it('renders the buttons as reachable toolbar items rather than inert markup', async () => {
    await mount()
    const buttons = Array.from(checklistGroup()!.querySelectorAll('button'))
    // The caret is inside a real task, so the task-specific actions are ready.
    for (const button of buttons.slice(0, 3)) {
      expect(button.getAttribute('aria-disabled')).not.toBe('true')
      expect(button.hasAttribute('disabled')).toBe(false)
    }
    // The settings button is NOT one of them: most of what the subsection hosts
    // (the recurrence settings, Generate now) is note- or account-wide, so gating
    // it on a checklist under the caret would hide the controls that need none.
    const settingsButton = buttons[6]
    expect(settingsButton.getAttribute('aria-disabled')).not.toBe('true')
    expect(settingsButton.hasAttribute('disabled')).toBe(false)
  })

  // The second half of the failure mode — a button listed in `buttons` but
  // forgotten in the group's `layout`, so it renders nowhere while Customize
  // Toolbar still offers to hide it — used to be asserted here for the Checklist
  // group alone. Scoping it to one group is exactly why the same bug went
  // unnoticed in the Paragraph group (`changeCase`). It now lives in
  // ToolbarConfig.spec.ts's "group layout coverage", which holds for every group.
})

it.each([false, true])(
  'changes checklist levels using the ribbon and preserves checked states (multiple rows: %s)',
  async (multiple) => {
    await mount()
    await act(async () => {
      editor.update(
        () => {
          const list = $getRoot().getFirstChild() as ListNode
          const secondText = $createTextNode('Second')
          const thirdText = $createTextNode('Third')
          const second = $createListItemNode(true).append(secondText)
          const third = $createListItemNode(false).append(thirdText)
          list.append(second, third)
          const selection = secondText.select(0, 0)
          if (multiple) {
            selection.focus.set(thirdText.getKey(), 5, 'text')
          }
        },
        { discrete: true },
      )
    })

    const levels = () =>
      editor.getEditorState().read(() => {
        const rows: ListItemNode[] = []
        const visit = (list: ListNode) => {
          for (const row of list.getChildren()) {
            if (!$isListItemNode(row)) {
              continue
            }
            const nested = row.getFirstChild()
            if (nested instanceof ListNode) {
              visit(nested)
            } else {
              rows.push(row)
            }
          }
        }
        visit($getRoot().getFirstChild() as ListNode)
        return rows.map((row) => [row.getTextContent(), row.getIndent(), row.getChecked()])
      })
    const clickLevel = async (label: string) => {
      const button = checklistGroup()!.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!
      expect(button).not.toBeNull()
      await act(async () => {
        button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
        button.click()
      })
    }

    await clickLevel('Increase checklist level')
    expect(levels()).toEqual([
      ['Task', 0, false],
      ['Second', 1, true],
      ['Third', multiple ? 1 : 0, false],
    ])
    await clickLevel('Decrease checklist level')
    expect(levels()).toEqual([
      ['Task', 0, false],
      ['Second', 0, true],
      ['Third', 0, false],
    ])
  },
)

const findTab = (name: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === name)
const clickTab = async (name: string) => {
  await act(async () => {
    findTab(name)!.click()
  })
}

it('opens total settings from the ribbon and inserts a configured live document total', async () => {
  await mount()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Insert checklist total"]')!.click())
  const scope = document.querySelector<HTMLSelectElement>('[aria-label="Total scope"]')!
  expect(scope).not.toBeNull()
  await act(async () => {
    scope.value = 'document'
    scope.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const filter = document.querySelector<HTMLSelectElement>('[aria-label="Total completion filter"]')!
  await act(async () => {
    filter.value = 'done'
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const insert = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === 'Insert live total',
  )!
  await act(async () => insert.click())
  editor.getEditorState().read(() => {
    const field = ($getRoot().getLastChildOrThrow() as ListNode).getFirstChildOrThrow()
    expect(field.exportJSON()).toMatchObject({
      type: 'checklist-total',
      config: { scope: 'document', display: 'done', parentheses: true, currency: true, separated: true },
    })
    expect(
      $calculateChecklistTotals(
        field.getKey(),
        (field.exportJSON() as unknown as { config: Parameters<typeof $calculateChecklistTotals>[1] }).config,
      ).count,
    ).toBe(0)
  })
})

it('turns a total keyword into a saved live field', async () => {
  await mount()
  await act(async () =>
    editor.update(() => $getRoot().append($createParagraphNode().append($createTextNode('{{total:section:open}}'))), {
      discrete: true,
    }),
  )
  editor.getEditorState().read(() =>
    expect(($getRoot().getLastChildOrThrow() as ListNode).getFirstChildOrThrow().exportJSON()).toMatchObject({
      type: 'checklist-total',
      config: { scope: 'section', display: 'open' },
    }),
  )
})

it('places TOC insertion, navigation and formatting together in Review beside comment tools', async () => {
  await mount(false)
  await clickTab('Insert')
  expect(container.querySelector('[role="group"][aria-label="Table of contents"]')).toBeNull()
  await clickTab('Review')
  expect([...container.querySelectorAll('[role="tab"]')].filter((tab) => tab.textContent === 'Review')).toHaveLength(1)
  const group = container.querySelector<HTMLElement>('[role="group"][aria-label="Table of contents"]')!
  expect(group).not.toBeNull()
  expect(group.classList.contains('super-toolbar-group')).toBe(true)
  expect([...group.querySelectorAll('button')].map((button) => button.textContent?.trim())).toEqual([
    'Insert',
    'Navigate headings',
    'Format',
  ])
  expect(container.querySelector('[role="group"][aria-label="Comments"]')).not.toBeNull()
  await act(async () => group.querySelector<HTMLButtonElement>('button')!.click())
  editor.getEditorState().read(() =>
    expect(
      $getRoot()
        .getChildren()
        .some((node) => node.getType() === 'table-of-contents'),
    ).toBe(true),
  )
  expect(group.querySelectorAll('button')).toHaveLength(3)
})

it('shows list labels beside icons in the Insert Lists gallery', async () => {
  await mount(false)
  await clickTab('Insert')
  const structure = container.querySelector('[role="group"][aria-label="Text & structure"]')!
  const lists = structure.querySelector<HTMLButtonElement>('button[aria-label="Lists"]')!
  await act(async () => lists.click())
  expect(lists.getAttribute('aria-expanded')).toBe('true')
  const gallery = document.querySelector('input[type="search"]')!.parentElement!
  const buttons = [...gallery.querySelectorAll('button')]
  for (const label of ['Bulleted List', 'Numbered List', 'Check List']) {
    const button = buttons.find((item) => item.textContent?.trim() === label)
    expect(button).toBeDefined()
    expect(button!.querySelector('svg')).not.toBeNull()
  }
})

it('gives images a dedicated large Insert control without duplicating URL insertion in Media', async () => {
  await mount(false)
  await clickTab('Insert')
  const media = container.querySelector('[role="group"][aria-label="Media & voice"]')!
  expect(media).not.toBeNull()
  const button = media.querySelector<HTMLButtonElement>('[aria-label="Insert image"]')!
  expect(button.getAttribute('aria-haspopup')).toBe('menu')
  expect(button.className).toContain('md:h-(--super-ribbon-command-height)')
  expect(container.querySelectorAll('[aria-label="Insert image"]')).toHaveLength(1)
  await act(async () => button.click())
  const options = document.querySelector('[aria-label="Image insertion options"]')!
  for (const label of ['From URL', 'From file', 'From clipboard']) {
    expect(options.textContent).toContain(label)
  }
  await act(async () => button.click())
  const gallery = media.querySelector<HTMLButtonElement>('button[aria-label="Media"]')!
  await act(async () => gallery.click())
  expect(gallery.getAttribute('aria-expanded')).toBe('true')
  expect(document.querySelector('input[type="search"]')!.parentElement!.textContent).not.toContain('Image from URL')
})

it('uses ribbon groups for per-item settings and Review, with no duplicate task or comment list', async () => {
  await mount(false)
  expect(findTab('Review')).toBeDefined()
  expect(findTab('Checklist')).toBeUndefined()
  await act(async () => {
    editor.update(
      () => {
        $getRoot().append(
          $createListNode('check').append($createListItemNode(false).append($createTextNode('Review this task'))),
        )
        ;($getRoot().getLastChild() as ListNode).getFirstChild()!.selectEnd()
      },
      { discrete: true },
    )
  })
  const tabLabels = [...container.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent)
  expect(tabLabels.indexOf('Checklist')).toBeGreaterThan(tabLabels.indexOf('Review'))
  await clickTab('Checklist')
  const tasks = container.querySelector<HTMLElement>('[aria-label="Checklist tasks"]')!
  expect(tasks.hidden).toBe(false)
  expect(tasks.classList.contains('super-toolbar-group')).toBe(true)
  expect(tasks.closest('[role="toolbar"]')).not.toBeNull()
  const settings = container.querySelector<HTMLElement>('section[aria-label="Item settings"]')!
  expect(settings.closest('[role="toolbar"]')).toBe(tasks.closest('[role="toolbar"]'))
  expect(settings.querySelectorAll('[role="combobox"]')).toHaveLength(2)
  expect(settings.querySelector('[aria-label="Due date and recurrence…"]')).not.toBeNull()
  expect(tasks.querySelectorAll('[aria-label="Selected checklist item"]')).toHaveLength(1)
  const before = editor.getEditorState().toJSON()
  await act(async () => {
    await changeLanguage('pt-PT')
  })
  expect(findTab('Lista de verificação')?.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('[aria-label="Conclusão"]')?.textContent).toContain('Concluir seleção')
  expect(tasks.getAttribute('aria-label')).toBe('Tarefas da lista de verificação')
  expect(editor.getEditorState().toJSON()).toEqual(before)
  await act(async () => tasks.querySelector<HTMLButtonElement>('[aria-label="Comentários do item"]')!.click())
  expect(findTab('Rever')?.getAttribute('aria-selected')).toBe('true')
  await act(async () => {
    await changeLanguage('en-US')
  })
  expect(findTab('Review')?.getAttribute('aria-selected')).toBe('true')
  const review = container.querySelector<HTMLElement>('[role="group"][aria-label="Comments"]')!
  expect(review.classList.contains('super-toolbar-group')).toBe(true)
  expect(review.closest('[role="toolbar"]')).not.toBeNull()
  expect(review.querySelectorAll('button')).toHaveLength(5)
  const sharing = container.querySelector<HTMLElement>('[aria-label="Share"]')!
  expect(sharing.closest('[role="toolbar"]')).not.toBeNull()
  expect(sharing.querySelectorAll('button')).toHaveLength(2)
  expect(container.querySelector('[aria-label="Comment draft"]')).toBeNull()
  await clickTab('Home')
  expect(container.querySelector('[role="group"][aria-label="Comments"]')).toBeNull()
  await clickTab('Review')
  await act(async () => editor.setEditable(false))
  expect(findTab('Review')).toBeDefined()
  expect(findTab('Checklist')).toBeUndefined()
  expect(findTab('Home')).toBeDefined()
  expect(container.querySelector('[role="group"][aria-label="Comments"]')).toBeNull()
  expect(container.querySelector('#super-mobile-toolbar')?.classList.contains('hidden')).toBe(false)
  await act(async () => editor.setEditable(true))
  expect(findTab('Review')?.getAttribute('aria-selected')).toBe('true')
  expect(findTab('Checklist')).toBeDefined()
  expect(container.querySelector('#super-mobile-toolbar')?.classList.contains('hidden')).toBe(false)
  await act(async () => editor.update(() => $getRoot().clear().append($createParagraphNode()), { discrete: true }))
  expect(findTab('Checklist')).toBeUndefined()
  expect(findTab('Review')).toBeDefined()
})

it('removes checklist controls when the editor stops being editable and restores them when it resumes', async () => {
  await mount()
  expect(container.querySelector('[aria-label="Checklist tasks"]')).not.toBeNull()
  await act(async () => editor.setEditable(false))
  expect(findTab('Checklist')).toBeUndefined()
  expect(findTab('Review')).toBeDefined()
  expect(container.querySelector('[aria-label="Checklist tasks"]')).toBeNull()
  expect(container.querySelector('[aria-label="Review tools"]')).toBeNull()
  await act(async () => editor.setEditable(true))
  expect(findTab('Checklist')?.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('[aria-label="Checklist tasks"]')).not.toBeNull()
})

it('offers heading navigation without checklist or comment editing on an initially readonly note', async () => {
  await mount(true, true)
  expect(findTab('Checklist')).toBeUndefined()
  expect(findTab('Review')).toBeDefined()
  await clickTab('Review')
  const toc = container.querySelector('[role="group"][aria-label="Table of contents"]')!
  expect([...toc.querySelectorAll('button')].map((button) => button.textContent?.trim())).toEqual(['Navigate headings'])
  expect(container.querySelector('[aria-label="Checklist tasks"]')).toBeNull()
  expect(container.querySelector('[aria-label="Review tools"]')).toBeNull()
  await act(async () => editor.setEditable(true))
  expect(findTab('Checklist')).toBeDefined()
  expect(findTab('Review')).toBeDefined()
})

it('offers Checklist only for the current task selection, restores the preceding tab, and retires stale tab state', async () => {
  await mount(true, false, false)
  expect(findTab('Checklist')).toBeUndefined()
  await clickTab('Insert')
  await act(async () =>
    editor.update(
      () => {
        const item = ($getRoot().getFirstChild() as ListNode).getFirstChild()!
        item.selectEnd()
      },
      { discrete: true },
    ),
  )
  expect(findTab('Checklist')).toBeDefined()
  await clickTab('Checklist')
  expect(findTab('Checklist')?.getAttribute('aria-selected')).toBe('true')
  // Ribbon focus must not discard the task context or flash its tab closed.
  await act(async () => {
    findTab('Checklist')!.focus()
    editor.update(() => $setSelection(null), { discrete: true })
  })
  expect(findTab('Checklist')?.getAttribute('aria-selected')).toBe('true')
  await act(async () =>
    editor.update(
      () => {
        $getRoot().append($createParagraphNode().append($createTextNode('Ordinary prose')))
        $getRoot().getLastChild()!.selectEnd()
      },
      { discrete: true },
    ),
  )
  expect(findTab('Checklist')).toBeUndefined()
  expect(findTab('Insert')?.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('[aria-label="Checklist tasks"]')).toBeNull()
  // Selecting the task again offers its tab without reopening an old selection.
  await act(async () =>
    editor.update(
      () => {
        const item = ($getRoot().getFirstChild() as ListNode).getFirstChild()!
        const selection = $createNodeSelection()
        selection.add(item.getKey())
        $setSelection(selection)
      },
      { discrete: true },
    ),
  )
  expect(findTab('Checklist')).toBeDefined()
  expect(findTab('Insert')?.getAttribute('aria-selected')).toBe('true')
})
