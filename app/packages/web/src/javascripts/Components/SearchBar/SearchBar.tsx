import { ItemListController } from '@/Controllers/ItemList/ItemListController'
import { KeyboardKey } from '@standardrednotes/ui-services'
import { useCallback, KeyboardEventHandler, useRef } from 'react'
import SearchOptions from '@/Components/SearchOptions/SearchOptions'
import AdvancedSearchOptions from '@/Components/SearchOptions/AdvancedSearchOptions'
import AiContextualSearch from '@/Components/SearchOptions/AiContextualSearch'
import { SearchOptionsController } from '@/Controllers/SearchOptionsController'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '../Icon/Icon'
import DecoratedInput from '../Input/DecoratedInput'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import ClearInputButton from '../ClearInputButton/ClearInputButton'
import { ElementIds } from '@/Constants/ElementIDs'
import { classNames } from '@standardrednotes/snjs'

type Props = {
  application: WebApplication
  itemListController: ItemListController
  searchOptionsController: SearchOptionsController
  explorer?: boolean
  hideOptions?: boolean
}

const SearchBar = ({
  application,
  itemListController,
  searchOptionsController,
  explorer,
  hideOptions = false,
}: Props) => {
  const { t } = useTranslation('search')
  const searchBarRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const { noteFilterText, setNoteFilterText, clearFilterText, onFilterEnter } = itemListController

  const onNoteFilterTextChange = useCallback(
    (text: string) => {
      setNoteFilterText(text)
    },
    [setNoteFilterText],
  )

  const onNoteFilterKeyUp: KeyboardEventHandler = useCallback(
    (e) => {
      if (!e.nativeEvent.isComposing && e.key === KeyboardKey.Enter) {
        onFilterEnter()
      }
    },
    [onFilterEnter],
  )

  const onClearSearch = useCallback(() => {
    clearFilterText()
    searchInputRef.current?.focus()
  }, [clearFilterText])

  const field = (
    <DecoratedInput
      autocomplete={false}
      id={ElementIds.SearchBar}
      className={{
        container: explorer ? 'explorer-input min-w-0 flex-1 px-1' : 'px-1',
        input: 'placeholder:text-passive-0 text-base lg:text-sm',
      }}
      aria-label={t('placeholder')}
      onKeyDown={
        explorer
          ? (event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && noteFilterText) {
                event.preventDefault()
                event.stopPropagation()
                onClearSearch()
              }
            }
          : undefined
      }
      placeholder={t('placeholder')}
      value={noteFilterText}
      ref={searchInputRef}
      onChange={onNoteFilterTextChange}
      onKeyUp={onNoteFilterKeyUp}
      left={[<Icon type="search" className="text-passive-1 mr-1 h-4.5 w-4.5 flex-shrink-0" />]}
      right={[noteFilterText && <ClearInputButton aria-label={t('editor:clearSearch')} onClick={onClearSearch} />]}
      roundedFull={!explorer}
    />
  )
  if (explorer) {
    return (
      <div className="explorer-search min-w-0" role="search" ref={searchBarRef}>
        <div className="flex items-center gap-2">
          {field}
          {!hideOptions && (
            <AdvancedSearchOptions itemListController={itemListController} searchOptions={searchOptionsController} />
          )}
        </div>
        {!hideOptions && noteFilterText && (
          <AiContextualSearch application={application} itemListController={itemListController} />
        )}
      </div>
    )
  }
  return (
    <div className="group pt-3 pb-0.5" role="search" ref={searchBarRef}>
      {field}

      <div
        className={classNames(
          'animate-fade-from-top flex-col gap-2',
          hideOptions ? 'hidden' : !noteFilterText ? 'hidden group-focus-within:flex' : 'flex',
        )}
      >
        <div className="mt-3 flex items-center px-1">
          <AdvancedSearchOptions itemListController={itemListController} />
        </div>
        <div className="px-1">
          <AiContextualSearch application={application} itemListController={itemListController} />
        </div>
        <SearchOptions searchOptions={searchOptionsController} />
      </div>
    </div>
  )
}

export default observer(SearchBar)
