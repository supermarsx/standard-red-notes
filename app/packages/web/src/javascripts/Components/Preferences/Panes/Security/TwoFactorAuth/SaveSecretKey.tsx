import DecoratedInput from '@/Components/Input/DecoratedInput'
import IconButton from '@/Components/Button/IconButton'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import CopyButton from './CopyButton'
import Bullet from './Bullet'
import { downloadSecretKey } from './download-secret-key'
import { TwoFactorActivation } from './TwoFactorActivation'
import { TotpQRCode } from './TotpQRCode'
import { useTranslation } from 'react-i18next'

type Props = {
  activation: TwoFactorActivation
}

const SaveSecretKey: FunctionComponent<Props> = ({ activation: act }) => {
  const { t } = useTranslation(['settings', 'common'])
  return (
    <div className="flex flex-col items-center gap-5 px-4 py-4 md:flex-row md:items-start">
      <TotpQRCode uri={act.qrCode} />
      <div className="flex flex-grow flex-col">
        <div className="flex flex-row flex-wrap items-center gap-1">
          <Bullet />
          <div className="text-sm">{t('totpSaveSecretKey')}</div>
          <DecoratedInput
            disabled={true}
            aria-label={t('totpSecretKey')}
            right={[
              <CopyButton copyValue={act.secretKey} />,
              <IconButton
                focusable={false}
                title={t('common:download')}
                icon="download"
                className="p-0"
                onClick={() => {
                  downloadSecretKey(act.secretKey, t('totpSecretKeyFilename'))
                }}
              />,
            ]}
            value={act.secretKey}
            className={{ container: 'ms-2', input: 'text-start [direction:ltr]' }}
          />
        </div>
        <div className="h-2" />
        <div className="flex flex-row items-center">
          <Bullet />
          <div className="min-w-1" />
          <div className="text-sm">{t('totpSecretKeyHelp')}</div>
        </div>
      </div>
    </div>
  )
}

export default observer(SaveSecretKey)
