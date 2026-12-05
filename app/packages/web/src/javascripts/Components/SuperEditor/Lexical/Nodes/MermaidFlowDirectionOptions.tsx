import { useTranslation } from 'react-i18next'
import { MERMAID_FLOW_DIRECTIONS, type MermaidFlowDirection } from './MermaidFlowEdits'

const directionLabels = {
  TB: 'mermaidFlowTopToBottom',
  TD: 'mermaidFlowTopToBottom',
  BT: 'mermaidFlowBottomToTop',
  LR: 'mermaidFlowLeftToRight',
  RL: 'mermaidFlowRightToLeft',
} as const satisfies Record<MermaidFlowDirection, string>

export function MermaidFlowDirectionOptions() {
  const { t } = useTranslation('editor')
  return MERMAID_FLOW_DIRECTIONS.map((direction) => (
    <option key={direction} value={direction}>
      {t(directionLabels[direction])} ({direction})
    </option>
  ))
}
