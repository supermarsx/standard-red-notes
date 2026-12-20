import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { loadConflictNote } from '@/Utils/Items/loadConflictNote'
import { isLiteNote } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { NoteType, SNNote, classNames } from '@standardrednotes/snjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { useApplication } from '../../ApplicationProvider'
import { confirmDialog } from '@standardrednotes/ui-services'
import { useListKeyboardNavigation } from '@/Hooks/useListKeyboardNavigation'
import {
  Checkbox,
  Select,
  SelectArrow,
  SelectItem,
  SelectList,
  Toolbar,
  ToolbarItem,
  useSelectStore,
  useToolbarStore,
} from '@ariakit/react'
import Popover from '../../Popover/Popover'
import Icon from '../../Icon/Icon'
import Button from '../../Button/Button'
import Spinner from '../../Spinner/Spinner'
import Switch from '../../Switch/Switch'
import StyledTooltip from '../../StyledTooltip/StyledTooltip'
import { DiffView } from './DiffView'
import { ReadonlyNoteContent } from '../ReadonlyNoteContent'
import { ConflictListItem } from './ConflictListItem'
import {
  ConflictDiffLegend,
  ConflictVersionHeader,
  conflictVersionWithOrigin,
  useConflictVersionLabels,
} from './ConflictVersionLabels'

type ConflictAction = 'move-to-trash' | 'delete-permanently'
type MultipleSelectionMode = 'preview' | 'diff'

/**
 * Standard Red Notes: the inner conflict-resolution UI (version list, preview /
 * diff, keep/trash/delete actions). Extracted from NoteConflictResolutionModal so
 * it can be rendered either inside a Modal or inline as a tab in the editor tab
 * bar. Fills its container.
 */
type Props = {
  currentNote: SNNote
  conflictedNotes: SNNote[]
  onClose: () => void
  /** Shows the merge tools in place. Without it, the merge review opens in Settings. */
  onReviewMerge?: (copyUuid: string | undefined) => void
  className?: string
}

const NoteConflictResolutionView = (props: Props) => {
  const application = useApplication()
  const { t } = useTranslation(['settings', 'common'])
  const versions = useMemo(
    () => [props.currentNote, ...props.conflictedNotes],
    [props.currentNote, props.conflictedNotes],
  )
  const [attempt, retry] = useState(0)
  const [loaded, setLoaded] = useState<{ input: SNNote[]; notes?: SNNote[] }>()
  const missing = versions.some(isLiteNote)
  const denied = versions.some((note) => !application.isAuthorizedToRenderItem(note))
  useEffect(() => {
    if (!missing || denied) {
      return
    }
    let cancelled = false
    const read = async () => {
      const notes: SNNote[] = []
      for (const version of versions) {
        if (cancelled) {
          return
        }
        notes.push(isLiteNote(version) ? await loadConflictNote(application, version) : version)
      }
      if (!cancelled) {
        setLoaded({ input: versions, notes })
      }
    }
    void read().catch(() => {
      if (!cancelled) {
        setLoaded({ input: versions })
      }
    })
    return () => {
      cancelled = true
    }
  }, [application, versions, missing, denied, attempt])
  if (!missing && !denied) {
    return <ReadyConflictView {...props} />
  }
  if (!denied && loaded?.input !== versions) {
    return <Spinner className="m-auto h-6 w-6" label={t('common:loading')} />
  }
  if (!denied && loaded?.notes) {
    return <ReadyConflictView {...props} currentNote={loaded.notes[0]} conflictedNotes={loaded.notes.slice(1)} />
  }
  return (
    <div className="m-auto flex flex-wrap items-center gap-3 p-4" role="status">
      {t('conflictVersionUnavailable')}
      <Button
        label={t('brandingRetry')}
        onClick={() => {
          setLoaded(undefined)
          retry((n) => n + 1)
        }}
      />
      <Button label={t('common:cancel')} onClick={props.onClose} />
    </div>
  )
}

