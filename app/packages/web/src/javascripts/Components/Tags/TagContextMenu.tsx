import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useId, useMemo, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import { SNTag, VectorIconNameOrEmoji, DefaultTagIconName } from '@standardrednotes/snjs'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import HorizontalSeparator from '../Shared/HorizontalSeparator'
import { formatDateForContextMenu } from '@/Utils/DateUtils'
import Popover from '../Popover/Popover'
import IconPicker from '../Icon/IconPicker'
import AddToVaultMenuOption from '../Vaults/AddToVaultMenuOption'
import { useApplication } from '../ApplicationProvider'
import MenuSection from '../Menu/MenuSection'
import DecoratedInput from '../Input/DecoratedInput'
import { KeyboardKey } from '@standardrednotes/ui-services'
import TagColorPicker from './TagColorPicker'
import AutoVaultRuleControl from './AutoVaultRuleControl'

type ContextMenuProps = {
  navigationController: NavigationController
  selectedTag: SNTag
}

const TagContextMenu = ({ navigationController, selectedTag }: ContextMenuProps) => {
  const application = useApplication()
  const { t, i18n } = useTranslation(['notes', 'common', 'files'])
  const titleInputId = useId()

  const { contextMenuOpen, contextMenuClickLocation } = navigationController

  const onClickDelete = useCallback(() => {
    navigationController.remove(selectedTag, true).catch(console.error)
  }, [navigationController, selectedTag])

  const onClickAddSubtag = useCallback(() => {
    navigationController.setContextMenuOpen(false)
    navigationController.setAddingSubtagTo(selectedTag)
  }, [navigationController, selectedTag])

  const tagLastModified = useMemo(
    () => formatDateForContextMenu(selectedTag.userModifiedDate, i18n.resolvedLanguage),
    [selectedTag.userModifiedDate, i18n.resolvedLanguage],
  )

  const handleIconChange = (value?: VectorIconNameOrEmoji) => {
    navigationController.setIcon(selectedTag, value || DefaultTagIconName)
  }

  const handleColorChange = (color: string | undefined) => {
    navigationController.setColor(selectedTag, color)
  }

  const onClickStar = useCallback(() => {
    navigationController.setFavorite(selectedTag, !selectedTag.starred).catch(console.error)
    navigationController.setContextMenuOpen(false)
  }, [navigationController, selectedTag])

  /**
   * Standard Red Notes: hiding keeps this topic's row — and the rows of its subtopics —
   * out of the sidebar. It is housekeeping for a long sidebar, NOT protection: the notes
   * stay in All Notes, in search and in sync, which is what the copy below says plainly so
   * nobody reads a hidden topic as a private one. Vaults are the feature for that.
   */
  const isTagHidden = navigationController.isTagHidden(selectedTag)
  const onClickToggleHidden = useCallback(() => {
    navigationController.setTagHidden(selectedTag, !isTagHidden).catch(console.error)
    navigationController.setContextMenuOpen(false)
  }, [navigationController, selectedTag, isTagHidden])

  const tagHasLocalOnlyNotes = navigationController.tagOrFolderHasAnyLocalOnlyNotes(selectedTag)
  const canEnableLocalOnly = navigationController.canEnableLocalOnlyForTagOrFolder(selectedTag)
  const onClickToggleLocalOnly = useCallback(() => {
    navigationController.setTagOrFolderNotesLocalOnly(selectedTag, !tagHasLocalOnlyNotes).catch(console.error)
    navigationController.setContextMenuOpen(false)
  }, [navigationController, selectedTag, tagHasLocalOnlyNotes])

  const tagCreatedAt = useMemo(
    () => formatDateForContextMenu(selectedTag.created_at, i18n.resolvedLanguage),
    [selectedTag.created_at, i18n.resolvedLanguage],
  )

  const titleInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (contextMenuOpen) {
      setTimeout(() => {
        titleInputRef.current?.focus()
      })
    }
  }, [contextMenuOpen])

  const saveTitle = useCallback(
    (closeMenu = false) => {
      if (!titleInputRef.current) {
        return
      }
      const value = titleInputRef.current.value.trim()
      navigationController
        .save(selectedTag, value)
        .catch(console.error)
        .finally(() => {
          if (closeMenu) {
            navigationController.setContextMenuOpen(false)
          }
        })
    },
    [navigationController, selectedTag],
  )

  return (
    <Popover
      compactMenu
      title={t('topicContextTitle')}
      open={contextMenuOpen}
      anchorPoint={contextMenuClickLocation}
      togglePopover={() => navigationController.setContextMenuOpen(!contextMenuOpen)}
      className="py-2"
    >
      <div className="text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item flex flex-col gap-1 px-4 py-0.5 md:px-3">
        <label className="font-semibold" htmlFor={titleInputId}>
          {t('nameLabel')}
        </label>
        <div className="flex gap-2.5">
          <DecoratedInput
            ref={titleInputRef}
            id={titleInputId}
            dir="auto"
            className={{
              container: 'flex-grow',
              input: 'text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item',
            }}
            defaultValue={selectedTag.title}
            key={selectedTag.uuid}
            onBlur={() => saveTitle()}
            onKeyDown={(event) => {
              if (event.key === KeyboardKey.Enter) {
                saveTitle(true)
              }
            }}
          />
          <button
            aria-label={t('topicContextSaveName')}
            className="border-border active:bg-default translucent-ui:border-(--popover-border-color) rounded border bg-transparent px-1.5 md:hidden"
            onClick={() => saveTitle(true)}
          >
            <Icon type="check" />
          </button>
        </div>
      </div>
      <HorizontalSeparator classes="my-2" />
      <Menu a11yLabel={t('topicContextMenu')}>
        <IconPicker
          key={selectedTag.uuid}
          onIconChange={handleIconChange}
          selectedValue={selectedTag.iconString}
          platform={application.platform}
          className={'py-1.5 md:px-3'}
          useIconGrid={true}
          iconGridClassName="max-h-30"
          autoFocus={false}
        />
        <div className="text-mobile-menu-item md:text-tablet-menu-item lg:text-menu-item px-4 py-1.5 md:px-3">
          <TagColorPicker selectedColor={selectedTag.color} onChange={handleColorChange} />
        </div>
        <MenuSection>
          {application.featuresController.isVaultsEnabled() && (
            <AddToVaultMenuOption iconClassName="me-2 text-neutral" items={[selectedTag]} />
          )}
          <MenuItem className={'justify-between py-1.5'} onClick={onClickStar}>
            <div className="flex items-center">
              <Icon type="star" className="text-neutral me-2" />
              {t(selectedTag.starred ? 'common:unstar' : 'common:star')}
            </div>
          </MenuItem>
          <MenuItem className={'justify-between py-1.5'} onClick={onClickAddSubtag}>
            <div className="flex items-center">
              <Icon type="add" className="text-neutral me-2" />
              {t('topicContextAddSubtopic')}
            </div>
          </MenuItem>
          <MenuItem className={'py-1.5'} onClick={onClickToggleHidden}>
            <Icon type={isTagHidden ? 'eye' : 'eye-off'} className="text-neutral me-2" />
            <div className="flex flex-col">
              <div>{t(isTagHidden ? 'showInSidebar' : 'hideFromSidebar')}</div>
              <div className="text-passive-0 mt-0.5 text-xs">
                {t(isTagHidden ? 'topicContextShowHelp' : 'topicContextHideHelp')}
              </div>
            </div>
          </MenuItem>
          <MenuItem
            className={'py-1.5'}
            onClick={onClickToggleLocalOnly}
            disabled={!tagHasLocalOnlyNotes && !canEnableLocalOnly}
          >
            <Icon type="cloud-off" className="text-neutral me-2" />
            <div className="flex flex-col">
              <div>{t(tagHasLocalOnlyNotes ? 'topicContextEnableSync' : 'topicContextKeepLocal')}</div>
              <div className="text-passive-0 mt-0.5 text-xs">
                {t(
                  tagHasLocalOnlyNotes
                    ? 'folderSyncAgain'
                    : canEnableLocalOnly
                      ? 'folderLocalAvailable'
                      : 'folderLocalUnavailable',
                )}
              </div>
            </div>
          </MenuItem>
          <MenuItem className={'py-1.5'} onClick={onClickDelete}>
            <Icon type="trash" className="text-danger me-2" />
            <span className="text-danger">{t('common:delete')}</span>
          </MenuItem>
        </MenuSection>
      </Menu>
      <AutoVaultRuleControl source={selectedTag} kind="tag" />
      <HorizontalSeparator classes="my-2" />
      <div className="text-neutral px-4 pt-1 pb-1.5 text-sm font-medium md:px-3 lg:text-xs">
        <div className="mb-1">
          <span className="font-semibold">{t('files:lastModified')}</span> <bdi>{tagLastModified}</bdi>
        </div>
        <div className="mb-1">
          <span className="font-semibold">{t('files:created')}</span> <bdi>{tagCreatedAt}</bdi>
        </div>
        <div>
          <Trans
            t={t}
            i18nKey="topicContextId"
            values={{ id: selectedTag.uuid }}
            components={{ label: <span className="font-semibold" />, identifier: <bdi dir="ltr" /> }}
          />
        </div>
      </div>
    </Popover>
  )
}

export default observer(TagContextMenu)
