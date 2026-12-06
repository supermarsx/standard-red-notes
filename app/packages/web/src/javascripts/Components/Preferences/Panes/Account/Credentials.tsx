import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import { useCallback, useState, FunctionComponent } from 'react'
import ChangeEmail from '@/Components/Preferences/Panes/Account/ChangeEmail/ChangeEmail'
import PasswordWizard from '@/Components/PasswordWizard/PasswordWizard'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import { Trans, useTranslation } from 'react-i18next'
import { formatDateForContextMenu } from '@/Utils/DateUtils'

type Props = {
  application: WebApplication
}

const Credentials: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation('settings')
  const [isChangeEmailDialogOpen, setIsChangeEmailDialogOpen] = useState(false)
  const [shouldShowPasswordWizard, setShouldShowPasswordWizard] = useState(false)

  const user = application.sessions.getUser()

  const passwordCreatedOn = formatDateForContextMenu(application.getUserPasswordCreationDate(), i18n.resolvedLanguage)

  const presentPasswordWizard = useCallback(() => {
    setShouldShowPasswordWizard(true)
  }, [])

  const dismissPasswordWizard = useCallback(() => {
    setShouldShowPasswordWizard(false)
  }, [])

  const closeChangeEmailDialog = () => setIsChangeEmailDialogOpen(false)

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('credentialsTitle')}</Title>
          <Subtitle>{t('account:email')}</Subtitle>
          {user?.email && (
            <Text>
              <Trans
                t={t}
                i18nKey="credentialsSignedInAs"
                components={{ address: <bdi className="wrap font-bold">{user.email}</bdi> }}
              />
            </Text>
          )}
          <Button
            className="mt-3 min-w-20"
            label={t('changeEmailTitle')}
            onClick={() => {
              setIsChangeEmailDialogOpen(true)
            }}
          />
          <HorizontalSeparator classes="my-4" />
          <Subtitle>{t('account:password')}</Subtitle>
          {passwordCreatedOn && <Text>{t('credentialsPasswordChangedAt', { date: passwordCreatedOn })}</Text>}
          <Button className="mt-3 min-w-20" label={t('credentialsChangePassword')} onClick={presentPasswordWizard} />
          <ModalOverlay isOpen={isChangeEmailDialogOpen} close={closeChangeEmailDialog}>
            <ChangeEmail onCloseDialog={closeChangeEmailDialog} application={application} />
          </ModalOverlay>
        </PreferencesSegment>
      </PreferencesGroup>
      <ModalOverlay isOpen={shouldShowPasswordWizard} close={dismissPasswordWizard}>
        <PasswordWizard application={application} dismissModal={dismissPasswordWizard} />
      </ModalOverlay>
    </>
  )
}

export default observer(Credentials)
