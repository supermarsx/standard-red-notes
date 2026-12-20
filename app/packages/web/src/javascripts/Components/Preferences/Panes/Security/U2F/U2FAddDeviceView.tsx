import { FunctionComponent, useCallback, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { AddAuthenticator } from '@standardrednotes/snjs'

import DecoratedInput from '@/Components/Input/DecoratedInput'
import Modal from '@/Components/Modal/Modal'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { useApplication } from '@/Components/ApplicationProvider'

type Props = {
  addAuthenticator: AddAuthenticator
  onDeviceAddingModalToggle: (show: boolean) => void
  onDeviceAdded: () => Promise<void>
}

const U2FAddDeviceView: FunctionComponent<Props> = ({ addAuthenticator, onDeviceAddingModalToggle, onDeviceAdded }) => {
  const application = useApplication()
  const { t } = useTranslation(['settings', 'common'])

  const [deviceName, setDeviceName] = useState('')
  const [error, setError] = useState<
    'passkeyNameRequired' | 'passkeySignInRequired' | 'passkeyRegistrationFailed' | null
  >(null)

  const handleDeviceNameChange = useCallback((deviceName: string) => {
    setDeviceName(deviceName)
  }, [])

  const handleAddDeviceClick = useCallback(async () => {
    if (!deviceName) {
      setError('passkeyNameRequired')
      return
    }

    const user = application.sessions.getUser()
    if (user === undefined) {
      setError('passkeySignInRequired')
      return
    }

    setError(null)
    const authenticatorAddedOrError = await addAuthenticator.execute({
      userUuid: user.uuid,
      authenticatorName: deviceName,
    })
    if (authenticatorAddedOrError.isFailed()) {
      console.error('Unable to register account passkey', authenticatorAddedOrError.getError())
      setError('passkeyRegistrationFailed')
      return
    }

    onDeviceAddingModalToggle(false)
    await onDeviceAdded()
  }, [deviceName, application, addAuthenticator, onDeviceAddingModalToggle, onDeviceAdded])

  const closeModal = () => {
    onDeviceAddingModalToggle(false)
  }

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  return (
    <Modal
      title={t('passkeyAddAccount')}
      close={closeModal}
      actions={[
        {
          label: t('common:cancel'),
          type: 'cancel',
          onClick: closeModal,
          mobileSlot: 'left',
          hidden: !isMobileScreen,
        },
        {
          label: t('common:add'),
          type: 'primary',
          onClick: handleAddDeviceClick,
          mobileSlot: 'right',
        },
      ]}
    >
      <div className="flex px-4 py-4">
        <div className="ms-4 flex flex-grow flex-col gap-1">
          <label htmlFor="u2f-device-name" className="mb-2 text-sm font-semibold">
            {t('passkeyDeviceName')}
          </label>
          <DecoratedInput
            autofocus
            id="u2f-device-name"
            className={{ container: 'w-92' }}
            value={deviceName}
            onChange={handleDeviceNameChange}
            onEnter={handleAddDeviceClick}
          />
          {error && (
            <div className="text-danger mt-1.5" role="alert">
              {t(error)}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default observer(U2FAddDeviceView)
