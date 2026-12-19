import { useTranslation } from 'react-i18next'
import { NativeFeatureIdentifier, FeatureStatus } from '@standardnotes/snjs'
import { FunctionComponent, useEffect, useState } from 'react'

import { WebApplication } from '@/Application/WebApplication'
import Encryption from './Encryption'
import PasscodeLock from './PasscodeLock'
import Privacy from './Privacy'
import Protections from './Protections'
import ErroredItems from './ErroredItems'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSubtabs, {
  PreferencesSubtab,
} from '@/Components/Preferences/PreferencesComponents/PreferencesSubtabs'
import { useTabState } from '@/Components/Tabs/useTabState'
import BiometricsLock from '@/Components/Preferences/Panes/Security/BiometricsLock'
import PasskeyLock from '@/Components/Preferences/Panes/Security/PasskeyLock'
import MultitaskingPrivacy from '@/Components/Preferences/Panes/Security/MultitaskingPrivacy'
import { TwoFactorAuth, is2FAEnabled as checkIf2FAIsEnabled } from './TwoFactorAuth/TwoFactorAuth'
import U2FView from './U2F/U2FView/U2FView'
import TwoFactorAuthView from './TwoFactorAuth/TwoFactorAuthView/TwoFactorAuthView'
import MagicLinkView from './TwoFactorAuth/MagicLink/MagicLinkView'
import AppPasswords from './AppPasswords/AppPasswords'
import TrustedDevices from './TrustedDevices/TrustedDevices'
import McpTokens from './McpTokens/McpTokens'
import CalDavTokens from './CalDav/CalDavTokens'
import Webhooks from './Webhooks/Webhooks'
import ServerAccessKey from './ServerAccessKey/ServerAccessKey'
import AccountRecovery from './AccountRecovery/AccountRecovery'

interface SecurityProps {
  application: WebApplication
}

const Security: FunctionComponent<SecurityProps> = (props) => {
  const { t } = useTranslation('settings')
  const isNativeMobileWeb = props.application.isNativeMobileWeb()
  const [is2FAEnabled, setIs2FAEnabled] = useState(false)
  const [canDisable2FA, setCanDisable2FA] = useState(true)

  const [auth] = useState(
    () =>
      new TwoFactorAuth(props.application.sessions, props.application.mfa, (status) =>
        setIs2FAEnabled(checkIf2FAIsEnabled(status)),
      ),
  )

  useEffect(() => {
    auth.fetchStatus()
  }, [auth])

  const onU2FDevicesLoaded = (devices: Array<{ id: string; name: string }>) => {
    setCanDisable2FA(devices.length === 0)
  }

  const isU2FFeatureAvailable =
    props.application.features.getFeatureStatus(
      NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.UniversalSecondFactor).getValue(),
    ) === FeatureStatus.Entitled && props.application.sessions.getUser() !== undefined

  const hasUser = props.application.sessions.getUser() !== undefined

  const tabState = useTabState({ defaultTab: 'encryption' })
  const request = props.application.preferencesController?.paneRequest
  const requested = props.application.preferencesController?.requestedSubtab
  const { setActiveTab } = tabState
  useEffect(() => {
    if (requested === 'tokens' && hasUser) setActiveTab('tokens')
  }, [request, requested, hasUser, setActiveTab])

  const tabs: PreferencesSubtab[] = [
    {
      id: 'encryption',
      title: t('encryption'),
      icon: 'lock',
      content: (
        <>
          <Encryption />
          <ServerAccessKey />
          {props.application.items.invalidNonVaultedItems.length > 0 && <ErroredItems />}
        </>
      ),
    },
    {
      id: 'app-lock',
      title: t('appLock'),
      icon: 'password',
      content: (
        <>
          <Protections application={props.application} />
          {isNativeMobileWeb && <MultitaskingPrivacy application={props.application} />}
          <PasscodeLock application={props.application} />
          {!isNativeMobileWeb && <PasskeyLock application={props.application} />}
          {isNativeMobileWeb && <BiometricsLock application={props.application} />}
        </>
      ),
    },
    {
      id: 'two-factor',
      title: t('twoFactor'),
      icon: 'authenticator',
      content: (
        <>
          <TwoFactorAuthView auth={auth} application={props.application} canDisable2FA={canDisable2FA} />
          {isU2FFeatureAvailable && (
            <U2FView
              application={props.application}
              is2FAEnabled={is2FAEnabled}
              loadAuthenticatorsCallback={onU2FDevicesLoaded}
            />
          )}
          {hasUser && <MagicLinkView application={props.application} />}
        </>
      ),
    },
    {
      id: 'tokens',
      title: t('tokensDevices'),
      icon: 'safe',
      hidden: !hasUser,
      content: (
        <>
          {hasUser && <TrustedDevices application={props.application} />}
          {hasUser && <AppPasswords application={props.application} />}
          {hasUser && <McpTokens application={props.application} />}
          {hasUser && <CalDavTokens application={props.application} />}
          {hasUser && <Webhooks application={props.application} />}
        </>
      ),
    },
    {
      id: 'privacy',
      title: t('privacyRecovery'),
      icon: 'restore',
      hidden: !hasUser,
      content: (
        <>
          {hasUser && <Privacy application={props.application} />}
          {hasUser && <AccountRecovery application={props.application} />}
        </>
      ),
    },
  ]

  return (
    <PreferencesPane>
      <PreferencesSubtabs state={tabState} tabs={tabs} />
    </PreferencesPane>
  )
}

export default Security
