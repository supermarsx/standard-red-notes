import { FunctionComponent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'

type Props = {
  onClick: () => void
  noteLocked: boolean
}

const EditingDisabledBanner: FunctionComponent<Props> = ({ onClick, noteLocked }) => {
  const { t } = useTranslation('notes')
  const [showDisabledCopy, setShowDisabledCopy] = useState(() => noteLocked)

  const background = showDisabledCopy ? 'bg-warning-faded' : 'bg-info-faded'
  const iconColor = showDisabledCopy ? 'text-accessory-tint-3' : 'text-accessory-tint-1'
  const textColor = showDisabledCopy ? 'text-warning' : 'text-accessory-tint-1'

  const text = t(showDisabledCopy ? 'editingDisabled' : 'noteActionAllowEditing')

  return (
    <div
      className={`relative flex items-center ${background} cursor-pointer px-3.5 py-2 text-sm`}
      onMouseLeave={() => {
        setShowDisabledCopy(true)
      }}
      onMouseOver={() => {
        setShowDisabledCopy(false)
      }}
      onClick={onClick}
    >
      {showDisabledCopy ? (
        <Icon type="pencil-off" className={`${iconColor} me-3 flex fill-current`} />
      ) : (
        <Icon type="pencil" className={`${iconColor} me-3 flex fill-current`} />
      )}
      <span className={textColor}>{text}</span>
    </div>
  )
}

export default EditingDisabledBanner
