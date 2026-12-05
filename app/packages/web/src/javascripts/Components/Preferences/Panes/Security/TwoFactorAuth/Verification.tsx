import DecoratedInput from '@/Components/Input/DecoratedInput'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import Bullet from './Bullet'
import { TwoFactorActivation } from './TwoFactorActivation'

type Props = {
  activation: TwoFactorActivation
}

const Verification: FunctionComponent<Props> = ({ activation: act }) => {
  const { t } = useTranslation('settings')
  const secretKeyClass = act.verificationStatus === 'invalid-secret' ? 'border-danger' : ''
  const authTokenClass = act.verificationStatus === 'invalid-auth-code' ? 'border-danger' : ''
  return (
    <div className="flex h-33 flex-row items-center px-4 py-4">
      <div className="flex flex-grow flex-col gap-4">
        <div className="flex flex-row flex-wrap items-center gap-1">
          <div className="text-sm">
            <Bullet className="align-middle" />
            <span className="align-middle">{t('totpEnterSecretKey')}</span>
          </div>
          <DecoratedInput
            aria-label={t('totpSecretKey')}
            className={{ container: `ms-2 w-full md:w-96 ${secretKeyClass}`, input: 'text-start [direction:ltr]' }}
            onChange={act.setInputSecretKey}
          />
        </div>
        <div className="flex flex-row flex-wrap items-center gap-1">
          <div className="text-sm">
            <Bullet className="align-middle" />
            <span className="align-middle">{t('totpEnterCode')}</span>
          </div>
          <DecoratedInput
            aria-label={t('totpEnterCode')}
            className={{ container: `ms-2 w-full md:w-30 ${authTokenClass}`, input: 'text-start [direction:ltr]' }}
            onChange={act.setInputOtpToken}
          />
        </div>
        {act.verificationStatus === 'invalid-auth-code' && (
          <div className="text-danger flex-grow text-sm">{t('totpInvalidCode')}</div>
        )}
        {act.verificationStatus === 'invalid-secret' && (
          <div className="text-danger flex-grow text-sm">{t('totpInvalidSecretKey')}</div>
        )}
      </div>
    </div>
  )
}

export default observer(Verification)
