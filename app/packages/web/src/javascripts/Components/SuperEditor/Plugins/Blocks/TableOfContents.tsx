import { LexicalEditor } from 'lexical'
import { $insertNodeToNearestRoot } from '@lexical/utils'
import i18n from 'i18next'
import { BlockPickerOption } from '../BlockPickerPlugin/BlockPickerOption'
import { LexicalIconName } from '@/Components/Icon/LexicalIcons'
import { $createTableOfContentsNode } from '../../Lexical/Nodes/TableOfContentsNode'

export const TableOfContentsBlock = {
  name: 'Table of Contents',
  iconName: 'list-ol' as LexicalIconName,
  keywords: ['table of contents', 'toc', 'index', 'outline', 'headings', 'navigation', 'summary'],
  onSelect: (editor: LexicalEditor) =>
    editor.update(() => {
      const node = $createTableOfContentsNode()
      if (i18n.isInitialized) {
        node.setFormat({ title: i18n.t('editor:tocDefaultTitle', { defaultValue: TableOfContentsBlock.name }) })
      }
      $insertNodeToNearestRoot(node)
    }),
}

export function GetTableOfContentsBlockOption(editor: LexicalEditor) {
  return new BlockPickerOption(TableOfContentsBlock.name, {
    iconName: TableOfContentsBlock.iconName,
    keywords: TableOfContentsBlock.keywords,
    onSelect: () => TableOfContentsBlock.onSelect(editor),
  })
}
