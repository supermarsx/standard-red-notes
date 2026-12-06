import type { WebApplication } from '@/Application/WebApplication'
import StorageUsagePanel from '@/Components/StorageUsage/StorageUsagePanel'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { Title } from '../../PreferencesComponents/Content'
import FilesSection from './Files'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

const AccountStorage = ({ application }: { application: WebApplication }) => {
  const { t } = useTranslation('settings')
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('storageUsageTitle')}</Title>
        <StorageUsagePanel application={application} embedded />
        {application.featuresController.entitledToFiles && <FilesSection application={application} embedded />}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(AccountStorage)
