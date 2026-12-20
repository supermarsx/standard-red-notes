import TagsList from '@/Components/Tags/TagsList'
import IconButton from '@/Components/Button/IconButton'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useEffect, useId, useState } from 'react'
import { type LocalPrefKey } from '@standardrednotes/snjs'
import { useLocalPreference } from '@/Hooks/usePreference'
import Icon from '@/Components/Icon/Icon'
import { useNavigationMini } from './navigationMini'
import { useTranslation } from 'react-i18next'
import TagsSectionAddButton from './TagsSectionAddButton'
import BulkOrganizeModal from './BulkOrganizeModal'
import { useApplication } from '../ApplicationProvider'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'

/**
 * Standard Red Notes: the reveal path for hidden folders and tags.
 *
 * A row the user cannot find cannot be unhidden, so hiding is only safe if showing is
 * always available. This button is that guarantee in the sidebar — it puts every hidden row
 * back temporarily, in both sections at once, because there is a single reveal state rather
 * than one per section. It appears whenever anything is hidden, and stays visible while the
 * reveal is on so it can be switched back off. (The second, permanent reveal path is
 * "Organize folders & tags", which lists every folder and tag whatever this is set to.)
 *
 * The count is in the accessible name rather than a badge: the sidebar header has no room
 * for a number, and `IconButton` already publishes `title` as its `aria-label`.
 */
const RevealHiddenButton: FunctionComponent<{ navigationController: NavigationController }> = observer(
  ({ navigationController }) => {
    const { t } = useTranslation('settings')
    const hiddenCount = navigationController.hiddenFoldersCount + navigationController.hiddenTagsCount
    const isRevealing = navigationController.showHiddenNavigationItems

    if (hiddenCount === 0 && !isRevealing) {
      return null
    }

    return (
      <IconButton
        focusable={true}
        icon={isRevealing ? 'eye-off' : 'eye'}
        title={isRevealing ? t('stopShowingHidden') : t('hiddenFoldersTopics', { count: hiddenCount })}
        className="text-neutral me-2 p-0"
        onClick={() => navigationController.setShowHiddenNavigationItems(!isRevealing)}
      />
    )
  },
)

RevealHiddenButton.displayName = 'RevealHiddenButton'

// Literal keys also work with installed SNJS bundles predating these enum members.
const sectionPreferences = {
  folders: 'navigationFoldersCollapsed' as LocalPrefKey.NavigationFoldersCollapsed,
  tags: 'navigationTopicsCollapsed' as LocalPrefKey.NavigationTopicsCollapsed,
}

const SidebarTreeSection = observer(function SidebarTreeSection({
  type,
  organize,
}: {
  type: 'folders' | 'tags'
  organize: () => void
}) {
  const { navigationController } = useApplication()
  const { t } = useTranslation('navigation')
  const mini = useNavigationMini()
  const regionId = useId()
  const [collapsed, setCollapsed] = useLocalPreference(sectionPreferences[type])
  const [searchCollapsed, setSearchCollapsed] = useState(false)
  const { isSearching } = navigationController
  useEffect(() => {
    if (!isSearching) {
      setSearchCollapsed(false)
    }
  }, [isSearching])
  const editing =
    type === 'folders'
      ? Boolean(navigationController.editingFolder || navigationController.addingSubfolderTo)
      : Boolean(
          (navigationController.editingTag &&
            navigationController.selectedLocation !== 'views' &&
            navigationController.selectedLocation !== 'favorites') ||
          navigationController.addingSubtagTo,
        )
  const expanded = editing || !(isSearching ? searchCollapsed : collapsed)
  const label = t(type)
  const action = t(expanded ? 'notes:collapseFolder' : 'notes:expandFolder', { title: label })
  return (
    <section>
      <div className="section-title-bar">
        <div className="section-title-bar-header">
          <button
            type="button"
            className={`hover:text-text flex min-w-0 items-center gap-1 rounded text-start text-base font-bold md:text-sm ${mini ? 'p-0.5' : 'me-auto'}`}
            aria-expanded={expanded}
            aria-controls={regionId}
            aria-label={action}
            title={action}
            onClick={() => (isSearching ? setSearchCollapsed : setCollapsed)(expanded)}
          >
            <Icon
              type={expanded ? 'menu-arrow-down-alt' : 'menu-arrow-right'}
              className={expanded ? '' : 'rtl:-scale-x-100'}
            />
            {!mini && <span className="truncate">{label}</span>}
          </button>
          {!isSearching && (
            <>
              <RevealHiddenButton navigationController={navigationController} />
              <IconButton
                focusable
                icon="list-bulleted"
                title={t('settings:organizeFoldersTopics')}
                className="text-neutral me-2 p-0"
                onClick={organize}
              />
              <TagsSectionAddButton isFolder={type === 'folders'} />
            </>
          )}
        </div>
      </div>
      <div id={regionId} hidden={!expanded}>
        {expanded && <TagsList type={type} />}
      </div>
    </section>
  )
})

const TagsSection: FunctionComponent = () => {
  const application = useApplication()
  const { t } = useTranslation('navigation')
  const [isOrganizeOpen, setIsOrganizeOpen] = useState(false)

  return (
    <>
      {application.navigationController.visibleStarredTags.length > 0 && (
        <section>
          <div className={'section-title-bar'}>
            <div className="section-title-bar-header">
              <div className="title text-base md:text-sm">
                <span className="font-bold">{t('favorites')}</span>
              </div>
            </div>
          </div>
          <TagsList type="favorites" />
        </section>
      )}

      {(['folders', 'tags'] as const).map((type) => (
        <SidebarTreeSection key={application.identifier + type} type={type} organize={() => setIsOrganizeOpen(true)} />
      ))}

      <BulkOrganizeModal isOpen={isOrganizeOpen} close={() => setIsOrganizeOpen(false)} />
    </>
  )
}

export default observer(TagsSection)
