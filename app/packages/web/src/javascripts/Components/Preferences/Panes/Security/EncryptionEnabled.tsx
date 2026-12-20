import { useApplication } from '@/Components/ApplicationProvider'
import Icon from '@/Components/Icon/Icon'
import { ContentType, StaticItemCounter } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import EncryptionStatusItem from './EncryptionStatusItem'

const EncryptionEnabled: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()
  const itemCounter = new StaticItemCounter()
  const count = itemCounter.countNotesAndTags(
    application.items.getItems([ContentType.TYPES.Note, ContentType.TYPES.Tag]),
  )
  const files = application.items.getItems([ContentType.TYPES.File])
  const notes = t('encryptionCountNotes', { count: count.notes })
  const tags = t('encryptionCountTags', { count: count.tags })
  const archived = t('encryptionCountArchived', { count: count.archived })
  const deleted = t('encryptionCountDeleted', { count: count.deleted })
  const filesCount = t('encryptionCountFiles', { count: files.length })

  const noteIcon = <Icon type="rich-text" className="min-h-5 min-w-5" />
  const tagIcon = <Icon type="hashtag" className="min-h-5 min-w-5" />
  const archiveIcon = <Icon type="archive" className="min-h-5 min-w-5" />
  const trashIcon = <Icon type="trash" className="min-h-5 min-w-5" />
  const filesIcon = <Icon type="folder" className="min-h-5 min-w-5" />

  return (
    <>
      <div className="flex flex-row flex-wrap items-start pt-1.5 md:pb-1">
        <EncryptionStatusItem status={notes} icon={noteIcon} />
        <div className="min-w-3" />
        <EncryptionStatusItem status={filesCount} icon={filesIcon} />
        <div className="min-w-3" />
        <EncryptionStatusItem status={tags} icon={tagIcon} />
        <div className="min-w-3" />
        <EncryptionStatusItem status={archived} icon={archiveIcon} />
        <div className="min-w-3" />
        <EncryptionStatusItem status={deleted} icon={trashIcon} />
      </div>
    </>
  )
}

export default observer(EncryptionEnabled)
