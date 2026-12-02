import { useAssistantCopy } from './useAssistantCopy'
import type { AssistantToolPermissionMode } from '@/Assistant/assistantActionReview'
import CompactAssistantSelector from './CompactAssistantSelector'

export default function AssistantToolPermissionSelector({
  value,
  onChange,
  disabled,
}: {
  value: AssistantToolPermissionMode
  onChange: (value: AssistantToolPermissionMode) => void
  disabled?: boolean
}) {
  const copy = useAssistantCopy()
  return (
    <CompactAssistantSelector
      label={copy('assistantToolPermissions')}
      icon="settings"
      value={value}
      onChange={(next) => onChange(next as AssistantToolPermissionMode)}
      disabled={disabled}
      options={[
        {
          value: 'ask',
          label: copy('assistantAskEachTime'),
          abbreviation: copy('assistantAskShort'),
          description: copy('assistantAskDescription'),
        },
        {
          value: 'allow-read',
          label: copy('assistantReadsAllowed'),
          abbreviation: copy('assistantReadShort'),
          description: copy('assistantReadDescription'),
        },
        {
          value: 'allow-safe',
          label: copy('assistantSafeChanges'),
          abbreviation: copy('assistantSafeShort'),
          description: copy('assistantSafeDescription'),
        },
        {
          value: 'allow-all',
          label: copy('assistantAllReview'),
          abbreviation: copy('assistantReviewShort'),
          description: copy('assistantReviewDescription'),
        },
        {
          value: 'bypass',
          label: copy('assistantNoPrompts'),
          abbreviation: copy('assistantBypassShort'),
          description: copy('assistantBypassDescription'),
        },
      ]}
    />
  )
}
