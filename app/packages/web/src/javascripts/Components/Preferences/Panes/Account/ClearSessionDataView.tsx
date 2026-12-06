import Button from '@/Components/Button/Button'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { useApplication } from '@/Components/ApplicationProvider'
import { useTranslation } from 'react-i18next'

const ClearSessionDataView: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('clearWorkspace')}</Title>
        <Text className="mb-3">{t('otherSessionsWorkspaceHelp')}</Text>
        <Button
          colorStyle="danger"
          label={t('clearWorkspace')}
          onClick={() => {
            application.accountMenuController.setSigningOut(true)
          }}
        />
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(ClearSessionDataView)
