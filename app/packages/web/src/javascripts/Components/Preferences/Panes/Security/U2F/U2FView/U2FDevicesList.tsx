import { FunctionComponent, useCallback } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'

import { Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'

type Props = {
  application: WebApplication
  devices: Array<{ id: string; name: string }>
  onDeviceDeleted: () => Promise<void>
  onDeleteFailed: () => void
}

const U2FDevicesList: FunctionComponent<Props> = ({ application, devices, onDeleteFailed, onDeviceDeleted }) => {
  const { t } = useTranslation(['settings', 'common'])
  const handleDeleteButtonOnClick = useCallback(
    async (authenticatorId: string) => {
      const deleteAuthenticatorOrError = await application.deleteAuthenticator.execute({
        authenticatorId,
      })

      if (deleteAuthenticatorOrError.isFailed()) {
        console.error('Unable to delete account passkey', deleteAuthenticatorOrError.getError())
        onDeleteFailed()

        return
      }

      await onDeviceDeleted()
    },
    [application, onDeviceDeleted, onDeleteFailed],
  )

  return (
    <div>
      {devices.length > 0 && (
        <>
          <Subtitle>{t('passkeyDevices')}</Subtitle>
          <div className="divide-border flex flex-grow flex-col divide-y">
            {devices.map((device) => (
              <div className="flex items-center py-2" key={`device-${device.id}`}>
                <Icon type="security" />
                <div className="ms-2 me-auto text-sm" dir="auto">
                  {device.name}
                </div>
                <Button
                  small
                  key={device.id}
                  label={t('common:delete')}
                  onClick={async () => handleDeleteButtonOnClick(device.id)}
                ></Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default observer(U2FDevicesList)
