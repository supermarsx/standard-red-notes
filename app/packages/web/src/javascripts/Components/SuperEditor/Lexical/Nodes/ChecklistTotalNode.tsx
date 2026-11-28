import { useEffect, useRef, useState, type JSX } from 'react'
import {
  $applyNodeReplacement,
  $getNodeByKey,
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import Popover from '@/Components/Popover/Popover'
import { ChecklistTotalSettings } from '../../Checklist/ChecklistTotalSettings'
import {
  $calculateChecklistTotals,
  checklistTotalsText,
  normalizeChecklistTotal,
  type ChecklistTotalConfig,
} from '../../Checklist/checklistTotals'

function ChecklistTotal({ nodeKey, config }: { nodeKey: string; config: ChecklistTotalConfig }): JSX.Element {
  const [editor] = useLexicalComposerContext()
  const application = useApplicationOrNull()
  const selfUuid = application?.sessions.getUser()?.uuid
  const [text, setText] = useState('Total')
  const [editing, setEditing] = useState(false)
  const [editable, setEditable] = useState(editor.isEditable())
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const refresh = () =>
      editor
        .getEditorState()
        .read(() => setText(checklistTotalsText($calculateChecklistTotals(nodeKey, config, selfUuid), config)))
    refresh()
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) {
        refresh()
      }
    })
  }, [editor, nodeKey, config, selfUuid])
  useEffect(() => editor.registerEditableListener(setEditable), [editor])
  return (
    <span
      className="border-border bg-contrast text-foreground mx-1 inline-flex max-w-full items-center gap-2 rounded border px-2 py-1 align-middle text-sm"
      contentEditable={false}
      data-checklist-total=""
      data-srn-print-static-text="true"
    >
      <span role="status">{text}</span>
      {editable && (
        <button
          type="button"
          aria-label="Configure checklist total"
          className="text-info text-xs underline"
          ref={buttonRef}
          onClick={() => setEditing(!editing)}
          data-srn-print-exclude="true"
        >
          Configure
        </button>
      )}
      <Popover
        title="Checklist total"
        open={editing && editable}
        togglePopover={() => setEditing(false)}
        anchorElement={buttonRef}
        side="bottom"
        align="start"
      >
        <ChecklistTotalSettings
          value={config}
          onChange={(next) =>
            editor.update(() => {
              if (!editor.isEditable()) {
                return
              }
              const node = $getNodeByKey(nodeKey)
              if (node instanceof ChecklistTotalNode) {
                node.setConfig(next)
              }
            })
          }
        />
      </Popover>
    </span>
  )
}

type SerializedChecklistTotal = Spread<{ config: ChecklistTotalConfig }, SerializedLexicalNode>
export class ChecklistTotalNode extends DecoratorNode<JSX.Element> {
  __config: ChecklistTotalConfig
  static getType() {
    return 'checklist-total'
  }
  static clone(node: ChecklistTotalNode) {
    return new ChecklistTotalNode(node.__config, node.__key)
  }
  constructor(config: ChecklistTotalConfig, key?: NodeKey) {
    super(key)
    this.__config = normalizeChecklistTotal(config)
  }
  static importJSON(serialized: SerializedChecklistTotal) {
    return $createChecklistTotalNode(serialized.config)
  }
  exportJSON(): SerializedChecklistTotal {
    return { ...super.exportJSON(), type: 'checklist-total', version: 1, config: this.getLatest().__config }
  }
  createDOM() {
    return document.createElement('span')
  }
  updateDOM() {
    return false
  }
  isInline() {
    return true
  }
  setConfig(config: ChecklistTotalConfig) {
    this.getWritable().__config = normalizeChecklistTotal(config)
  }
  getTextContent() {
    return `{{total:${this.getLatest().__config.scope}}}`
  }
  exportDOM() {
    const element = document.createElement('span')
    element.textContent = checklistTotalsText(
      $calculateChecklistTotals(this.getKey(), this.getLatest().__config),
      this.getLatest().__config,
    )
    return { element }
  }
  decorate() {
    return <ChecklistTotal nodeKey={this.getKey()} config={this.getLatest().__config} />
  }
}
export function $createChecklistTotalNode(config: ChecklistTotalConfig) {
  return $applyNodeReplacement(new ChecklistTotalNode(config))
}
