import { useTranslation } from 'react-i18next'
import { SNFolder, SNTag } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import RootTagDropZone from './RootTagDropZone'
import { TagListSectionType } from './TagListSection'
import { TagsListItem } from './TagsListItem'
import { FoldersListItem } from './FoldersListItem'
import { FolderTagIndex } from './FolderTagIndex'
import { useApplication } from '../ApplicationProvider'
import { useListKeyboardNavigation } from '@/Hooks/useListKeyboardNavigation'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'

type Props = {
  type: TagListSectionType
}

function getAllTagsForType(controller: NavigationController, type: TagListSectionType) {
  if (type === 'all') {
    if (controller.isSearching) {
      return controller.tags
    }
    return controller.allLocalRootTags
  }
  if (type === 'tags') {
    return controller.allLocalRootTags
  }
  // Favorites is a flat list, so it applies the hidden rule itself rather than relying on an
  // unrendered parent: a favorited tag inside a hidden subtree would otherwise still be one
  // click away here.
  return controller.visibleStarredTags
}

const TagsList: FunctionComponent<Props> = ({ type }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const folderTagIndex = FolderTagIndex.forApplication(application)
  const { tagsByFolder, foldersByTag } = folderTagIndex.contents.get()
  useEffect(() => folderTagIndex.observe(), [folderTagIndex])

  const openTagContextMenu = useCallback(
    (x: number, y: number) => {
      application.navigationController.setContextMenuClickLocation({ x, y })
      application.navigationController.setContextMenuOpen(true)
    },
    [application],
  )

  const onContextMenu = useCallback(
    (tag: SNTag, section: TagListSectionType, posX: number, posY: number) => {
      application.navigationController.setContextMenuTag(tag, section)
      openTagContextMenu(posX, posY)
    },
    [application, openTagContextMenu],
  )

  const onFolderContextMenu = useCallback(
    (folder: SNFolder, posX: number, posY: number) => {
      application.navigationController.setContextMenuFolder(folder, 'folders')
      openTagContextMenu(posX, posY)
    },
    [application, openTagContextMenu],
  )

  const [container, setContainer] = useState<HTMLDivElement | null>(null)

  useListKeyboardNavigation(container, {
    initialFocus: 0,
    shouldAutoFocus: false,
    shouldWrapAround: false,
    resetLastFocusedOnBlur: true,
  })

  if (type === 'folders') {
    const folders = application.navigationController.allLocalRootFolders

    if (folders.length === 0) {
      const emptyMessage = application.navigationController.isSearching ? t('noFoldersFound') : t('emptyFolders')
      return <div className="px-4 text-base opacity-50 lg:text-sm">{emptyMessage}</div>
    }

    return (
      <>
        <div ref={setContainer}>
          {folders.map((folder) => (
            <FoldersListItem
              level={0}
              key={folder.uuid}
              folder={folder}
              folderContents={tagsByFolder}
              navigationController={application.navigationController}
              features={application.featuresController}
              linkingController={application.linkingController}
              onContextMenu={onFolderContextMenu}
            />
          ))}
        </div>
        <RootTagDropZone tagsState={application.navigationController} />
      </>
    )
  }

  const allTags = getAllTagsForType(application.navigationController, type)

  if (allTags.length === 0) {
    let emptyMessage: string
    if (application.navigationController.isSearching) {
      emptyMessage = t('navigation:noTagsFound')
    } else if (type === 'tags') {
      emptyMessage = t('emptyTopics')
    } else {
      emptyMessage = t('emptyTopicsFolders')
    }
    return <div className="px-4 text-base opacity-50 lg:text-sm">{emptyMessage}</div>
  }

  return (
    <div ref={setContainer}>
      {allTags.map((tag) => {
        return (
          <TagsListItem
            level={0}
            key={tag.uuid}
            tag={tag}
            foldersByTag={foldersByTag}
            onFolderContextMenu={onFolderContextMenu}
            type={type}
            navigationController={application.navigationController}
            features={application.featuresController}
            linkingController={application.linkingController}
            onContextMenu={onContextMenu}
          />
        )
      })}
    </div>
  )
}

export default observer(TagsList)
