import { useEffect, useRef, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  $getNodeByKey,
  $isElementNode,
  TextNode,
} from 'lexical'
import { $isListNode } from '@lexical/list'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import Popover from '../Plugins/ToolbarPlugin/RibbonPopover'
import { ChecklistTotalSettings } from './ChecklistTotalSettings'
import { $createChecklistTotalNode } from '../Lexical/Nodes/ChecklistTotalNode'
import { $ensureChecklistTotalId, DEFAULT_CHECKLIST_TOTAL, parseChecklistTotalKeyword } from './checklistTotals'
import { useChecklistTotalTranslation } from './useChecklistTotalTranslation'

export function ChecklistTotalsPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(
    () =>
      editor.registerNodeTransform(TextNode, (node) => {
        if (
          !editor.isEditable() ||
          node.hasFormat('code') ||
          node.getParent()?.getType() === 'code' ||
          !node.isSimpleText()
        ) {
          return
        }
        const match = /\{\{total:(?:checklist|section|sections|document)(?::[^}]+)?\}\}/i.exec(node.getTextContent())
        const config = match && parseChecklistTotalKeyword(match[0])
        if (!match || !config) {
          return
        }
        const pieces = node.splitText(match.index, match.index + match[0].length)
        const target = pieces[match.index === 0 ? 0 : 1]
        target.replace($createChecklistTotalNode(config))
      }),
    [editor],
  )
  return null
}

export function InsertChecklistTotalButton({ ribbonLabel }: { ribbonLabel?: string }) {
  const { label } = useChecklistTotalTranslation()
  const [editor] = useLexicalComposerContext()
  const [open, setOpen] = useState(false)
  const [config, setConfig] = useState(DEFAULT_CHECKLIST_TOTAL)
  const anchor = useRef<HTMLButtonElement>(null)
  const selection = useRef<ReturnType<typeof $getSelection>>(null)
  const lastRange = useRef<ReturnType<typeof $getSelection>>(null)
  const listKey = useRef<string | undefined>(undefined)
  const [editable, setEditable] = useState(editor.isEditable())
  const [hasRange, setHasRange] = useState(false)
  useEffect(() => {
    lastRange.current = null
    const remember = () =>
      editor.getEditorState().read(() => {
        const current = $getSelection()
        if (current) {
          lastRange.current = $isRangeSelection(current) ? current.clone() : null
        }
        const range = lastRange.current
        if (!$isRangeSelection(range) || !$getNodeByKey(range.anchor.key) || !$getNodeByKey(range.focus.key)) {
          lastRange.current = null
        }
        setHasRange(!!lastRange.current)
      })
    remember()
    const stop = editor.registerUpdateListener(remember)
    const stopEditable = editor.registerEditableListener((next) => {
      setEditable(next)
      if (!next) {
        setOpen(false)
      }
    })
    return () => {
      stop()
      stopEditable()
    }
  }, [editor])
  const show = () => {
    if (!editor.isEditable()) {
      return
    }
    editor.getEditorState().read(() => {
      selection.current = ($getSelection() ?? lastRange.current)?.clone() ?? null
      listKey.current = undefined
      let node = $isRangeSelection(selection.current) ? selection.current.anchor.getNode() : null
      while (node) {
        if ($isListNode(node) && node.getListType() === 'check') {
          listKey.current = node.getKey()
        }
        node = node.getParent()
      }
    })
    setOpen(!open && $isRangeSelection(selection.current))
  }
  return (
    <>
      <ToolbarButton
        name={label('checklistTotalInsert')}
        aria-label={label('checklistTotalInsert')}
        aria-expanded={open}
        disabled={!editable || !hasRange}
        ref={anchor}
        onSelect={show}
      >
        <span className="font-semibold" aria-hidden="true">
          Σ
        </span>
        {ribbonLabel && <span className="ms-1.5 text-xs whitespace-nowrap">{ribbonLabel}</span>}
      </ToolbarButton>
      <Popover
        title={label('checklistTotalInsert')}
        open={open}
        togglePopover={() => setOpen(false)}
        anchorElement={anchor}
        side="bottom"
        align="start"
      >
        <ChecklistTotalSettings value={config} onChange={setConfig} />
        <p className="text-passive-1 px-3 text-xs">
          {label('checklistTotalKeywordHint', {
            document: '{{total:document}}',
            section: '{{total:section:done}}',
            sections: '{{total:sections:Food,Travel:open}}',
          })}
        </p>
        <button
          type="button"
          disabled={!editable || !hasRange || (config.scope === 'checklist' && !listKey.current)}
          className="m-3 rounded bg-info px-3 py-1 text-sm text-info-contrast disabled:opacity-50"
          onClick={() => {
            editor.update(() => {
              if (!editor.isEditable()) {
                return
              }
              const list = listKey.current ? $getNodeByKey(listKey.current) : null
              if (
                (listKey.current || config.scope === 'checklist') &&
                (!$isListNode(list) || list.getListType() !== 'check')
              ) {
                return
              }
              const field = $createChecklistTotalNode({
                ...config,
                ...($isListNode(list) && config.scope === 'checklist'
                  ? { checklistId: $ensureChecklistTotalId(list) }
                  : {}),
              })
              if ($isListNode(list)) {
                let block = list
                while (
                  block.getParent() &&
                  block.getParent()?.getType() !== 'root' &&
                  !block.getParent()?.isShadowRoot()
                ) {
                  const parent = block.getParent()
                  if (!$isElementNode(parent)) {
                    break
                  }
                  block = parent as typeof block
                }
                block.insertAfter($createParagraphNode().append(field))
              } else if (
                $isRangeSelection(selection.current) &&
                $getNodeByKey(selection.current.anchor.key) &&
                $getNodeByKey(selection.current.focus.key)
              ) {
                selection.current.insertNodes([field])
              }
            })
            setOpen(false)
          }}
        >
          {label('checklistTotalInsertLive')}
        </button>
      </Popover>
    </>
  )
}
