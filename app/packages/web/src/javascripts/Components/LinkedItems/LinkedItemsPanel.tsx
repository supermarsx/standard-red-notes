import { FeatureName } from '@/Controllers/FeatureName'
import { classNames } from '@standardrednotes/utils'
import { getLinkingSearchResults } from '@/Utils/Items/Search/getSearchResults'
import { observer } from 'mobx-react-lite'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '../ApplicationProvider'
import ClearInputButton from '../ClearInputButton/ClearInputButton'
import Icon from '../Icon/Icon'
import DecoratedInput from '../Input/DecoratedInput'
import LinkedItemSearchResults from './LinkedItemSearchResults'
import { LinkedItemsSectionItem } from './LinkedItemsSectionItem'
import { DecryptedItem, SNNote } from '@standardrednotes/snjs'
import { useItemLinks } from '@/Hooks/useItemLinks'

const LinkedItemsPanel = ({ item }: { item: DecryptedItem }) => {
  const application = useApplication()
  const { t } = useTranslation('notes')

  const { linkItems, unlinkItems, activateItem, createAndAddNewTag } = application.linkingController

  const { notesLinkedToItem, notesLinkingToItem, filesLinkedToItem, filesLinkingToItem, tagsLinkedToItem } =
    useItemLinks(item)

  const { entitledToFiles } = application.featuresController

  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const isSearching = !!searchQuery.length
  const { linkedResults, unlinkedItems, shouldShowCreateTag } = getLinkingSearchResults(searchQuery, application, item)

  const setSearchInput = useCallback((element: HTMLInputElement | null) => {
    searchInputRef.current = element
    element?.focus()
  }, [])

  const selectAndUploadFiles = async () => {
    if (!entitledToFiles) {
      void application.featuresController.showPremiumAlert(FeatureName.Files)
      return
    }

    void application.filesController.selectAndUploadNewFiles(item instanceof SNNote ? item : undefined, (file) => {
      void linkItems(item, file)
    })
  }

  return (
    <div>
      <form
        onSubmit={(event) => event.preventDefault()}
        className={classNames(
          'bg-default md:translucent-ui:bg-transparent sticky top-0 z-10 px-2.5 pt-2.5',
          linkedResults.length || unlinkedItems.length || notesLinkingToItem.length
            ? 'border-border border-b pb-2.5'
            : 'pb-1',
        )}
      >
        <DecoratedInput
          type="text"
          className={{
            container: classNames(!isSearching ? 'px-0.5 py-1.5' : 'py-0', 'md:translucent-ui:bg-default'),
            input: 'placeholder:text-passive-0',
          }}
          aria-label={t('linkedItemsSearch')}
          placeholder={t('linkedItemsSearch')}
          value={searchQuery}
          onChange={setSearchQuery}
          ref={setSearchInput}
          right={[
            isSearching && (
              <ClearInputButton
                type="button"
                aria-label={t('editor:clearSearch')}
                title={t('editor:clearSearch')}
                onClick={() => {
                  setSearchQuery('')
                  searchInputRef.current?.focus()
                }}
              />
            ),
          ]}
        />
      </form>
      <div className="divide-border divide-y">
        {isSearching ? (
          <>
            {(!!unlinkedItems.length || shouldShowCreateTag) && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsUnlinked')}
                </div>
                <LinkedItemSearchResults
                  createAndAddNewTag={createAndAddNewTag}
                  linkItems={linkItems}
                  results={unlinkedItems}
                  searchQuery={searchQuery}
                  shouldShowCreateTag={shouldShowCreateTag}
                  onClickCallback={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                  item={item}
                />
              </div>
            )}
            {!!linkedResults.length && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsLinked')}
                </div>
                <div className="my-1">
                  {linkedResults.map((link) => (
                    <LinkedItemsSectionItem
                      key={link.id}
                      item={link.item}
                      searchQuery={searchQuery}
                      unlinkItem={() => unlinkItems(item, link.item)}
                      activateItem={activateItem}
                      handleFileAction={application.filesController.handleFileAction}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {!!tagsLinkedToItem.length && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsTopics')}
                </div>
                <div className="my-1">
                  {tagsLinkedToItem.map((link) => (
                    <LinkedItemsSectionItem
                      key={link.id}
                      item={link.item}
                      searchQuery={searchQuery}
                      unlinkItem={() => unlinkItems(item, link.item)}
                      activateItem={activateItem}
                      handleFileAction={application.filesController.handleFileAction}
                    />
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                {t('linkedItemsFiles')}
              </div>
              <div className="my-1">
                <button
                  className="text-text hover:bg-info-backdrop hover:text-foreground focus:bg-info-backdrop flex w-full cursor-pointer items-center gap-3 bg-transparent px-3 py-2 text-start text-base focus:shadow-none md:text-sm"
                  onClick={selectAndUploadFiles}
                >
                  <Icon type="add" />
                  {t('linkedItemsUpload')}
                </button>
                {filesLinkedToItem.map((link) => (
                  <LinkedItemsSectionItem
                    key={link.id}
                    item={link.item}
                    searchQuery={searchQuery}
                    unlinkItem={() => unlinkItems(item, link.item)}
                    activateItem={activateItem}
                    handleFileAction={application.filesController.handleFileAction}
                  />
                ))}
              </div>
            </div>

            {!!filesLinkingToItem.length && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsFilesIncoming')}
                </div>
                <div className="my-1">
                  {filesLinkingToItem.map((link) => (
                    <LinkedItemsSectionItem
                      key={link.id}
                      item={link.item}
                      searchQuery={searchQuery}
                      unlinkItem={() => unlinkItems(item, link.item)}
                      activateItem={activateItem}
                      handleFileAction={application.filesController.handleFileAction}
                    />
                  ))}
                </div>
              </div>
            )}
            {!!notesLinkedToItem.length && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsNotes')}
                </div>
                <div className="my-1">
                  {notesLinkedToItem.map((link) => (
                    <LinkedItemsSectionItem
                      key={link.id}
                      item={link.item}
                      searchQuery={searchQuery}
                      unlinkItem={() => unlinkItems(item, link.item)}
                      activateItem={activateItem}
                      handleFileAction={application.filesController.handleFileAction}
                    />
                  ))}
                </div>
              </div>
            )}
            {!!notesLinkingToItem.length && (
              <div>
                <div className="text-menu-item text-passive-0 mt-3 mb-1 px-3 font-semibold uppercase">
                  {t('linkedItemsNotesIncoming')}
                </div>
                <div className="my-1">
                  {notesLinkingToItem.map((link) => (
                    <LinkedItemsSectionItem
                      key={link.id}
                      item={link.item}
                      searchQuery={searchQuery}
                      unlinkItem={() => unlinkItems(item, link.item)}
                      activateItem={activateItem}
                      handleFileAction={application.filesController.handleFileAction}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default observer(LinkedItemsPanel)
