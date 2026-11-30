import { ListItemNode, ListNode } from '@lexical/list'
import { $createTableNode, TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $getRoot, createEditor } from 'lexical'
import { $buildCaptionIndex, $readCaptionRows, $setFigureCaption } from './captionIndex'

test('persists attached captions and refreshes a single generated index', () => {
  const nodes = [TableNode, TableRowNode, TableCellNode, ListNode, ListItemNode]
  const editor = createEditor({
    nodes,
    onError: (error) => {
      throw error
    },
  })
  const labels = { figure: 'Figure', table: 'Table', equation: 'Equation' }
  editor.update(
    () => {
      const table = $createTableNode()
      $getRoot().append(table)
      expect($setFigureCaption(table.getKey(), 'Metrics by month')).toBe(true)
      expect($buildCaptionIndex(['table'], labels)).toBe(true)
    },
    { discrete: true },
  )
  const reopened = createEditor({ nodes })
  reopened.setEditorState(reopened.parseEditorState(JSON.stringify(editor.getEditorState().toJSON())))
  reopened.update(
    () => {
      const [table] = $readCaptionRows()
      expect(table.caption).toBe('Metrics by month')
      expect($setFigureCaption(table.key, 'Metrics by quarter')).toBe(true)
      expect($buildCaptionIndex(['table'], labels)).toBe(true)
      expect($getRoot().getChildrenSize()).toBe(3)
      expect($getRoot().getLastChild()?.getTextContent()).toContain('Table 1 — Metrics by quarter')
    },
    { discrete: true },
  )
})
