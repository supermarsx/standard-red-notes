import { useTranslation } from 'react-i18next'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Subtitle, Text } from '../../PreferencesComponents/Content'
import type { ServerManagedAssistantConfig, ServerManagedAssistantConfigError } from './useServerManagedAssistantConfig'

export const ServerManagedAssistantConfiguration = ({
  config,
  loadError,
}: {
  config: ServerManagedAssistantConfig | null
  loadError: ServerManagedAssistantConfigError | null
}) => {
  const { t } = useTranslation(['settings', 'editor'])
  const provider = config?.effectiveProfile?.provider || config?.defaultProvider || ''
  const model = config?.effectiveProfile?.model || config?.defaultModel || ''

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Subtitle>{t('assistantManagedTitle')}</Subtitle>
        {loadError ? (
          <>
            <Text className="text-danger">{t('assistantManagedError')}</Text>
            {loadError.status !== undefined && (
              <Text>{t('editor:assistantTransportProxyHttp', { status: loadError.status })}</Text>
            )}
            <Text className="mt-2">{t('assistantManagedRetry')}</Text>
          </>
        ) : config === null ? (
          <SkeletonList count={3} label={t('assistantManagedLoading')} />
        ) : !provider ? (
          <Text>{t('assistantManagedMissing')}</Text>
        ) : (
          <>
            <Text>{t('assistantManagedHelp')}</Text>
            <dl
              aria-label={t('assistantManagedTitle')}
              className="border-border bg-contrast mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded border p-3 text-sm"
            >
              <dt className="font-semibold">{t('assistantManagedProfile')}</dt>
              <dd>{config.effectiveProfile?.name || t('assistantManagedLegacy')}</dd>
              <dt className="font-semibold">{t('adminProfilesProvider')}</dt>
              <dd>{provider}</dd>
              <dt className="font-semibold">{t('adminProfilesModel')}</dt>
              <dd>{model || t('editor:assistantProviderDefault')}</dd>
            </dl>
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
