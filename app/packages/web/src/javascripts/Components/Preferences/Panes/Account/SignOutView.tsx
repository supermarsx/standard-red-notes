import Button from '@/Components/Button/Button'
import OtherSessionsSignOutContainer from '@/Components/OtherSessionsSignOut/OtherSessionsSignOut'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { Subtitle, Title, Text } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import ClearSessionDataView from './ClearSessionDataView'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const SignOutView: FunctionComponent<Props> = observer(({ application }) => {
  const { t } = useTranslation(['settings', 'account', 'auth'])
  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('account:signOut')}</Title>
          <Subtitle>{t('otherSessionsDevices')}</Subtitle>
          <Text>{t('otherSessionsLaunchHelp')}</Text>
          <div className="mt-3 flex flex-row flex-wrap gap-3">
            <Button
              label={t('otherSessionsLaunch')}
              onClick={() => {
                application.accountMenuController.setOtherSessionsSignOut(true)
              }}
            />
            <Button label={t('sessionManage')} onClick={() => application.openSessionsModal()} />
          </div>
        </PreferencesSegment>
        <HorizontalSeparator classes="my-4" />
        <PreferencesSegment>
          <Subtitle>{t('otherSessionsWorkspace')}</Subtitle>
          <Text>{t('otherSessionsWorkspaceHelp')}</Text>
          <Button
            className="mt-3"
            colorStyle="danger"
            label={t('auth:signOutWorkspace')}
            onClick={() => {
              application.accountMenuController.setSigningOut(true)
            }}
          />
        </PreferencesSegment>
      </PreferencesGroup>
      <OtherSessionsSignOutContainer application={application} />
    </>
  )
})

SignOutView.displayName = 'SignOutView'

const SignOutWrapper: FunctionComponent<Props> = ({ application }) => {
  if (!application.hasAccount()) {
    return <ClearSessionDataView />
  }
  return <SignOutView application={application} />
}

export default observer(SignOutWrapper)
