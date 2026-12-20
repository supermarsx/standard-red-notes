import {
  $getNodeByKey,
  $getSelection,
  $setSelection,
  $isRangeSelection,
  type LexicalEditor,
  type LexicalNode,
} from 'lexical'
import { $isListNode, ListNode, REMOVE_LIST_COMMAND } from '@lexical/list'
import { $getNearestNodeOfType } from '@lexical/utils'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { RibbonGroup } from '../../Lexical/Nodes/ObjectRibbon'
import { IndentBlock, OutdentBlock } from '../Blocks/IndentOutdent'
import {
  $getListStyle,
  $replaceListMarkerStyle,
  $setListStyleByKey,
  BULLET_STYLES,
  NUMBER_STYLES,
  listStylePresetLabel,
} from './listStyle'

export function $listRibbonTarget(anchor: LexicalNode) {
  const list = $getNearestNodeOfType(anchor, ListNode)
  if (!list || list.getListType() === 'check') {
    return null
  }
  return {
    key: list.getKey(),
    numbered: list.getListType() === 'number',
    start: list.getStart(),
    marker: $getListStyle(list),
  }
}
export type ListTarget = NonNullable<ReturnType<typeof $listRibbonTarget>>

export function ListRibbon({
  editor,
  target,
  disabled,
}: {
  editor: LexicalEditor
  target: ListTarget
  disabled: boolean
}) {
  const { t } = useTranslation('editor')
  const { key, numbered, start, marker } = target
  function edit(action: (list: ListNode) => void) {
    if (disabled || !editor.isEditable()) {
      return
    }
    editor.update(() => {
      const list = $getNodeByKey(key)
      if (!$isListNode(list) || list.getListType() !== (numbered ? 'number' : 'bullet')) {
        return
      }
      action(list)
    })
  }
  function convert(next: 'number' | 'bullet') {
    edit((list) => {
      if (list.getListType() !== next) {
        list.setListType(next).setStart(1)
        $replaceListMarkerStyle(list)
        // Swapping ul and ol replaces the DOM element containing the selection.
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          $setSelection(selection.clone())
        }
      }
    })
  }
  function selectionCommand(action: () => void) {
    edit(() => {
      const selection = $getSelection()
      if ($isRangeSelection(selection) && $listRibbonTarget(selection.anchor.getNode())?.key === key) {
        action()
      }
    })
  }
  const presets = numbered ? NUMBER_STYLES : BULLET_STYLES
  return (
    <fieldset disabled={disabled} className="min-w-0 flex-1">
      <div
        role="toolbar"
        aria-label={t('blockCategoryLists')}
        className="super-toolbar flex min-w-0 flex-nowrap items-start gap-1.5 overflow-x-auto overflow-y-hidden px-1 py-1 text-xs"
        onMouseDown={(event) => {
          if ((event.target as Element).closest('button')) {
            event.preventDefault()
          }
        }}
      >
        <RibbonGroup label={t('blockCategoryLists')}>
          <button type="button" aria-pressed={!numbered} onClick={() => convert('bullet')}>
            <Icon type="list-bulleted" size="small" />
            {t('bulleted')}
          </button>
          <button type="button" aria-pressed={numbered} onClick={() => convert('number')}>
            <Icon type="list-numbered" size="small" />
            {t('numbered')}
          </button>
          <button
            type="button"
            onClick={() => selectionCommand(() => editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined))}
          >
            {t('listRemoveFormatting')}
          </button>
        </RibbonGroup>
        <RibbonGroup label={t('indentation')}>
          <button type="button" onClick={() => selectionCommand(() => IndentBlock.onSelect(editor))}>
            <Icon type="indent" size="small" />
            {t('checklistRibbonIndent')}
          </button>
          <button type="button" onClick={() => selectionCommand(() => OutdentBlock.onSelect(editor))}>
            <Icon type="outdent" size="small" />
            {t('checklistRibbonOutdent')}
          </button>
        </RibbonGroup>
        <RibbonGroup label={t('listStyle')}>
          {presets.map((preset) => {
            const name = listStylePresetLabel(preset, t)
            return (
              <button
                type="button"
                key={preset.value}
                className="min-w-9 justify-center text-base"
                aria-label={name}
                title={name}
                aria-pressed={(marker || presets[0].value) === preset.value}
                onClick={() => edit(() => $setListStyleByKey(key, preset.value))}
              >
                {preset.preview}
              </button>
            )
          })}
        </RibbonGroup>
        {numbered && (
          <RibbonGroup label={t('numberedListMarkers')}>
            <label>
              {t('listStartAt')}
              <input
                key={start}
                type="number"
                className="w-24"
                min={1}
                max={2147483647}
                defaultValue={start}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'Escape') {
                    event.currentTarget.value = String(start)
                  }
                  if (event.key === 'Escape' || event.key === 'Enter') {
                    event.preventDefault()
                    event.currentTarget.blur()
                  }
                }}
                onBlur={({ currentTarget: input }) => {
                  const value = input.valueAsNumber
                  if (!Number.isInteger(value) || !input.validity.valid) {
                    input.value = String(start)
                    return
                  }
                  if (value !== start) {
                    edit((list) => {
                      if (list.getStart() === start) {
                        list.setStart(value)
                      }
                    })
                  }
                }}
              />
            </label>
            <button type="button" disabled={start === 1} onClick={() => edit((list) => list.setStart(1))}>
              {t('listRestart')}
            </button>
          </RibbonGroup>
        )}
      </div>
    </fieldset>
  )
}
