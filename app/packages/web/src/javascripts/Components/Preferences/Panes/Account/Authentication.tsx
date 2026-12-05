import Button from '@/Components/Button/Button'
import { Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { PrefKey } from '@standardnotes/snjs'
import { BrandMark } from '@/Branding/BrandMark'
import usePreference from '@/Hooks/usePreference'
import { AccountMenuPane } from '@/Components/AccountMenu/AccountMenuPane'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { c } from 'ttag'

type Props = {
  application: WebApplication
}

const Authentication: FunctionComponent<Props> = ({ application }) => {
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
      {c('Action').t`Sign in`}
    </button>
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <div className="flex flex-col items-center px-4 md:px-12">
          {showBranding && <BrandMark size={56} className="mb-3" />}
          <Title>{c('Title').t`You're not signed in`}</Title>
          <div className="mb-3 text-center text-base lg:text-sm">
            {c('Info')
              .t`Sign in to sync your notes and preferences across all your devices and enable end-to-end encryption.`}
          </div>
          <Button primary label={c('Action').t`Create free account`} onClick={clickRegister} className="mb-3" />
          <div className="text-base lg:text-sm">{c('Info').jt`Already have an account? ${loginLink}`}</div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Authentication)
