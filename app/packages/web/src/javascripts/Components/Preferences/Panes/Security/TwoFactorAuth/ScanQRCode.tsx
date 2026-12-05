import { FunctionComponent } from 'react'
import { observer } from 'mobx-react-lite'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { TwoFactorActivation } from './TwoFactorActivation'
import AuthAppInfoTooltip from './AuthAppInfoPopup'
import CopyButton from './CopyButton'
import Bullet from './Bullet'
import { TotpQRCode } from './TotpQRCode'
import { useTranslation } from 'react-i18next'

type Props = {
  activation: TwoFactorActivation
}

const ScanQRCode: FunctionComponent<Props> = ({ activation: act }) => {
  const { t } = useTranslation('settings')
  return (
    <div className="flex flex-col items-center gap-5 px-4 py-4 md:flex-row md:items-start">
      <TotpQRCode uri={act.qrCode} />
      <div className="flex flex-grow flex-col gap-2">
        <div className="flex flex-row items-center">
          <Bullet />
          <div className="min-w-1" />
          <div className="text-sm">{t('totpOpenAuthenticator')}</div>
          <div className="min-w-2" />
          <AuthAppInfoTooltip />
        </div>
        <div className="flex flex-row items-center">
          <Bullet className="mt-2 self-start" />
          <div className="min-w-1" />
          <div className="flex-grow text-sm">{t('totpScanOrEnterKey')}</div>
        </div>
        <DecoratedInput
          className={{ container: 'ms-4 w-full max-w-92', input: 'text-start [direction:ltr]' }}
          aria-label={t('totpSecretKey')}
          disabled={true}
          value={act.secretKey}
          right={[<CopyButton copyValue={act.secretKey} />]}
        />
      </div>
    </div>
  )
}

export default observer(ScanQRCode)
