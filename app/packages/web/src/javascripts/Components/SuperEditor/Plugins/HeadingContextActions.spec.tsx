/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createLinkNode, $isLinkNode, LinkNode } from '@lexical/link'
import { $createListItemNode, $createListNode, $isListItemNode, ListItemNode, ListNode } from '@lexical/list'
import { $createHeadingNode, HeadingNode, type HeadingTagType } from '@lexical/rich-text'
import { $dfs } from '@lexical/utils'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
} from 'lexical'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  $createBookmarkAnchorNode,
  $isBookmarkAnchorNode,
  BookmarkAnchorNode,
} from '../Lexical/Nodes/BookmarkAnchorNode'
import { $getChecklistTodoId, $setChecklistTodoId, createChecklistTodoId } from '../Lexical/Nodes/ChecklistItemNode'
import {
  $createFootnoteReferenceNode,
  $isFootnoteReferenceNode,
  FootnoteReferenceNode,
} from '../Lexical/Nodes/FootnoteReferenceNode'
import { $createFootnotesNode, $isFootnotesNode, FootnotesNode } from '../Lexical/Nodes/FootnotesNode'
import { $createPageBreakNode, PageBreakNode } from '../Lexical/Nodes/PageBreakNode'
import HeadingContextActions from './HeadingContextActions'