const ReadyConflictView = ({ currentNote, conflictedNotes, onClose, onReviewMerge, className }: Props) => {
  const allVersions = useMemo(() => [currentNote].concat(conflictedNotes), [conflictedNotes, currentNote])

  const application = useApplication()
  const { t, i18n } = useTranslation(['settings', 'common'])
  const [selectedVersions, setSelectedVersions] = useState([currentNote.uuid])

  const selectedNotes = useMemo(() => {
    return allVersions.filter((note) => selectedVersions.includes(note.uuid))
  }, [allVersions, selectedVersions])

  const versionLabels = useConflictVersionLabels(currentNote, conflictedNotes)
  const versionName = (note: SNNote) => {
    const index = allVersions.findIndex((version) => version.uuid === note.uuid)
    return index === 0 ? t('conflictCurrentVersion') : t('conflictNumberedVersion', { version: index + 1 })
  }

  const trashNote = useCallback(
    async (note: SNNote) => {
      await application.mutator
        .changeItem(note, (mutator) => {
          mutator.trashed = true
          mutator.conflictOf = undefined
        })
        .catch(console.error)
      setSelectedVersions([allVersions[0].uuid])
    },
    [allVersions, application.mutator],
  )

  const deleteNotePermanently = useCallback(
    async (note: SNNote) => {
      await application.mutator
        .deleteItem(note)
        .then(() => application.sync.sync())
        .catch(console.error)
        .then(() => {
          setSelectedVersions([allVersions[0].uuid])
        })
    },
    [allVersions, application.mutator, application.sync],
  )

  const [selectedAction, setSelectionAction] = useState<ConflictAction>('move-to-trash')
  const selectStore = useSelectStore({
    value: selectedAction,
    setValue: (value) => setSelectionAction(value as ConflictAction),
  })
  const [isPerformingAction, setIsPerformingAction] = useState(false)

  const keepOnlySelected = useCallback(async () => {
    const shouldDeletePermanently = selectedAction === 'delete-permanently'

    if (
      await confirmDialog({
        title: () => i18n.t('settings:conflictKeepConfirmationTitle'),
        text: () =>
          i18n.t(
            shouldDeletePermanently
              ? 'settings:conflictKeepDeleteConfirmation'
              : 'settings:conflictKeepTrashConfirmation',
          ),
        confirmButtonText: () => i18n.t('common:confirm'),
        cancelButtonText: () => i18n.t('common:cancel'),
        confirmButtonStyle: 'danger',
      })
    ) {
      // A server update or an edit may have landed while confirmation was open.
      if (
        allVersions.some(
          (note) =>
            application.items.findItem(note.uuid)?.payload !== note.payload ||
            !application.isAuthorizedToRenderItem(note),
        )
      ) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:conflictReviewStale') }))
        return
      }
      const nonSelectedNotes = allVersions.filter((note) => !selectedVersions.includes(note.uuid))
      selectStore.hide()
      setIsPerformingAction(true)
      await Promise.all(
        nonSelectedNotes.map((note) => (shouldDeletePermanently ? deleteNotePermanently(note) : trashNote(note))),
      )
      await application.mutator.changeItems(selectedNotes, (mutator) => {
        mutator.conflictOf = undefined
      })
      setIsPerformingAction(false)
      void application.itemListController.selectItem(selectedNotes[0].uuid, true)
      void application.sync.sync()
      onClose()
    }
  }, [
    allVersions,
    application,
    onClose,
    deleteNotePermanently,
    selectStore,
    selectedAction,
    selectedNotes,
    selectedVersions,
    trashNote,
    i18n,
  ])

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)
  useListKeyboardNavigation(listElement)

  const [selectedMobileTab, setSelectedMobileTab] = useState<'list' | 'preview'>('list')

  const toolbarStore = useToolbarStore()
  const isSelectOpen = selectStore.useState('open')
  const [selectAnchor, setSelectAnchor] = useState<HTMLButtonElement | null>(null)

  const [multipleSelectionMode, setMultipleSelectionMode] = useState<MultipleSelectionMode>(
    isMobileScreen ? 'diff' : 'preview',
  )
  const isPreviewMode = multipleSelectionMode === 'preview'
  useEffect(() => {
    if (selectedNotes.length !== 2) {
      setMultipleSelectionMode('preview')
    }

    if (isMobileScreen && selectedNotes.length === 2) {
      setMultipleSelectionMode('diff')
    }
  }, [isMobileScreen, selectedNotes.length])
  const showSuperConversionInfo = selectedNotes.some((note) => note.noteType === NoteType.Super) && !isPreviewMode
  const [compareSuperMarkdown, setCompareSuperMarkdown] = useState(true)

  const [comparisonScrollPos, setComparisonScrollPos] = useState(0)
  const [shouldSyncComparisonScroll, setShouldSyncComparisonScroll] = useState(true)
  const onScroll = useCallback(({ target }: { target: EventTarget | null }) => {
    setComparisonScrollPos((target as HTMLElement).scrollTop)
  }, [])

  return (
    <div className={classNames('flex h-full w-full flex-col overflow-hidden', className)}>
      <div className="flex min-h-0 flex-grow flex-col overflow-x-hidden md:flex-row">
        <div className="border-border flex border-b md:hidden">
          <button
            className={classNames(
              'bg-default relative cursor-pointer border-0 px-3 py-2.5 text-sm focus:shadow-inner',
              selectedMobileTab === 'list' ? 'text-info shadow-bottom font-medium' : 'text-text',
            )}
            onClick={() => {
              setSelectedMobileTab('list')
            }}
          >
            {t('conflictVersionList')}
          </button>
          <button
            className={classNames(
              'bg-default relative cursor-pointer border-0 px-3 py-2.5 text-sm focus:shadow-inner',
              selectedMobileTab === 'preview' ? 'text-info shadow-bottom font-medium' : 'text-text',
            )}
            onClick={() => {
              setSelectedMobileTab('preview')
            }}
          >
            {t('conflictVersionPreview')}
          </button>
        </div>
        <div
          className={classNames(
            'border-border w-full overflow-y-auto border-r py-1.5 md:flex md:w-auto md:min-w-60 md:flex-col',
            selectedMobileTab !== 'list' && 'hidden md:flex',
          )}
          ref={setListElement}
        >
          {allVersions.map((note, index) => (
            <ConflictListItem
              disabled={isPerformingAction}
              isSelected={selectedVersions.includes(note.uuid)}
              onClick={() => {
                setSelectedVersions((versions) => {
                  if (!versions.includes(note.uuid)) {
                    return versions.length > 1 ? versions.slice(1).concat(note.uuid) : versions.concat(note.uuid)
                  }

                  return versions.length > 1 ? versions.filter((version) => version !== note.uuid) : versions
                })
                setSelectedMobileTab('preview')
              }}
              key={note.uuid}
              title={index === 0 ? t('conflictCurrentVersion') : t('conflictNumberedVersion', { version: index + 1 })}
              originLabel={versionLabels.get(note.uuid)}
              note={note}
            />
          ))}
        </div>
        <div
          className={classNames(
            'flex w-full flex-grow flex-col overflow-hidden',
            selectedMobileTab !== 'preview' && 'hidden md:flex',
          )}
        >
          {isPreviewMode && (
            <div
              className={classNames(
                'divide-border min-h-0 w-full flex-grow divide-x pb-0.5',
                isMobileScreen ? 'flex' : 'grid grid-rows-1',
              )}
              style={!isMobileScreen ? { gridTemplateColumns: `repeat(${selectedNotes.length}, 1fr)` } : undefined}
            >
              {selectedNotes.map((note) => (
                <div key={note.uuid} className="flex min-h-0 min-w-0 flex-grow flex-col overflow-hidden">
                  <ConflictVersionHeader name={versionName(note)} label={versionLabels.get(note.uuid)} note={note} />
                  <div className="min-h-0 flex-grow">
                    <ReadonlyNoteContent
                      note={note}
                      content={note.content}
                      scrollPos={comparisonScrollPos}
                      shouldSyncScroll={shouldSyncComparisonScroll}
                      onScroll={onScroll}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          {!isPreviewMode && selectedNotes.length === 2 && (
            <>
              {/* DiffView paints text only in the first version red and text only in the second green. */}
              <ConflictDiffLegend
                first={conflictVersionWithOrigin(
                  versionName(selectedNotes[0]),
                  versionLabels.get(selectedNotes[0].uuid),
                  t,
                )}
                second={conflictVersionWithOrigin(
                  versionName(selectedNotes[1]),
                  versionLabels.get(selectedNotes[1].uuid),
                  t,
                )}
              />
              <DiffView selectedNotes={selectedNotes} convertSuperToMarkdown={compareSuperMarkdown} />
            </>
          )}
          {selectedNotes.length === 2 && (
            <div className="border-border flex min-h-11 items-center justify-center gap-2 border-t px-4 py-1.5">
              <Button
                small
                onClick={() => {
                  const copyUuid = selectedNotes.find((note) => note.conflictOf === currentNote.uuid)?.uuid
                  if (onReviewMerge) {
                    onReviewMerge(copyUuid)
                    return
                  }
                  onClose()
                  application.preferencesController.openSyncConflicts(copyUuid)
                }}
              >
                {t('conflictReviewMerge')}
              </Button>
              {isPreviewMode && (
                <StyledTooltip
                  className="!z-modal !max-w-[50ch]"
                  label={t(shouldSyncComparisonScroll ? 'conflictScrollingSynced' : 'conflictSyncScrolling')}
                  showOnMobile
                >
                  <div className="hover:bg-contrast relative rounded-full p-1">
                    <Icon type={shouldSyncComparisonScroll ? 'link' : 'link-off'} className="text-neutral" />
                    <Checkbox
                      className="absolute top-0 right-0 bottom-0 left-0 cursor-pointer opacity-0"
                      aria-label={t('conflictSyncScrolling')}
                      checked={shouldSyncComparisonScroll}
                      onChange={() => setShouldSyncComparisonScroll((shouldSync) => !shouldSync)}
                    />
                  </div>
                </StyledTooltip>
              )}
              {!isMobileScreen && (
                <>
                  <div className={showSuperConversionInfo ? 'ml-9' : ''}>{t('conflictPreviewMode')}</div>
                  <Switch
                    aria-label={t('conflictDiffMode')}
                    checked={!isPreviewMode}
                    onChange={function (checked: boolean): void {
                      setMultipleSelectionMode(checked ? 'diff' : 'preview')
                    }}
                  />
                </>
              )}
              <div className={isPreviewMode ? 'mr-9' : ''}>{t('conflictDiffMode')}</div>
              {showSuperConversionInfo && (
                <StyledTooltip
                  interactive
                  className="!z-modal !max-w-[50ch]"
                  label={
                    <>
                      <div className="mb-2">{t('conflictRichDiffHelp')}</div>
                      <label className="mb-1 flex items-center gap-2 select-none">
                        <Switch
                          checked={!compareSuperMarkdown}
                          onChange={(checked) => setCompareSuperMarkdown(!checked)}
                        />
                        {t('conflictCompareJson')}
                      </label>
                    </>
                  }
                  showOnMobile
                  showOnHover={false}
                >
                  <button className="hover:bg-contrast rounded-full p-1" aria-label={t('conflictCompareJson')}>
                    <Icon type="info" className="text-neutral" />
                  </button>
                </StyledTooltip>
              )}
            </div>
          )}
        </div>
      </div>
      <div
        className={classNames(
          'border-border flex items-center gap-2 border-t px-4 py-2',
          selectedNotes.length > 1 ? 'hidden md:flex' : '',
        )}
      >
        <Button className="mr-auto" onClick={onClose} disabled={isPerformingAction}>
          {t('common:cancel')}
        </Button>
        <Toolbar className="text-info-contrast flex items-stretch" store={toolbarStore}>
          <ToolbarItem
            onClick={keepOnlySelected}
            className="bg-info ring-info ring-offset-default flex-grow rounded rounded-r-none px-3 py-1.5 text-base font-bold ring-offset-2 hover:brightness-110 focus:ring-0 focus-visible:ring-2 focus-visible:brightness-110 lg:text-sm"
            disabled={isPerformingAction}
          >
            {isPerformingAction ? (
              <>
                <Spinner contrast className="h-4 w-4" />
              </>
            ) : (
              t(selectedAction === 'move-to-trash' ? 'conflictKeepAndTrash' : 'conflictKeepAndDelete')
            )}
          </ToolbarItem>
          <Select
            ref={setSelectAnchor}
            render={
              <ToolbarItem
                className="bg-info ring-info focus-visible:ring-offset-default relative rounded rounded-l-none px-3 py-1.5 hover:brightness-110 focus:ring-0 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:brightness-110"
                disabled={isPerformingAction}
                aria-label={t('conflictOptions')}
              >
                <SelectArrow className="block rotate-180" />
                <div className="bg-info absolute top-0 left-0 h-full w-[2px] brightness-[.85]" />
              </ToolbarItem>
            }
            store={selectStore}
          />
          <Popover
            title={t('conflictOptions')}
            open={isSelectOpen}
            togglePopover={selectStore.toggle}
            anchorElement={selectAnchor}
            overrideZIndex="z-modal"
            side="top"
            align="end"
            offset={4}
            hideOnClickInModal
          >
            <SelectList
              className="divide-border [&>[data-active-item]]:bg-passive-5 cursor-pointer divide-y"
              store={selectStore}
            >
              <SelectItem className="hover:bg-passive-5 px-2.5 py-2" value="move-to-trash">
                <div className="text-text flex items-center gap-1 text-sm font-bold">
                  {selectedAction === 'move-to-trash' ? (
                    <Icon type="check-bold" size="small" />
                  ) : (
                    <div className="h-3.5 w-3.5" />
                  )}
                  {t('conflictTrashOthers')}
                </div>
                <div className="text-neutral ml-4.5">{t('conflictKeepTrashConfirmation')}</div>
              </SelectItem>
              <SelectItem className="hover:bg-passive-5 px-2.5 py-2" value="delete-permanently">
                <div className="text-text flex items-center gap-1 text-sm font-bold">
                  {selectedAction === 'delete-permanently' ? (
                    <Icon type="check-bold" size="small" />
                  ) : (
                    <div className="h-3.5 w-3.5" />
                  )}
                  {t('conflictDeleteOthers')}
                </div>
                <div className="text-neutral ml-4.5">{t('conflictKeepDeleteConfirmation')}</div>
              </SelectItem>
            </SelectList>
          </Popover>
        </Toolbar>
      </div>
    </div>
  )
}

export default NoteConflictResolutionView
