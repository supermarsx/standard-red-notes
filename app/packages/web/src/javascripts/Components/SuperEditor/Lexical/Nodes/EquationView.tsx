import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection'
import { $createNodeSelection, $setSelection, createCommand, type NodeKey } from 'lexical'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { renderLatexToString } from './katexLoader'

export const OPEN_EQUATION_EDITOR_COMMAND = createCommand<NodeKey>('OPEN_EQUATION_EDITOR_COMMAND')

export function $selectEquation(nodeKey: NodeKey): void {
  const selection = $createNodeSelection()
  selection.add(nodeKey)
  $setSelection(selection)
}

export function EquationPreview({
  equation,
  display,
  delay = 0,
}: {
  equation: string
  display: boolean
  delay?: number
}) {
  const { t } = useTranslation('editor')
  const [rendered, setRendered] = useState<{ source: string; display: boolean; html: string | undefined }>()
  const source = equation.trim()
  useEffect(() => {
    if (!source) {
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void renderLatexToString(source, display).then(
        (html) => {
          if (active) {
            setRendered({ source, display, html })
          }
        },
        () => {
          if (active) {
            setRendered({ source, display, html: undefined })
          }
        },
      )
    }, delay)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [delay, display, source])

  if (!source) {
    return (
      <span className="text-passive-1 text-sm" data-srn-print-exclude="true">
        {t('equationEmpty')}
      </span>
    )
  }
  const html = rendered?.source === source && rendered.display === display ? rendered.html : undefined
  return html ? (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="font-mono whitespace-pre-wrap">{equation}</span>
  )
}

export function EquationView({ equation, display, nodeKey }: { equation: string; display: boolean; nodeKey: NodeKey }) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const editable = useLexicalEditable()
  const [selected] = useLexicalNodeSelection(nodeKey)
  const select = () => {
    if (editable) {
      editor.update(() => $selectEquation(nodeKey))
    }
  }
  const edit = () => {
    if (!editable) {
      return
    }
    select()
    editor.dispatchCommand(OPEN_EQUATION_EDITOR_COMMAND, nodeKey)
  }

  if (display) {
    return (
      <div
        className="border-border bg-default data-[selected=true]:border-info my-2 rounded border"
        data-selected={selected}
        data-math-block="true"
        data-super-widget-layout="content"
        onClick={select}
        onDoubleClick={edit}
      >
        <div
          className="border-border text-passive-1 flex items-center justify-between border-b px-2 py-1 text-xs"
          data-srn-print-exclude="true"
        >
          <span className="font-semibold">{t('blockEquation')}</span>
          {editable && (
            <button
              className="hover:bg-contrast rounded px-2 py-0.5"
              onClick={(event) => {
                event.stopPropagation()
                edit()
              }}
              type="button"
            >
              {t('equationEdit')}
            </button>
          )}
        </div>
        <div className="overflow-x-auto p-2 text-center" dir="ltr">
          <EquationPreview equation={equation} display />
        </div>
      </div>
    )
  }

  const preview = <EquationPreview equation={equation} display={false} />
  return editable ? (
    <button
      type="button"
      className="hover:bg-contrast data-[selected=true]:bg-info/10 rounded align-middle"
      aria-label={t('equationOpenInline')}
      data-selected={selected}
      data-srn-print-static-text="true"
      data-inline-math="true"
      onClick={edit}
      dir="ltr"
    >
      {preview}
    </button>
  ) : (
    <span className="align-middle" data-inline-math="true" dir="ltr">
      {preview}
    </span>
  )
}
