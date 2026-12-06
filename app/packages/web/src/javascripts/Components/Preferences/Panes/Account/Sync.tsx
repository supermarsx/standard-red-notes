import { FunctionComponent } from 'react'
import { observer } from 'mobx-react-lite'

import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import { WebApplication } from '@/Application/WebApplication'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import { useAccountSync } from '@/Hooks/useAccountSync'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const Sync: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation('settings')
  const { syncing, lastSyncDate, syncNow } = useAccountSync(application)
  const date = formatDateForContextMenu(lastSyncDate, i18n.resolvedLanguage)

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <div className="flex flex-row items-center">
          <div className="flex flex-grow flex-col">
            <Title>{t('syncOverviewTitle')}</Title>
            <Text>{date ? t('syncLastSyncedAt', { date }) : t('syncNoPreviousSync')}</Text>
            <Button
              className="mt-3 min-w-20"
              label={t(syncing ? 'syncWorking' : 'syncNowButton')}
              disabled={syncing}
              onClick={syncNow}
            />
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Sync)
