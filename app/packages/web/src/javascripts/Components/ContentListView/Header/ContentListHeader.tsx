import { WebApplication } from '@/Application/WebApplication'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../../Icon/Icon'
import { classNames } from '@standardrednotes/utils'
import Popover from '@/Components/Popover/Popover'
import DisplayOptionsMenu from './DisplayOptionsMenu'
import { NavigationMenuButton } from '@/Components/NavigationMenu/NavigationMenu'
import { ApplicationEvent, isTag, VectorIconNameOrEmoji } from '@standardrednotes/snjs'
import RoundIconButton from '@/Components/Button/RoundIconButton'
import { AnyTag } from '@/Controllers/Navigation/AnyTagType'
import { MediaQueryBreakpoints, MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import AddItemMenuButton from './AddItemMenuButton'
import SearchButton from './SearchButton'
import { ItemListController } from '@/Controllers/ItemList/ItemListController'
import { PaneController } from '@/Controllers/PaneController/PaneController'
import ListItemVaultInfo from '../ListItemVaultInfo'
import useIsTabletOrMobileScreen from '@/Hooks/useIsTabletOrMobileScreen'
import { getSystemViewLabelKey } from '@/Components/Tags/systemViewLabelKey'
import i18nInstance from '@/Internationalization/i18n'

/**
 * Whether the header shows the touch navigation menu button. The desktop
 * collapse/expand affordances no longer live in this header at all — they are
 * in the footer bar (see Components/Footer/PanelToggleButtons) — so the only
 * navigation control this header still owns is the touch-layout menu button.
 */
export const getNavigationControlVisibility = (isTabletOrMobile: boolean, usesTabletLayout: boolean) => {
  return {
    showNavigationMenu: isTabletOrMobile || usesTabletLayout,
  }
}

type Props = {
  application: WebApplication
  explorerCount?: number
  searchResultCount?: number
  icon?: VectorIconNameOrEmoji
  addButtonLabel: string
  addNewItem: () => void
  isTableViewEnabled: boolean
  includePinned?: boolean
  includeProtected?: boolean
  selectedTag: AnyTag
  itemListController: ItemListController
  paneController: PaneController
}

const ContentListHeader = ({
  application,
  explorerCount,
  searchResultCount,
  icon,
  addButtonLabel,
  addNewItem,
  isTableViewEnabled,
  includePinned,
  includeProtected,
  selectedTag,
  itemListController,
  paneController,
}: Props) => {
  const { t, i18n } = useTranslation(['notes', 'navigation'])
  const systemViewLabelKey = getSystemViewLabelKey(selectedTag.uuid)
  const panelTitle =
    explorerCount === undefined && searchResultCount !== undefined
      ? t('contentListSearchResults', { total: searchResultCount })
      : systemViewLabelKey
        ? t(`navigation:${systemViewLabelKey}`)
        : selectedTag.title
  const optionsSubtitle = !includePinned
    ? t(includeProtected ? 'contentListExcludePinned' : 'contentListExcludePinnedAndProtected')
    : !includeProtected
      ? t('contentListExcludeProtected')
      : undefined
  const displayOptionsContainerRef = useRef<HTMLDivElement>(null)
  const displayOptionsButtonRef = useRef<HTMLButtonElement>(null)
  const isDailyEntry = isTag(selectedTag) && selectedTag.isDailyEntry

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const matchesMd = useMediaQuery(MediaQueryBreakpoints.md)
  const isTouchScreen = !useMediaQuery(MediaQueryBreakpoints.pointerFine)
  const isTablet = matchesMd && isTouchScreen
  const { isTabletOrMobile } = useIsTabletOrMobileScreen()

  const { showNavigationMenu } = getNavigationControlVisibility(isTabletOrMobile, isTablet)

  const [syncStatusLabel, setSyncStatusLabel] = useState<'syncing' | { current: number; total: number }>()
  const [outOfSync, setOutOfSync] = useState(false)
  const syncSubtitle = (() => {
    if (syncStatusLabel === 'syncing') {
      return t('syncing')
    }
    if (syncStatusLabel) {
      const format = new Intl.NumberFormat(i18n.resolvedLanguage)
      return t('loadingItemsProgress', {
        current: format.format(syncStatusLabel.current),
        total: format.format(syncStatusLabel.total),
      })
    }
    return undefined
  })()
  const showSyncSubtitle = isMobileScreen && (!!syncSubtitle || outOfSync)

  useEffect(() => {
    return application.addEventObserver(async (event) => {
      if (event === ApplicationEvent.CompletedInitialSync) {
        setSyncStatusLabel(undefined)
        return
      }

      if (event === ApplicationEvent.EnteredOutOfSync) {
        setOutOfSync(true)
        return
      }

      if (event === ApplicationEvent.ExitedOutOfSync) {
        setOutOfSync(false)
        return
      }

      const syncStatus = application.sync.getSyncStatus()
      const { localDataDone, localDataCurrent, localDataTotal } = syncStatus.getStats()

      if (event === ApplicationEvent.SyncStatusChanged) {
        setSyncStatusLabel(
          syncStatus.syncInProgress && !application.sync.completedOnlineDownloadFirstSync ? 'syncing' : undefined,
        )
        return
      }

      if (event === ApplicationEvent.LocalDataIncrementalLoad || event === ApplicationEvent.LocalDataLoaded) {
        if (localDataDone) {
          setSyncStatusLabel(undefined)
          return
        }

        setSyncStatusLabel({ current: localDataCurrent, total: localDataTotal })
        return
      }
    })
  }, [application])

  const [showDisplayOptionsMenu, setShowDisplayOptionsMenu] = useState(false)

  const toggleDisplayOptionsMenu = useCallback(() => {
    setShowDisplayOptionsMenu((show) => !show)
  }, [])

  useEffect(
    () =>
      application.commands.add(
        'open-display-opts-menu',
        // The singleton, not the hook's i18n: react-i18next hands out a new wrapper on
        // every language change, which would re-register the command each time.
        () => i18nInstance.t('notes:displayOptionsMenu'),
        toggleDisplayOptionsMenu,
        'sort-descending',
      ),
    [application.commands, toggleDisplayOptionsMenu],
  )

  const OptionsMenu = useMemo(() => {
    return (
      <div className="flex">
        <div className="relative" ref={displayOptionsContainerRef}>
          <RoundIconButton
            className={classNames(showDisplayOptionsMenu ? 'bg-contrast' : undefined)}
            onClick={toggleDisplayOptionsMenu}
            ref={displayOptionsButtonRef}
            icon="sort-descending"
            label={t('displayOptionsMenu')}
          />
          <Popover
            open={showDisplayOptionsMenu}
            anchorElement={displayOptionsButtonRef}
            togglePopover={toggleDisplayOptionsMenu}
            align="start"
            className="py-2"
            title={t('displayOptions')}
          >
            <DisplayOptionsMenu application={application} selectedTag={selectedTag} paneController={paneController} />
          </Popover>
        </div>
      </div>
    )
  }, [showDisplayOptionsMenu, toggleDisplayOptionsMenu, application, selectedTag, paneController, t])

  const AddButton = useMemo(() => {
    return <AddItemMenuButton isDailyEntry={isDailyEntry} addButtonLabel={addButtonLabel} addNewItem={addNewItem} />
  }, [addButtonLabel, addNewItem, isDailyEntry])

  const SearchBarButton = useMemo(() => {
    if (!isTableViewEnabled || isMobileScreen) {
      return null
    }

    return <SearchButton itemListController={itemListController} />
  }, [isTableViewEnabled, isMobileScreen, itemListController])

  const FolderName = useMemo(() => {
    return (
      <div className="flex min-w-0 flex-grow flex-col pt-1 break-words lg:pt-0">
        <div
          className={classNames('flex min-w-0 flex-grow', !optionsSubtitle && !showSyncSubtitle ? 'items-center' : '')}
        >
          {icon && (
            <Icon
              type={icon}
              size="custom"
              className={classNames(
                'text-neutral mr-2 ml-0.5 h-7 w-7 flex-shrink-0 text-2xl lg:h-6 lg:w-6 lg:text-lg',
                optionsSubtitle && 'md:mt-0.5',
              )}
            />
          )}
          <div className="mr-2 flex min-w-0 flex-col break-words">
            <div className="text-text text-2xl font-semibold md:text-lg">
              <bdi>{panelTitle}</bdi>
            </div>
            {showSyncSubtitle && (
              <div className={classNames('-mt-1 text-xs md:mt-0', outOfSync ? 'text-warning' : 'text-passive-0')}>
                {outOfSync ? t('potentiallyOutOfSync') : syncSubtitle}
              </div>
            )}
            {optionsSubtitle && <div className="text-passive-0 text-xs">{optionsSubtitle}</div>}
            <ListItemVaultInfo className="mt-1" item={selectedTag} />
          </div>
        </div>
      </div>
    )
  }, [optionsSubtitle, showSyncSubtitle, icon, panelTitle, outOfSync, syncSubtitle, selectedTag, t])

  const PhoneAndDesktopLayout = useMemo(() => {
    return (
      <div className={'flex w-full justify-between md:flex'}>
        <NavigationMenuButton isVisible={showNavigationMenu} />
        {FolderName}
        <div className="flex items-start gap-3 md:items-center">
          {SearchBarButton}
          {OptionsMenu}
          {AddButton}
        </div>
      </div>
    )
  }, [FolderName, SearchBarButton, OptionsMenu, AddButton, showNavigationMenu])

  const TabletLayout = useMemo(() => {
    return (
      <div className={'w-full flex-col'}>
        <div className="mb-2 flex justify-between">
          <NavigationMenuButton isVisible={showNavigationMenu} />
          <div className="flex">
            {OptionsMenu}
            {AddButton}
          </div>
        </div>
        {FolderName}
      </div>
    )
  }, [OptionsMenu, AddButton, FolderName, showNavigationMenu])

  if (explorerCount !== undefined) {
    return (
      <>
        <div className="explorer-scope flex min-w-0 items-center gap-2">
          <NavigationMenuButton isVisible={showNavigationMenu} />
          {icon && <Icon type={icon} className="text-passive-0 shrink-0" size="medium" />}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-text truncate text-base font-semibold" title={panelTitle}>
                <bdi>{panelTitle}</bdi>
              </h2>
              <span
                className="bg-contrast text-passive-0 shrink-0 rounded-full px-2 text-xs tabular-nums"
                role="status"
                aria-label={
                  searchResultCount === undefined
                    ? t('explorerItems', { count: explorerCount })
                    : t('contentListSearchResults', { total: explorerCount })
                }
              >
                {new Intl.NumberFormat(i18n.resolvedLanguage).format(explorerCount)}
              </span>
            </div>
            {showSyncSubtitle && (
              <div className="text-warning text-xs">{outOfSync ? t('potentiallyOutOfSync') : syncSubtitle}</div>
            )}
            {optionsSubtitle && (
              <div className="text-passive-0 truncate text-xs" title={optionsSubtitle}>
                {optionsSubtitle}
              </div>
            )}
            <ListItemVaultInfo item={selectedTag} />
          </div>
        </div>
        <div className="explorer-commands flex items-center gap-2">
          {OptionsMenu}
          {AddButton}
        </div>
      </>
    )
  }

  return (
    <div className="section-title-bar-header items-start gap-1">
      {!isTablet && PhoneAndDesktopLayout}
      {isTablet && TabletLayout}
    </div>
  )
}

export default memo(ContentListHeader)
