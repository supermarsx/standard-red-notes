import { LinkingController } from '@/Controllers/LinkingController'
import { observer } from 'mobx-react-lite'
import LinkedItemMeta from './LinkedItemMeta'
import { LinkableItem } from '@/Utils/Items/Search/LinkableItem'
import { LinkedItemSearchResultsAddTagOption } from './LinkedItemSearchResultsAddTagOption'
import { useCallback } from 'react'

type Props = {
  createAndAddNewTag: LinkingController['createAndAddNewTag']
  linkItems: LinkingController['linkItems']
  results: LinkableItem[]
  searchQuery: string
  shouldShowCreateTag: boolean
  onClickCallback?: () => void
  item: LinkableItem
}

const LinkedItemSearchResults = ({
  createAndAddNewTag,
  linkItems,
  results,
  searchQuery,
  shouldShowCreateTag,
  onClickCallback,
  item,
}: Props) => {
  const onClickAddNew = useCallback(
    (searchQuery: string) => {
      void createAndAddNewTag(searchQuery)
      onClickCallback?.()
    },
    [createAndAddNewTag, onClickCallback],
  )

  return (
    <div className="my-1">
      {results.map((result) => (
        <button
          key={result.uuid}
          className="hover:bg-contrast hover:text-foreground focus:bg-info-backdrop flex w-full items-center justify-between gap-4 overflow-hidden px-3 py-2"
          onClick={() => {
            void linkItems(item, result)
            onClickCallback?.()
          }}
        >
          <LinkedItemMeta item={result} searchQuery={searchQuery} />
        </button>
      ))}
      {shouldShowCreateTag && (
        <LinkedItemSearchResultsAddTagOption searchQuery={searchQuery} onClickCallback={onClickAddNew} />
      )}
    </div>
  )
}

export default observer(LinkedItemSearchResults)
