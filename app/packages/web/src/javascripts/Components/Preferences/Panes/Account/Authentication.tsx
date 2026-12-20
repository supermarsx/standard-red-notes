import Button from '@/Components/Button/Button'
import { Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { PrefKey } from '@standardrednotes/snjs'
import { BrandMark } from '@/Branding/BrandMark'
import usePreference from '@/Hooks/usePreference'
import { AccountMenuPane } from '@/Components/AccountMenu/AccountMenuPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const Authentication: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('auth')
  const showBranding = usePreference(PrefKey.ShowInAppBranding) === true

  const clickSignIn = () => {
    application.preferencesController.closePreferences()
    application.accountMenuController.setCurrentPane(AccountMenuPane.SignIn)
    application.accountMenuController.setShow(true)
  }

  const clickRegister = () => {
    application.preferencesController.closePreferences()
    application.accountMenuController.setCurrentPane(AccountMenuPane.Register)
    application.accountMenuController.setShow(true)
  }

  const loginLink = (
    <button className="bg-default text-info cursor-pointer border-0 p-0 underline" onClick={clickSignIn}>
      {t('account:signIn')}
    </button>
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <div className="flex flex-col items-center px-4 md:px-12">
          {showBranding && <BrandMark size={56} className="mb-3" />}
          <Title>{t('settings:syncSignedOut')}</Title>
          <div className="mb-3 text-center text-base lg:text-sm">{t('signInOrRegisterToSync')}</div>
          <Button primary label={t('createFreeAccount')} onClick={clickRegister} className="mb-3" />
          <div className="text-base lg:text-sm">
            {t('alreadyHaveAccount')} {loginLink}
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Authentication)
