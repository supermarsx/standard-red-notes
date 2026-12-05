import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { Text } from '@/Components/Preferences/PreferencesComponents/Content'

type Props = {
  unavailableReason?: string
}

const U2FDescription: FunctionComponent<Props> = ({ unavailableReason }) => {
  const { t } = useTranslation('settings')
  return (
    <div>
      <Text>{t('passkeyAccountHelp')}</Text>
      {unavailableReason && <Text className="text-warning italic">{unavailableReason}</Text>}
    </div>
  )
}

export default U2FDescription
