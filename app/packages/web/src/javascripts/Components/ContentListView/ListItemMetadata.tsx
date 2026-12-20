import { CollectionSort, CollectionSortProperty } from '@standardrednotes/snjs'
import { FunctionComponent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ListableContentItem } from './Types/ListableContentItem'

type Props = {
  item: {
    protected: ListableContentItem['protected']
    updatedAtString?: ListableContentItem['updatedAtString']
    createdAtString?: ListableContentItem['createdAtString']
  }
  hideDate: boolean
  sortBy: CollectionSortProperty | undefined
  lastEditor?: ReactNode
}

const ListItemMetadata: FunctionComponent<Props> = ({ item, hideDate, sortBy, lastEditor }) => {
  const { t } = useTranslation('notes')
  const showModifiedDate = sortBy === CollectionSort.UpdatedAt

  if (hideDate && !item.protected) {
    return null
  }

  return (
    <div className="leading-1.4 mt-0.5 text-sm opacity-50 lg:text-xs">
      {item.protected && (
        <span>
          {t('protected')} {hideDate ? '' : ' • '}
        </span>
      )}
      {!hideDate && showModifiedDate && (
        <span>
          {t('modified')} {item.updatedAtString || t('now')}
          {lastEditor}
        </span>
      )}
      {!hideDate && !showModifiedDate && <span>{item.createdAtString || t('now')}</span>}
    </div>
  )
}

export default ListItemMetadata
