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
import { useChecklistTotalTranslation } from '../../Checklist/useChecklistTotalTranslation'
import { getExportLocale, getExportTranslator } from '../Utils/ExportLocale'
import english from '@/Internationalization/Resources/en/checklistTotals'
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
  const { label, locale } = useChecklistTotalTranslation()
  const [text, setText] = useState(() => config.title || label('checklistTotalDefaultTitle'))
  const [editing, setEditing] = useState(false)
  const [editable, setEditable] = useState(editor.isEditable())
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const refresh = () =>
      editor
        .getEditorState()
        .read(() =>
          setText(checklistTotalsText($calculateChecklistTotals(nodeKey, config, selfUuid), config, label, locale)),
        )
    refresh()
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) {
        refresh()
      }
    })
  }, [editor, nodeKey, config, selfUuid, label, locale])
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
          aria-label={label('checklistTotalConfigureAria')}
          className="text-info text-xs underline"
          ref={buttonRef}
          onClick={() => setEditing(!editing)}
          data-srn-print-exclude="true"
        >
          {label('checklistTotalConfigure')}
        </button>
      )}
      <Popover
        title={label('checklistTotalTitle')}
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
  getExportText(): string {
    const t = getExportTranslator('editor')
    const config = this.getLatest().__config
    return checklistTotalsText(
      $calculateChecklistTotals(this.getKey(), config),
      config,
      t ? (key) => t(key, { defaultValue: english[key] }) : undefined,
      getExportLocale(),
    )
  }
  exportDOM() {
    const element = document.createElement('span')
    element.textContent = this.getExportText()
    return { element }
  }
  decorate() {
    return <ChecklistTotal nodeKey={this.getKey()} config={this.getLatest().__config} />
  }
}
export function $createChecklistTotalNode(config: ChecklistTotalConfig) {
  return $applyNodeReplacement(new ChecklistTotalNode(config))
}
