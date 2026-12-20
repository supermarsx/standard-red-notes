import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getNodeByKey, HISTORY_PUSH_TAG, type LexicalNode, type NodeKey } from 'lexical'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useTranslation } from 'react-i18next'
import type { ObjectLayout } from './ObjectLayout'

export type ChartNodeLayout = { layout?: ObjectLayout }

// Keep legacy payloads unchanged and never forward arbitrary imported fields to the frame.
export function chartLayoutFields(raw: unknown): ChartNodeLayout {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }
  const { width, height, align, fit } = raw as ObjectLayout
  const layout: ObjectLayout = {}
  if (typeof width === 'number' && Number.isFinite(width) && width > 0) {
    layout.width = Math.min(8192, Math.max(160, Math.round(width)))
  }
  if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
    layout.height = Math.min(8192, Math.max(160, Math.round(height)))
  }
  if (align === 'start' || align === 'center' || align === 'end') {
    layout.align = align
  }
  if (fit === 'full' || fit === 'content' || fit === 'fixed') {
    layout.fit = fit
  }
  return Object.keys(layout).length ? { layout } : {}
}

type LayoutNode<T> = LexicalNode & { getData(): T; setData(data: T): void }

export function useChartLayout<T extends ChartNodeLayout>(
  data: T,
  nodeKey: NodeKey,
  isNode: (node: LexicalNode | null) => node is LayoutNode<T>,
) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const editable = useLexicalEditable()
  return {
    ...chartLayoutFields(data.layout),
    chart: true,
    label: t('dataTableChartLayout'),
    minHeight: 160,
    disabled: !editable,
    onChange(layout: ObjectLayout) {
      if (!editor.isEditable()) {
        return
      }
      editor.update(
        () => {
          const node = $getNodeByKey(nodeKey)
          if (isNode(node)) {
            // A drag can outlive an incoming chart edit. Only replace layout.
            const next = { ...node.getData() }
            delete next.layout
            node.setData(Object.assign(next, chartLayoutFields(layout)))
          }
        },
        { tag: HISTORY_PUSH_TAG },
      )
    },
  }
}
