import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { FunctionComponent } from 'react'
import { SNNote } from '@standardrednotes/snjs'
import { LargeNoteThreshold } from '@/Constants/Constants'
import HorizontalSeparator from '../Shared/HorizontalSeparator'

export const NoteSizeWarning: FunctionComponent<{
  note: SNNote
}> = ({ note }) => {
  const { t } = useTranslation('notes')
  return new Blob([note.text]).size > LargeNoteThreshold ? (
    <>
      <HorizontalSeparator classes="mt-2" />
      <div className="bg-warning-faded relative flex items-center px-3 py-3.5">
        <Icon type="warning" className="text-accessory-tint-3 mr-3 flex-shrink-0" />
        <div className="leading-140% max-w-80% text-warning select-none">{t('syncSizeWarning')}</div>
      </div>
    </>
  ) : null
}
