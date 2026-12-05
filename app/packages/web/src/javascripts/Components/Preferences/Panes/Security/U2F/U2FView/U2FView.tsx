import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import { WebApplication } from '@/Application/WebApplication'

import U2FTitle from './U2FTitle'
import U2FDescription from './U2FDescription'
import Button from '@/Components/Button/Button'
import U2FAddDeviceView from '../U2FAddDeviceView'
import U2FDevicesList from './U2FDevicesList'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import RecoveryCodeBanner from '@/Components/RecoveryCodeBanner/RecoveryCodeBanner'
import {
  getAccountPasskeyRegistrationUnavailableReason,
  getWebAuthnUnavailableReason,
} from '@/AppLockPasskey/passkeyAvailability'

type Props = {
  application: WebApplication
  is2FAEnabled: boolean
  loadAuthenticatorsCallback: (devices: Array<{ id: string; name: string }>) => void
}

const U2FView: FunctionComponent<Props> = ({ application, is2FAEnabled, loadAuthenticatorsCallback }) => {
  const { t } = useTranslation('settings')
  const [showDeviceAddingModal, setShowDeviceAddingModal] = useState(false)
  const [devices, setDevices] = useState<Array<{ id: string; name: string }>>([])
  const [error, setError] = useState<'passkeyListFailed' | 'passkeyDeleteFailed' | null>(null)
  const unavailableReason = getAccountPasskeyRegistrationUnavailableReason({
    isSignedIn: application.sessions.getUser() !== undefined,
    isFullU2FClient: application.isFullU2FClient,
    is2FAEnabled,
    webAuthnUnavailableReason: getWebAuthnUnavailableReason(),
  })
  const registrationUnavailableReason = unavailableReason && t(unavailableReason)

  const handleAddDeviceClick = useCallback(() => {
    setShowDeviceAddingModal(true)
  }, [])

  const handleDeviceDeleteError = useCallback(() => setError('passkeyDeleteFailed'), [])

  const loadAuthenticatorDevices = useCallback(async () => {
    const authenticatorListOrError = await application.listAuthenticators.execute()
    if (authenticatorListOrError.isFailed()) {
      console.error('Unable to load account passkeys', authenticatorListOrError.getError())
      setError('passkeyListFailed')

      return
    }

    const authenticatorList = authenticatorListOrError.getValue()
    setError(null)
    setDevices(authenticatorList)
    loadAuthenticatorsCallback(authenticatorList)
  }, [setError, setDevices, application, loadAuthenticatorsCallback])

  useEffect(() => {
    loadAuthenticatorDevices().catch((error) => {
      console.error('Unable to load account passkeys', error)
      setError('passkeyListFailed')
    })
  }, [loadAuthenticatorDevices])

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <div className="flex flex-col">
            <U2FTitle />
            <U2FDescription unavailableReason={registrationUnavailableReason} />
          </div>
        </PreferencesSegment>
        <PreferencesSegment classes="mt-2">
          {error && (
            <div className="text-danger" role="alert">
              {t(error)}
            </div>
          )}
          <U2FDevicesList
            application={application}
            devices={devices}
            onDeleteFailed={handleDeviceDeleteError}
            onDeviceDeleted={loadAuthenticatorDevices}
          />
          <Button
            className="mt-1"
            disabled={registrationUnavailableReason !== undefined}
            disabledReason={registrationUnavailableReason}
            label={t('passkeyAddAccount')}
            primary
            onClick={handleAddDeviceClick}
          />
        </PreferencesSegment>
        {devices.length > 0 && (
          <PreferencesSegment>
            <div className="mt-3">
              <RecoveryCodeBanner application={application} />
            </div>
          </PreferencesSegment>
        )}
      </PreferencesGroup>
      <ModalOverlay isOpen={showDeviceAddingModal} close={() => setShowDeviceAddingModal(false)}>
        <U2FAddDeviceView
          onDeviceAddingModalToggle={setShowDeviceAddingModal}
          onDeviceAdded={loadAuthenticatorDevices}
          addAuthenticator={application.addAuthenticator}
        />
      </ModalOverlay>
    </>
  )
}

export default observer(U2FView)
