import { useTranslation } from 'react-i18next'
import { $isListNode, type ListItemNode, type ListType } from '@lexical/list'
import {
  $isElementNode,
  $isTextNode,
  INDENT_CONTENT_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type LexicalEditor,
  type TextFormatType,
  type TextNode,
} from 'lexical'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
import { $duplicateListItem, $insertListItem, $moveListItem, $sortListItems } from '../Lexical/Utils/ListContextActions'

const formats = [
  ['bold', 'bold', 'Bold', 'bold'],
  ['italic', 'italic', 'Italic', 'italic'],
  ['underline', 'underline', 'Underline', 'underline'],
  ['strikethrough', 'strikethrough', 'Strikethrough', 'strikethrough'],
  ['highlight', 'highlight', 'Highlight', 'pencil'],
  ['code', 'checklistInlineCode', 'Inline code', 'code'],
] as const

function $formatItem(item: ListItemNode, format: TextFormatType): void {
  const text: TextNode[] = []
  const pending = item.getChildren()
  while (pending.length > 0) {
    const child = pending.pop()
    if ($isTextNode(child)) {
      text.push(child)
    } else if ($isElementNode(child) && !$isListNode(child)) {
      pending.push(...child.getChildren())
    }
  }
  const enable = text.some((node) => !node.hasFormat(format))
  for (const node of text) {
    if (node.hasFormat(format) !== enable) {
      node.toggleFormat(format)
    }
  }
}

export default function ListItemContextActions({
  editor,
  listType,
  run,
}: {
  editor: LexicalEditor
  listType: ListType
  run: (apply: (item: ListItemNode) => void) => void
}) {
  const { t } = useTranslation('editor')
  const checklist = listType === 'check'
  return (
    <>
      <MenuItem icon="copy" onClick={() => run($duplicateListItem)}>
        {t('contextDuplicateItem', { defaultValue: 'Duplicate item' })}
      </MenuItem>
      <MenuSubmenu label={t('contextArrange', { defaultValue: 'Arrange items' })} icon="arrows-vertical">
        <MenuItem icon="add" onClick={() => run((item) => $insertListItem(item, 'before'))}>
          {t('contextInsertItemAbove', { defaultValue: 'Insert item above' })}
        </MenuItem>
        <MenuItem icon="add" onClick={() => run((item) => $insertListItem(item, 'after'))}>
          {t('contextInsertItemBelow', { defaultValue: 'Insert item below' })}
        </MenuItem>
        <MenuItem icon="arrow-up" onClick={() => run((item) => $moveListItem(item, 'up'))}>
          {t('ribbonMoveUp', { defaultValue: 'Move up' })}
        </MenuItem>
        <MenuItem icon="arrow-down" onClick={() => run((item) => $moveListItem(item, 'down'))}>
          {t('ribbonMoveDown', { defaultValue: 'Move down' })}
        </MenuItem>
      </MenuSubmenu>
      <MenuSubmenu label={t('contextOrderBy', { defaultValue: 'Order by' })} icon="sort-descending">
        <MenuItem icon="arrows-sort-up" onClick={() => run((item) => $sortListItems(item, 'alphabetical'))}>
          {t('contextAlphabetical', { defaultValue: 'Text (A–Z)' })}
        </MenuItem>
        <MenuItem icon="arrows-sort-down" onClick={() => run((item) => $sortListItems(item, 'alphabetical-desc'))}>
          {t('contextReverseAlphabetical', { defaultValue: 'Text (Z–A)' })}
        </MenuItem>
        {checklist && (
          <>
            <MenuItem icon="star" onClick={() => run((item) => $sortListItems(item, 'priority'))}>
              {t('contextPriorityOrder', { defaultValue: 'Priority (high first)' })}
            </MenuItem>
            <MenuItem icon="clock" onClick={() => run((item) => $sortListItems(item, 'due-date'))}>
              {t('contextDueDateOrder', { defaultValue: 'Due date (earliest first)' })}
            </MenuItem>
            <MenuItem icon="list-check" onClick={() => run((item) => $sortListItems(item, 'completed-last'))}>
              {t('contextCompletedLast', { defaultValue: 'Completed last' })}
            </MenuItem>
          </>
        )}
      </MenuSubmenu>
      <MenuSubmenu label={t('checklistIndentation', { defaultValue: 'Indentation' })} icon="indent">
        <MenuItem
          icon="outdent"
          onClick={() =>
            run((item) => {
              item.selectStart()
              editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)
            })
          }
        >
          {t('checklistPromote', { defaultValue: 'Promote (outdent)' })}
        </MenuItem>
        <MenuItem
          icon="indent"
          onClick={() =>
            run((item) => {
              item.selectStart()
              editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)
            })
          }
        >
          {t('checklistDemote', { defaultValue: 'Demote (indent)' })}
        </MenuItem>
      </MenuSubmenu>
      <MenuSubmenu label={t('checklistFormatting', { defaultValue: 'Formatting' })} icon="text">
        {formats.map(([format, key, label, icon]) => (
          <MenuItem key={format} icon={icon} onClick={() => run((item) => $formatItem(item, format))}>
            {t(key, { defaultValue: label })}
          </MenuItem>
        ))}
      </MenuSubmenu>
      {!checklist && (
        <MenuSubmenu label={t('contextListType', { defaultValue: 'List type' })} icon="list-bulleted">
          {(['bullet', 'number'] as const).map((type) => (
            <MenuItem
              key={type}
              icon={type === 'bullet' ? 'list-bulleted' : 'list-numbered'}
              disabled={listType === type}
              onClick={() =>
                run((item) => {
                  const list = item.getParent()
                  if ($isListNode(list)) {
                    list.setListType(type)
                  }
                })
              }
            >
              {type === 'bullet'
                ? t('contextBulletedList', { defaultValue: 'Bulleted list' })
                : t('contextNumberedList', { defaultValue: 'Numbered list' })}
            </MenuItem>
          ))}
        </MenuSubmenu>
      )}
    </>
  )
}
