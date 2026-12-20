import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import { SmartView } from '@standardrednotes/snjs'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  view: SmartView
  onEdit: () => void
  onDelete: (view: SmartView) => void
}

const SmartViewItem = ({ view, onEdit, onDelete }: Props) => {
  const { t } = useTranslation('common')
  const onClickDelete = useCallback(() => onDelete(view), [onDelete, view])

  return (
    <div className="flex items-center gap-2 py-1.5">
      <Icon type={view.iconString} size="custom" className="h-5.5 w-5.5 flex-shrink-0" />
      <span className="mr-auto overflow-hidden text-sm text-ellipsis">{view.title}</span>
      <Button small onClick={onEdit}>
        {t('edit')}
      </Button>
      <Button small onClick={onClickDelete}>
        {t('delete')}
      </Button>
    </div>
  )
}

export default SmartViewItem
