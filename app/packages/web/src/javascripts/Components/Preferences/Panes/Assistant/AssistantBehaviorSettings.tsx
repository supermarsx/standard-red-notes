import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import type { AssistantToolPermissionMode } from '@/Assistant/assistantActionReview'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import Switch from '@/Components/Switch/Switch'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Subtitle, Text } from '../../PreferencesComponents/Content'

const permissions = {
  ask: ['assistantPermissionAsk', 'assistantPermissionAskHelp'],
  'allow-read': ['assistantPermissionRead', 'assistantPermissionReadHelp'],
  'allow-safe': ['assistantPermissionSafe', 'assistantPermissionSafeHelp'],
  'allow-all': ['assistantPermissionAll', 'assistantPermissionAllHelp'],
  bypass: ['assistantPermissionBypass', 'assistantPermissionBypassHelp'],
} satisfies Record<AssistantToolPermissionMode, [string, string]>

type Props = {
  application: WebApplication
  permissionMode: AssistantToolPermissionMode
  changePermission: (value: AssistantToolPermissionMode) => void
  aiSearch: boolean
  changeAiSearch: (value: boolean) => void
  contextualSearch: boolean
  changeContextualSearch: (value: boolean) => void
}

export default function AssistantBehaviorSettings({
  application,
  permissionMode,
  changePermission,
  aiSearch,
  changeAiSearch,
  contextualSearch,
  changeContextualSearch,
}: Props) {
  const { t } = useTranslation('settings')
  const descriptionId = useId()
  const availability = getSelectionAIAvailability(application, (key) => t(key))
  const searchAction = t('search:aiSearchWithAi')
  const selection = permissions[permissionMode]
  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('assistantPermissionsTitle')}</Subtitle>
          <Text>{t('assistantPermissionsHelp')}</Text>
          <select
            className="border-border bg-default mt-3 w-full rounded border px-2 py-1.5 text-sm"
            value={permissionMode}
            onChange={(event) => changePermission(event.target.value as AssistantToolPermissionMode)}
            aria-label={t('assistantPermissionsMode')}
            aria-describedby={descriptionId}
          >
            {Object.entries(permissions).map(([value, [label]]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
          <Text className="mt-2">
            <span id={descriptionId}>{selection && t(selection[1])}</span>
          </Text>
        </PreferencesSegment>
      </PreferencesGroup>
      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex items-center justify-between">
            <div className="me-4 flex flex-col">
              <Subtitle>{t('assistantBehaviorLocalSearch')}</Subtitle>
              <Text>{t('assistantBehaviorLocalSearchHelp')}</Text>
            </div>
            <Switch aria-label={t('assistantBehaviorLocalSearch')} checked={aiSearch} onChange={changeAiSearch} />
          </div>
        </PreferencesSegment>
      </PreferencesGroup>
      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex items-center justify-between">
            <div className="me-4 flex flex-col">
              <Subtitle>{t('assistantBehaviorContextSearch')}</Subtitle>
              <Text>{t('assistantBehaviorContextSearchHelp', { action: searchAction })}</Text>
            </div>
            <Switch
              aria-label={t('assistantBehaviorContextSearch')}
              checked={contextualSearch}
              onChange={changeContextualSearch}
            />
          </div>
          {contextualSearch && (
            <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
              <Subtitle className="text-warning">{t('assistantBehaviorContextWarning')}</Subtitle>
              <Text className="mt-1">{t('assistantBehaviorContextWarningHelp', { action: searchAction })}</Text>
              <Text className="text-passive-1 mt-1">{t('assistantBehaviorContextScope')}</Text>
              {!availability.available && (
                <Text className="text-warning mt-1">
                  {availability.reason} {t('assistantBehaviorContextDisabled')}
                </Text>
              )}
            </div>
          )}
        </PreferencesSegment>
      </PreferencesGroup>
      <PreferencesGroup>
        <PreferencesSegment>
          <Subtitle>{t('assistantBehaviorResearch')}</Subtitle>
          <Text>{t('assistantBehaviorResearchHelp')}</Text>
          <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('assistantBehaviorResearchWarning')}</Subtitle>
            <Text className="mt-1">{t('assistantBehaviorResearchWarningHelp')}</Text>
            {!availability.available && <Text className="text-warning mt-1">{availability.reason}</Text>}
          </div>
        </PreferencesSegment>
      </PreferencesGroup>
    </>
  )
}
