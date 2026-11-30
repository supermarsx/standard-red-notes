import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '@/Components/ApplicationProvider'
import Switch from '@/Components/Switch/Switch'
import { SKELETON_LOADERS, useEditorBehavior } from '@/View/editorBehavior'
import { Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

export default function LoadingPreferences() {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const { policy, useSkeletonLoaders } = useEditorBehavior(application)
  const managed = policy.useSkeletonLoaders !== undefined
  const [error, setError] = useState(false)

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('loadingAppearance')}</Title>
        <Switch
          checked={useSkeletonLoaders}
          disabled={managed}
          onChange={(value) => {
            void application.setPreference(SKELETON_LOADERS, value).then(
              () => setError(false),
              () => setError(true),
            )
          }}
        >
          {t('useSkeletonLoaders')}
        </Switch>
        <Text>{t('useSkeletonLoadersHelp')}</Text>
        {managed && <Text>{t('editorControlsManaged')}</Text>}
        {error && <p role="alert">{t('loadingPreferenceSaveFailed')}</p>}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
