import { Subtitle } from '@/Components/Preferences/PreferencesComponents/Content'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { TwoFactorActivation } from './TwoFactorActivation'
import { useTranslation } from 'react-i18next'

type Props = {
  activation: TwoFactorActivation
}

const TwoFactorSuccess: FunctionComponent<Props> = () => {
  const { t } = useTranslation('settings')
  return (
    <div className="flex flex-row items-center px-4 py-4">
      <div className="flex flex-row items-center justify-center pt-2">
        <Subtitle>{t('totpEnabledHelp')}</Subtitle>
      </div>
    </div>
  )
}

export default observer(TwoFactorSuccess)
