import { LexicalEditor } from 'lexical'
import { $insertNodeToNearestRoot } from '@lexical/utils'
import { BlockPickerOption } from '../BlockPickerPlugin/BlockPickerOption'
import { LexicalIconName } from '@/Components/Icon/LexicalIcons'
import { $createDataTableNode } from '../../Lexical/Nodes/DataTableNode'
import { achievements, METRICS } from '@/Achievements'

export function insertSheet(editor: LexicalEditor, flowColumns?: string[]) {
  if (!editor.isEditable()) return
  editor.update(() => {
    const columns = flowColumns ?? Array<string>(5).fill('')
    $insertNodeToNearestRoot(
      $createDataTableNode({
        spreadsheet: true,
        columns,
        rows: flowColumns
          ? [
              ['A', 'B', '60'],
              ['A', 'C', '40'],
              ['B', 'D', '60'],
              ['C', 'D', '40'],
            ]
          : Array.from({ length: 8 }, () => Array<string>(columns.length).fill('')),
        chart: flowColumns ? { type: 'sankey', xColumn: 0, targetColumn: 1, yColumns: [2] } : null,
      }),
    )
    achievements.increment(METRICS.customTablesCreated)
  })
}

export const DataviewBlock = {
  name: 'Data Table',
  iconName: 'table' as LexicalIconName,
  keywords: ['dataview', 'data', 'table', 'grid', 'database', 'spreadsheet', 'rows', 'columns'],
  onSelect: (editor: LexicalEditor) =>
    editor.update(() => {
      $insertNodeToNearestRoot($createDataTableNode())
      achievements.increment(METRICS.customTablesCreated)
    }),
}

export function GetDataviewBlockOption(editor: LexicalEditor) {
  return new BlockPickerOption(DataviewBlock.name, {
    iconName: DataviewBlock.iconName,
    keywords: DataviewBlock.keywords,
    onSelect: () => DataviewBlock.onSelect(editor),
  })
}
