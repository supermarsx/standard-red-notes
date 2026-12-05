import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

export function TotpQRCode({ uri }: { uri: string }) {
  const { t } = useTranslation('settings')
  const label = t('totpQrCodeLabel')
  return (
    <div className="flex flex-shrink-0 flex-col items-center gap-2">
      <QRCodeSVG
        value={uri}
        size={180}
        marginSize={4}
        bgColor="#ffffff"
        fgColor="#000000"
        title={label}
        role="img"
        aria-label={label}
      />
      <a href={uri} className="text-info text-sm underline">
        {t('totpOpenInAuthenticator')}
      </a>
    </div>
  )
}
