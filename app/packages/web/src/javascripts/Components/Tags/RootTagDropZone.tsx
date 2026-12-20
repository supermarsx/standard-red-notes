import Icon from '@/Components/Icon/Icon'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { classNames } from '@standardrednotes/utils'
import { observer } from 'mobx-react-lite'
import { DragEventHandler, FunctionComponent, useCallback, useState } from 'react'
import { TagDragDataFormat } from './DragNDrop'
import { useTranslation } from 'react-i18next'

type Props = {
  tagsState: NavigationController
}

const RootTagDropZone: FunctionComponent<Props> = ({ tagsState }) => {
  const { t } = useTranslation('settings')
  const [isOver, setIsOver] = useState(false)

  const removeDragIndicator = useCallback(() => {
    setIsOver(false)
  }, [])

  const onDragOver: DragEventHandler<HTMLDivElement> = useCallback((event): void => {
    if (event.dataTransfer.types.includes(TagDragDataFormat)) {
      event.preventDefault()
      setIsOver(true)
    }
  }, [])

  const onDrop: DragEventHandler<HTMLDivElement> = useCallback(
    (event): void => {
      setIsOver(false)
      const draggedTagUuid = event.dataTransfer.getData(TagDragDataFormat)
      if (!draggedTagUuid) {
        return
      }
      if (draggedTagUuid) {
        void tagsState.assignFolderParent(draggedTagUuid, undefined)
      }
    },
    [tagsState],
  )

  return (
    <div
      className={classNames('root-drop', isOver && 'active is-drag-over')}
      onDragExit={removeDragIndicator}
      onDragOver={onDragOver}
      onDragLeave={removeDragIndicator}
      onDrop={onDrop}
    >
      <Icon className="text-neutral" type="link-off" />
      <p className="content">{t('workspaceMoveTopicToRoot')}</p>
    </div>
  )
}

export default observer(RootTagDropZone)
