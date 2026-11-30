import { $getRoot, createEditor } from 'lexical'
import { $createPageBreakNode, $isPageBreakNode, PageBreakNode } from '../Lexical/Nodes/PageBreakNode'
import { normalizeSectionLayout } from './sectionLayout'

it('round trips the physical configuration on a section marker and discards it on an ordinary break', () => {
  const editor = createEditor({ nodes: [PageBreakNode] })
  const section = normalizeSectionLayout({
    orientation: 'landscape',
    columns: 2,
    customMargin: '14mm',
    header: { enabled: true, text: 'Section header', align: 'left' },
  })
  editor.update(
    () => {
      $getRoot().append($createPageBreakNode('section-even').setSectionLayout(section))
    },
    { discrete: true },
  )

  const json = editor.getEditorState().toJSON()
  expect(json.root.children[0]).toMatchObject({ breakKind: 'section-even', sectionLayout: section })
  editor.setEditorState(editor.parseEditorState(JSON.stringify(json)))
  editor.update(
    () => {
      const node = $getRoot().getFirstChild()
      if (!$isPageBreakNode(node)) throw new Error('Expected the persisted break')
      expect(node.getSectionLayout()).toEqual(section)
      node.setKind('column')
    },
    { discrete: true },
  )
  expect(editor.getEditorState().toJSON().root.children[0]).toEqual({
    type: 'page-break',
    version: 1,
    breakKind: 'column',
  })
})
