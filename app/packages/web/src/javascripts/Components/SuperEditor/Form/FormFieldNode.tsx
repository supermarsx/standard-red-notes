import { useTranslation } from 'react-i18next'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import {
  $applyNodeReplacement,
  $getNodeByKey,
  DecoratorNode,
  type DOMExportOutput,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical'
import { useId, type JSX } from 'react'
import { MAX_FORM_VALUE_LENGTH, normalizeFormField, type FormField } from './formField'

type SerializedFormFieldNode = SerializedLexicalNode & { field: FormField }

function FormValue({ field, nodeKey, editor }: { field: FormField; nodeKey: NodeKey; editor: LexicalEditor }) {
  const { t } = useTranslation('editor')
  const editable = useLexicalEditable()
  const controlId = useId()
  const label = field.label || t('formFieldUnnamed')
  const update = (value: string) => {
    if (!editor.isEditable()) {
      return
    }
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if ($isFormFieldNode(node)) {
        node.setField({ ...node.getField(), value })
      }
    })
  }
  const control = 'bg-default border-border text-text w-full rounded border px-2 py-1 text-sm'
  return (
    <div
      className="border-border bg-default my-2 max-w-md rounded border px-3 py-2"
      data-super-form-field={field.kind}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className={field.kind === 'checkbox' ? 'flex items-center gap-2 text-sm' : 'flex flex-col gap-1 text-sm'}>
        <label htmlFor={controlId}>
          {label}
          {field.required && <span aria-hidden="true"> *</span>}
        </label>
        {field.kind === 'dropdown' ? (
          <select
            id={controlId}
            className={control}
            disabled={!editable}
            required={field.required}
            value={field.value}
            onChange={(event) => update(event.target.value)}
          >
            <option value="">{t('formFieldChoose')}</option>
            {field.choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        ) : field.kind === 'multiline' ? (
          <textarea
            id={controlId}
            className={control}
            readOnly={!editable}
            required={field.required}
            maxLength={MAX_FORM_VALUE_LENGTH}
            value={field.value}
            onChange={(event) => update(event.target.value)}
          />
        ) : field.kind === 'checkbox' ? (
          <input
            id={controlId}
            type="checkbox"
            disabled={!editable}
            required={field.required}
            checked={field.value === 'true'}
            onChange={(event) => update(event.target.checked ? 'true' : '')}
          />
        ) : (
          <input
            id={controlId}
            className={control}
            type={field.kind}
            step={field.kind === 'number' ? 'any' : undefined}
            readOnly={!editable}
            required={field.required}
            maxLength={MAX_FORM_VALUE_LENGTH}
            value={field.value}
            onChange={(event) => update(event.target.value)}
          />
        )}
      </div>
    </div>
  )
}

export class FormFieldNode extends DecoratorNode<JSX.Element> {
  __field: FormField

  static getType() {
    return 'form-field'
  }

  static clone(node: FormFieldNode) {
    return new FormFieldNode(node.__field, node.__key)
  }

  constructor(field?: FormField, key?: NodeKey) {
    super(key)
    this.__field = normalizeFormField(field)
  }

  static importJSON(serialized: SerializedFormFieldNode) {
    return $createFormFieldNode(serialized.field).updateFromJSON(serialized)
  }

  exportJSON(): SerializedFormFieldNode {
    return { ...super.exportJSON(), field: this.getField() }
  }

  getField() {
    return this.getLatest().__field
  }

  setField(field: FormField) {
    this.getWritable().__field = normalizeFormField(field)
    return this
  }

  createDOM() {
    return document.createElement('div')
  }

  updateDOM() {
    return false
  }

  isInline() {
    return false
  }

  getTextContent() {
    const field = this.getField()
    const value = field.kind === 'checkbox' ? (field.value === 'true' ? '☑' : '☐') : field.value
    return `${field.label}: ${value}`
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('p')
    element.textContent = this.getTextContent()
    return { element }
  }

  decorate(editor: LexicalEditor) {
    return <FormValue field={this.getField()} nodeKey={this.getKey()} editor={editor} />
  }
}

export function $createFormFieldNode(field: FormField) {
  return $applyNodeReplacement(new FormFieldNode(field))
}

export function $isFormFieldNode(node: LexicalNode | null | undefined): node is FormFieldNode {
  return node instanceof FormFieldNode
}