jest.mock('@/Components/Menu/MenuSubmenu', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Menu/MenuItem', () => ({
  __esModule: true,
  default: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function $heading(tag: HeadingTagType, text: string) {
  return $createHeadingNode(tag).append($createTextNode(text))
}

function $paragraph(text: string) {
  return $createParagraphNode().append($createTextNode(text))
}

describe('heading context actions', () => {
  const editor = createHeadlessEditor({
    nodes: [
      HeadingNode,
      LinkNode,
      ListNode,
      ListItemNode,
      BookmarkAnchorNode,
      FootnoteReferenceNode,
      FootnotesNode,
      PageBreakNode,
    ],
    onError: (error) => {
      throw error
    },
  })
  let menu: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  beforeEach(async () => {
    initializeI18n()
    await changeLanguage('en-US')
    menu = document.createElement('div')
    root = createRoot(menu)
    editor.update(() => $getRoot().clear(), { discrete: true })
  })
  afterEach(async () => {
    await act(async () => root.unmount())
  })

  async function openMenu(setup: () => HeadingNode) {
    let headingKey = ''
    let tag: HeadingTagType = 'h2'
    editor.update(
      () => {
        const heading = setup()
        headingKey = heading.getKey()
        tag = heading.getTag()
      },
      { discrete: true },
    )
    const run = (apply: (heading: HeadingNode) => void) =>
      editor.update(() => apply($getNodeByKey(headingKey) as HeadingNode), { discrete: true })
    await act(async () => root.render(<HeadingContextActions headingTag={tag} run={run} />))
    return headingKey
  }

  async function click(label: string) {
    const button = [...menu.querySelectorAll('button')].find((element) => element.textContent === label)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }

  it('updates heading levels in the open menu and keeps the selected command valid', async () => {
    const headingKey = await openMenu(() => {
      const heading = $heading('h2', 'Original title')
      $getRoot().append(heading)
      return heading
    })
    const headingThree = [...menu.querySelectorAll('button')].find((item) => item.textContent === 'Heading 3')
    expect(headingThree).toBeDefined()

    await act(() => changeLanguage('ar'))
    const label = `العنوان ${new Intl.NumberFormat('ar').format(3)}`
    expect(headingThree?.textContent).toBe(label)
    await click(label)
    expect(editor.getEditorState().read(() => ($getNodeByKey(headingKey) as HeadingNode).getTag())).toBe('h3')
  })

  it.each(['h1', 'h2'] as const)('selects all subordinate content up to the next %s heading', async (boundary) => {
    await openMenu(() => {
      const original = $heading('h2', 'Target')
      $getRoot().append(
        $paragraph('Before'),
        original,
        $paragraph('Text'),
        $heading('h3', 'Subsection'),
        $paragraph('Last'),
        $heading(boundary, 'Outside'),
      )
      return original
    })
    await click('Select section')
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isRangeSelection(selection) && selection.getTextContent().trim().split(/\s+/)).toEqual([
        'Target',
        'Text',
        'Subsection',
        'Last',
      ])
    })
  })

  it('selects a trailing block decorator without consuming content or formatting of the next heading', async () => {
    let nextKey = ''
    await openMenu(() => {
      const original = $heading('h2', 'Target')
      const next = $heading('h1', 'Outside')
      nextKey = next.getKey()
      $getRoot().append($paragraph('Before'), original, $createPageBreakNode(), next)
      return original
    })
    await click('Select section')
    editor.update(
      () => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          throw new Error('Expected a range selection')
        }
        expect(selection.getTextContent().trim()).toBe('Target')
        selection.removeText()
      },
      { discrete: true },
    )
    editor.getEditorState().read(() => {
      const next = $getNodeByKey(nextKey) as HeadingNode | null
      expect(next?.getTextContent()).toBe('Outside')
      expect(next?.getTag()).toBe('h1')
      expect(
        $getRoot()
          .getChildren()
          .map((node) => node.getType()),
      ).not.toContain('page-break')
      expect($getRoot().getFirstChild()?.getTextContent()).toBe('Before')
    })
  })

  it('changes the level in place, preserving formatted children and the surrounding outline', async () => {
    const key = await openMenu(() => {
      const original = $createHeadingNode('h2').append($createTextNode('Heading').toggleFormat('italic'))
      $getRoot().append(original, $heading('h2', 'Neighbor'))
      return original
    })
    expect([...menu.querySelectorAll('button')].map((button) => button.textContent).slice(0, 6)).toEqual([
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Heading 4',
      'Heading 5',
      'Heading 6',
    ])
    await click('Heading 6')
    editor.getEditorState().read(() => {
      const original = $getNodeByKey(key) as HeadingNode
      expect(original.getTag()).toBe('h6')
      const text = original.getFirstChild()
      expect($isTextNode(text) && text.hasFormat('italic')).toBe(true)
      expect((original.getNextSibling() as HeadingNode | null)?.getTag()).toBe('h2')
    })
  })

  it('duplicates formatted text, links, subordinate headings and independently editable nested tasks', async () => {
    await openMenu(() => {
      const original = $heading('h2', 'Target')
      const paragraph = $createParagraphNode().append(
        $createLinkNode('https://example.org').append($createTextNode('Link').toggleFormat('bold')),
      )
      const task = $createListItemNode(true).append($createTextNode('First'))
      const nested = $createListItemNode(true).append($createTextNode('Nested'))
      for (const item of [task, nested]) {
        $setChecklistTodoId(item, createChecklistTodoId())
      }
      const list = $createListNode('check').append(
        task,
        $createListItemNode().append($createListNode('check').append(nested)),
      )
      $getRoot().append(
        original,
        paragraph,
        list,
        $heading('h3', 'Subsection'),
        $paragraph('Body'),
        $heading('h2', 'Outside'),
      )
      return original
    })
    await click('Duplicate section')
    editor.getEditorState().read(() => {
      const blocks = $getRoot().getChildren()
      expect(blocks).toHaveLength(11)
      expect(blocks.slice(0, 5).map((block) => block.getTextContent())).toEqual(
        blocks.slice(5, 10).map((block) => block.getTextContent()),
      )
      expect(blocks[10].getTextContent()).toBe('Outside')
      const nodes = $dfs(blocks[1]).map(({ node }) => node)
      const copies = $dfs(blocks[6]).map(({ node }) => node)
      const link = copies.find($isLinkNode)
      expect(link?.getURL()).toBe('https://example.org')
      expect(copies.find($isTextNode)?.hasFormat('bold')).toBe(true)
      const originalKeys = new Set(nodes.map((node) => node.getKey()))
      expect(copies.some((node) => originalKeys.has(node.getKey()))).toBe(false)
      const ids = [blocks[2], blocks[7]].map((block) =>
        $dfs(block)
          .map(({ node }) => node)
          .filter($isListItemNode)
          .map($getChecklistTodoId)
          .filter(Boolean),
      )
      expect(ids.map((group) => group.length)).toEqual([2, 2])
      expect(new Set(ids.flat()).size).toBe(4)
    })
  })

  it('duplicates footnote annotation content and retains a single document bookmark and footnotes section', async () => {
    await openMenu(() => {
      const original = $heading('h2', 'Annotated')
      $getRoot().append(
        original,
        $paragraph('Content').append($createFootnoteReferenceNode('entry'), $createBookmarkAnchorNode('bookmark')),
        $createFootnotesNode([{ footnoteId: 'entry', content: 'Annotation' }]),
      )
      return original
    })
    await click('Duplicate section')
    editor.getEditorState().read(() => {
      const nodes = $dfs().map(({ node }) => node)
      const ids = nodes.filter($isFootnoteReferenceNode).map((node) => node.getFootnoteId())
      expect(ids).toHaveLength(2)
      expect(ids[0]).toBe('entry')
      expect(ids[1]).not.toBe('entry')
      const footnotes = nodes.filter($isFootnotesNode)
      expect(footnotes).toHaveLength(1)
      expect(footnotes[0].getEntries()).toEqual(ids.map((footnoteId) => ({ footnoteId, content: 'Annotation' })))
      expect(nodes.filter($isBookmarkAnchorNode).map((node) => node.getBookmarkId())).toEqual(['bookmark'])
    })
  })

  it('inserts and selects paragraphs on either side of the entire section', async () => {
    await openMenu(() => {
      const original = $heading('h2', 'Target')
      $getRoot().append(original, $paragraph('Body'), $heading('h2', 'Outside'))
      return original
    })
    for (const [label, index] of [
      ['Insert paragraph above heading', 0],
      ['Insert paragraph below section', 3],
    ] as const) {
      await click(label)
      editor.getEditorState().read(() => {
        const paragraph = $getRoot().getChildAtIndex(index)!
        expect(paragraph.getType()).toBe('paragraph')
        expect(paragraph.getTextContent()).toBe('')
        const selection = $getSelection()
        expect($isRangeSelection(selection) && selection.isCollapsed() && selection.anchor.key).toBe(paragraph.getKey())
      })
    }
    editor.getEditorState().read(() => {
      expect(
        $getRoot()
          .getChildren()
          .map((block) => block.getTextContent()),
      ).toEqual(['', 'Target', 'Body', '', 'Outside'])
    })
  })
})
