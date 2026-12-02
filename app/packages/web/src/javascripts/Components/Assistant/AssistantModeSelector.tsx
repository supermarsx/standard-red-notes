import { useAssistantCopy, type AssistantCopy } from './useAssistantCopy'
import type { AssistantConversationMode } from '@/Assistant/conversationModes'
import CompactAssistantSelector, { type CompactAssistantOption } from './CompactAssistantSelector'

const modes = (copy: AssistantCopy): CompactAssistantOption[] => [
  {
    value: 'chat',
    abbreviation: copy('assistantModeChat'),
    label: copy('assistantModeChat'),
    description: copy('assistantChatModeDescription'),
  },
  {
    value: 'agent',
    abbreviation: copy('assistantModeAgent'),
    label: copy('assistantModeAgent'),
    description: copy('assistantAgentModeDescription'),
  },
  {
    value: 'plan',
    abbreviation: copy('assistantPlan'),
    label: copy('assistantPlan'),
    description: copy('assistantPlanModeDescription'),
  },
  {
    value: 'research',
    abbreviation: copy('assistantResearchShort'),
    label: copy('assistantModeResearch'),
    description: copy('assistantResearchModeDescription'),
  },
  {
    value: 'deep-research',
    abbreviation: copy('assistantDeepShort'),
    label: copy('assistantModeDeepResearch'),
    description: copy('assistantDeepResearchModeDescription'),
  },
]

export default function AssistantModeSelector({
  value,
  onChange,
  disabled,
}: {
  value: AssistantConversationMode
  onChange: (mode: AssistantConversationMode) => void
  disabled?: boolean
}) {
  const copy = useAssistantCopy()
  return (
    <CompactAssistantSelector
      label={copy('assistantMode')}
      icon="assistant"
      value={value}
      onChange={(next) => onChange(next as AssistantConversationMode)}
      disabled={disabled}
      options={modes(copy)}
    />
  )
}
