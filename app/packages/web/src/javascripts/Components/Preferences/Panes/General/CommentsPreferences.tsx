import { useApplication } from '@/Components/ApplicationProvider'
import { useTranslation } from 'react-i18next'
import usePreference from '@/Hooks/usePreference'
import Switch from '@/Components/Switch/Switch'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import {
  COMMENT_INDICATORS_PREF_KEY,
  COMMENT_NOTIFY_DEFAULT_PREF_KEY,
  showCommentIndicators,
  notifyOthersByDefault,
} from '@/Comments/CommentPreferences'

export default function CommentsPreferences() {
  const { t } = useTranslation('settings')
  const application = useApplication()
  const indicators = showCommentIndicators(usePreference(COMMENT_INDICATORS_PREF_KEY))
  const notify = notifyOthersByDefault(usePreference(COMMENT_NOTIFY_DEFAULT_PREF_KEY))
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('settingsCommentsTitle')}</Title>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div>
            <Subtitle>{t('settingsCommentIndicators')}</Subtitle>
            <Text>{t('settingsCommentIndicatorsDescription')}</Text>
          </div>
          <Switch
            checked={indicators}
            onChange={(value) => {
              void application.setPreference(COMMENT_INDICATORS_PREF_KEY, value).catch(console.error)
            }}
          >
            <span className="sr-only">{t('settingsCommentIndicators')}</span>
          </Switch>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <div>
            <Subtitle>{t('settingsCommentNotify')}</Subtitle>
            <Text>{t('settingsCommentNotifyDescription')}</Text>
          </div>
          <Switch
            checked={notify}
            onChange={(value) => {
              void application.setPreference(COMMENT_NOTIFY_DEFAULT_PREF_KEY, value).catch(console.error)
            }}
          >
            <span className="sr-only">{t('settingsCommentNotify')}</span>
          </Switch>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
