import { isStaticDemo } from '@/Application/StaticDemo'
import { useTranslation } from 'react-i18next'
import DeferredNoteDialogs from './DeferredNoteDialogs'
import Icon from '@/Components/Icon/Icon'
import { observer } from 'mobx-react-lite'
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { NoteType, Platform, SNNote } from '@standardnotes/snjs'
import {
  CHANGE_EDITOR_WIDTH_COMMAND,
  OPEN_NOTE_HISTORY_COMMAND,
  PIN_NOTE_COMMAND,
  SHOW_HIDDEN_OPTIONS_KEYBOARD_COMMAND,
  STAR_NOTE_COMMAND,
} from '@standardnotes/ui-services'
import ChangeEditorOption from './ChangeEditorOption'
import AddTagOption from './AddTagOption'
import MoveToFolderOption from './MoveToFolderOption'
import { NotesOptionsProps } from './NotesOptionsProps'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { createNoteExport } from '@/Utils/NoteExportUtils'
import ProtectedUnauthorizedLabel from '../ProtectedItemOverlay/ProtectedUnauthorizedLabel'
import { MenuItemIconSize } from '@/Constants/TailwindClassNames'
import { KeyboardShortcutIndicator } from '../KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import { NoteAttributes } from './NoteAttributes'
import { SpellcheckOptions } from './SpellcheckOptions'
import { NoteAppearanceOptions } from './NoteAppearanceOptions'
import { NoteSizeWarning } from './NoteSizeWarning'
import { iconClass } from './ClassNames'
import SuperNoteOptions from './SuperNoteOptions'
import SpreadsheetNoteOptions from './SpreadsheetNoteOptions'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'
import MenuItem from '../Menu/MenuItem'
import MenuSubmenu from '../Menu/MenuSubmenu'
import { useApplication } from '../ApplicationProvider'
import { MutuallyExclusiveMediaQueryBreakpoints } from '@/Hooks/useMediaQuery'
import AddToVaultMenuOption from '../Vaults/AddToVaultMenuOption'
import MenuSection from '../Menu/MenuSection'
import { shareBlobOnMobile } from '@/NativeMobileWeb/ShareBlobOnMobile'
import { ToastType, addToast } from '@standardnotes/toast'
import { noteHasReminder } from '@/Reminders/reminders'
import { BOOKMARK_SPOT_COMMAND } from '@/Bookmarks/bookmarkCommand'
import { noteIsTemplate } from '@/Templates/templates'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import { downloadNoteImagesAsZip } from '@/Utils/NoteImagesUtils'
import { canForkNote, forkNote } from '../SuperEditor/Review/noteFork'
import { ForkManager } from '../SuperEditor/Review/ForkManager'
import {
  createPersistedPrintOptions,
  getActiveNotePrintSupport,
  isPersistedPrintEditorSupported,
  printActiveNote,
  resolvePersistedPrintOptions,
  type ResolvedPersistedPrintOptions,
} from '@/Components/NoteView/Print/PrintNote'

const iconSize = MenuItemIconSize
const iconClassDanger = `text-danger mr-2 ${iconSize}`
const iconClassWarning = `text-warning mr-2 ${iconSize}`
const iconClassSuccess = `text-success mr-2 ${iconSize}`

const NotesOptions = ({ notes, closeMenu, requestDisableClickOutside }: NotesOptionsProps) => {
  const { t } = useTranslation(['notes', 'editor'])
  const application = useApplication()
  const notesController = application.notesController

  const [altKeyDown, setAltKeyDown] = useState(false)
  const [forking, setForking] = useState(false)
  const [managedForkUuid, setManagedForkUuid] = useState<string>()
  const [shareLinkOpen, setShareLinkOpen] = useState(false)
  const [noteAccessOpen, setNoteAccessOpen] = useState(false)
  const [narrationOpen, setNarrationOpen] = useState(false)
  const [audioRecorderOpen, setAudioRecorderOpen] = useState(false)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [suggestTagsOpen, setSuggestTagsOpen] = useState(false)
  const [publishGitHubOpen, setPublishGitHubOpen] = useState(false)
  const [organizeNoteOpen, setOrganizeNoteOpen] = useState(false)
  const [organizeAllOpen, setOrganizeAllOpen] = useState(false)
  const [rehydratedPrintSource, setRehydratedPrintSource] = useState<{
    token: object
    source: ResolvedPersistedPrintOptions
  }>()
  const { toggleAppPane } = useResponsiveAppPane()

  const selectedPrintNote = notes.length === 1 ? notes[0] : undefined
  const managedFork = selectedPrintNote?.uuid === managedForkUuid ? selectedPrintNote : undefined
  const isManagingFork = Boolean(managedFork)
  useEffect(() => {
    if (!isManagingFork) return
    requestDisableClickOutside?.(true)
    return () => requestDisableClickOutside?.(false)
  }, [isManagingFork, requestDisableClickOutside])
  const selectedPrintNoteUuidRef = useRef<string | undefined>(undefined)
  selectedPrintNoteUuidRef.current = selectedPrintNote?.uuid
  const currentPrintNote = selectedPrintNote ? application.items.findItem<SNNote>(selectedPrintNote.uuid) : undefined
  const currentPrintEditor = currentPrintNote ? application.componentManager.editorForNote(currentPrintNote) : undefined
  const currentPrintEditorSupportsPersisted = isPersistedPrintEditorSupported(currentPrintEditor)
  const currentPrintEditorIdentifier = currentPrintEditor?.featureIdentifier
  const printRequestToken = useMemo(
    () => (selectedPrintNote && currentPrintNote ? {} : undefined),
    [currentPrintNote, selectedPrintNote],
  )

  const {
    trashed,
    notTrashed,
    pinned,
    unpinned,
    starred,
    archived,
    unarchived,
    locked,
    protect,
    hidePreviews,
    localOnly,
  } = notesController.getNotesInfo(notes)

  const editorForNote = useMemo(
    () => (notes[0] ? application.componentManager.editorForNote(notes[0]) : undefined),
    [application.componentManager, notes],
  )

  const aiAvailability = useMemo(() => getSelectionAIAvailability(application), [application])
  const canEnableLocalOnly = notesController.canEnableLocalOnlyForNotes(notes)
  const livePrintOptions = selectedPrintNote ? { noteUuid: selectedPrintNote.uuid } : undefined
  const livePrintSupport = getActiveNotePrintSupport(livePrintOptions)
  const immediatePersistedPrintOptions = currentPrintNote
    ? createPersistedPrintOptions(currentPrintNote, currentPrintEditor)
    : undefined
  const validRehydratedPrintOptions =
    printRequestToken &&
    rehydratedPrintSource?.token === printRequestToken &&
    rehydratedPrintSource.source.noteUuid === selectedPrintNote?.uuid &&
    currentPrintNote?.payload === rehydratedPrintSource.source.guardPayload &&
    currentPrintEditorSupportsPersisted &&
    currentPrintEditorIdentifier === rehydratedPrintSource.source.guardEditorIdentifier
      ? rehydratedPrintSource.source.options
      : undefined
  const availablePrintOptions = livePrintSupport.supported
    ? livePrintOptions
    : (immediatePersistedPrintOptions ?? validRehydratedPrintOptions)
  const printSupport = availablePrintOptions ? getActiveNotePrintSupport(availablePrintOptions) : livePrintSupport

  useEffect(() => {
    if (
      !selectedPrintNote ||
      !printRequestToken ||
      livePrintSupport.supported ||
      immediatePersistedPrintOptions ||
      !currentPrintEditorSupportsPersisted
    ) {
      return
    }

    let cancelled = false
    void resolvePersistedPrintOptions({
      noteUuid: selectedPrintNote.uuid,
      getSelectedNoteUuid: () => selectedPrintNoteUuidRef.current,
      findNote: (uuid) => application.items.findItem<SNNote>(uuid),
      getFullContentPayload: (uuid) => application.sync.getFullContentPayload(uuid),
      getEditorForNote: (note) => application.componentManager.editorForNote(note),
    }).then((source) => {
      if (!cancelled && source && selectedPrintNoteUuidRef.current === source.noteUuid) {
        setRehydratedPrintSource({ token: printRequestToken, source })
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    application.componentManager,
    application.items,
    application.sync,
    currentPrintEditorIdentifier,
    currentPrintEditorSupportsPersisted,
    immediatePersistedPrintOptions,
    livePrintSupport.supported,
    printRequestToken,
    selectedPrintNote,
  ])

  useEffect(() => {
    const removeAltKeyObserver = application.keyboardService.addCommandHandler({
      command: SHOW_HIDDEN_OPTIONS_KEYBOARD_COMMAND,
      onKeyDown: () => {
        setAltKeyDown(true)
      },
      onKeyUp: () => {
        setAltKeyDown(false)
      },
    })

    return () => {
      removeAltKeyObserver()
    }
  }, [application])

  const shareSelectedItems = useCallback(() => {
    createNoteExport(application, notes)
      .then((result) => {
        if (!result) {
          return
        }

        const { blob, fileName } = result

        shareBlobOnMobile(application.mobileDevice, application.isNativeMobileWeb(), blob, fileName).catch(
          console.error,
        )
      })
      .catch(console.error)
  }, [application, notes])

  // Standard Red Notes: download every image attached to a single note (uploaded
  // image files referenced by the note, plus best-effort remote image URLs) as a
  // single ZIP named after the note. Empty/partial-failure handling lives in the
  // helper, which surfaces toasts.
  const downloadImages = useCallback(() => {
    const note = notes[0]
    if (!note) {
      return
    }
    downloadNoteImagesAsZip(application, note).catch((error) => {
      console.error(error)
      addToast({ type: ToastType.Error, message: t('downloadImagesFailed') })
    })
  }, [application, notes, t])

  // Print through the shared isolated-snapshot path used by the Super toolbar.
  // It captures the current unsaved title/body, removes controls from the cloned
  // DOM, applies the note's page layout and cleans up after the print dialog.
  const printNote = useCallback(() => {
    const requestedNote = notes.length === 1 ? notes[0] : undefined
    if (!requestedNote || selectedPrintNoteUuidRef.current !== requestedNote.uuid) {
      return
    }

    const currentLivePrintOptions = { noteUuid: requestedNote.uuid }
    if (getActiveNotePrintSupport(currentLivePrintOptions).supported) {
      closeMenu()
      printActiveNote(currentLivePrintOptions)
      return
    }

    const liveNote = application.items.findItem<SNNote>(requestedNote.uuid)
    if (!liveNote) {
      return
    }

    const liveEditor = application.componentManager.editorForNote(liveNote)
    const currentPersistedOptions = createPersistedPrintOptions(liveNote, liveEditor)
    const guardedRehydratedOptions =
      rehydratedPrintSource &&
      rehydratedPrintSource.token === printRequestToken &&
      rehydratedPrintSource.source.noteUuid === requestedNote.uuid &&
      rehydratedPrintSource.source.guardPayload === liveNote.payload &&
      isPersistedPrintEditorSupported(liveEditor) &&
      rehydratedPrintSource.source.guardEditorIdentifier === liveEditor.featureIdentifier
        ? rehydratedPrintSource.source.options
        : undefined
    const options = currentPersistedOptions ?? guardedRehydratedOptions
    if (!options || !getActiveNotePrintSupport(options).supported) {
      return
    }

    closeMenu()
    printActiveNote(options)
  }, [application.componentManager, application.items, closeMenu, notes, printRequestToken, rehydratedPrintSource])

  const closeMenuAndToggleNotesList = useCallback(() => {
    const isMobileScreen = matchMedia(MutuallyExclusiveMediaQueryBreakpoints.sm).matches
    if (isMobileScreen) {
      toggleAppPane(AppPaneId.Items)
    }
    closeMenu()
  }, [closeMenu, toggleAppPane])

  const duplicateSelectedNotes = useCallback(async () => {
    await notesController.duplicateSelectedNotes()
    closeMenuAndToggleNotesList()
  }, [closeMenuAndToggleNotesList, notesController])

  const openRevisionHistoryModal = useCallback(() => {
    application.historyModalController.openModal(notesController.firstSelectedNote)
  }, [application.historyModalController, notesController.firstSelectedNote])

  const historyShortcut = useMemo(
    () => application.keyboardService.keyboardShortcutForCommand(OPEN_NOTE_HISTORY_COMMAND),
    [application],
  )

  const pinShortcut = useMemo(
    () => application.keyboardService.keyboardShortcutForCommand(PIN_NOTE_COMMAND),
    [application],
  )

  const starShortcut = useMemo(
    () => application.keyboardService.keyboardShortcutForCommand(STAR_NOTE_COMMAND),
    [application],
  )

  const toggleLineWidthModal = useCallback(() => {
    application.keyboardService.triggerCommand(CHANGE_EDITOR_WIDTH_COMMAND)
  }, [application.keyboardService])
  const editorWidthShortcut = useMemo(
    () => application.keyboardService.keyboardShortcutForCommand(CHANGE_EDITOR_WIDTH_COMMAND),
    [application],
  )

  const unauthorized = notes.some((note) => !application.isAuthorizedToRenderItem(note))
  if (unauthorized) {
    return <ProtectedUnauthorizedLabel />
  }

  const areSomeNotesInReadonlySharedVault = notes.some((note) => {
    const vault = application.vaults.getItemVault(note)
    return vault?.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)
  })
  const hasAdminPermissionForAllSharedNotes = notes.every((note) => {
    const vault = application.vaults.getItemVault(note)
    if (!vault?.isSharedVaultListing()) {
      return true
    }
    return application.vaultUsers.isCurrentUserSharedVaultAdmin(vault)
  })

  if (notes.length === 0) {
    return null
  }

  return (
    <>
      {managedFork && <ForkManager note={managedFork} close={() => setManagedForkUuid(undefined)} />}
      <DeferredNoteDialogs
        application={application}
        note={notes[0]}
        singleNote={notes.length === 1}
        open={{
          narration: narrationOpen,
          audio: audioRecorderOpen,
          share: shareLinkOpen,
          noteAccess: noteAccessOpen,
          reminder: reminderOpen,
          split: splitOpen,
          topics: suggestTagsOpen,
          github: publishGitHubOpen,
          organize: organizeNoteOpen,
          organizeAll: organizeAllOpen,
        }}
        onClose={(dialog) => {
          const setters = {
            narration: setNarrationOpen,
            audio: setAudioRecorderOpen,
            share: setShareLinkOpen,
            noteAccess: setNoteAccessOpen,
            reminder: setReminderOpen,
            split: setSplitOpen,
            topics: setSuggestTagsOpen,
            github: setPublishGitHubOpen,
            organize: setOrganizeNoteOpen,
            organizeAll: setOrganizeAllOpen,
          }
          setters[dialog](false)
        }}
      />
      {notes.length === 1 && (
        <>
          <MenuSubmenu label={t('view')} icon="eye">
            <MenuItem onClick={openRevisionHistoryModal}>
              <Icon type="history" className={iconClass} />
              {t('noteHistory')}
              {historyShortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={historyShortcut} />}
            </MenuItem>
            <MenuItem onClick={toggleLineWidthModal} disabled={areSomeNotesInReadonlySharedVault}>
              <Icon type="line-width" className={iconClass} />
              {t('editorWidth')}
              {editorWidthShortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={editorWidthShortcut} />}
            </MenuItem>
          </MenuSubmenu>
        </>
      )}
      <MenuSubmenu label={t('noteSettings')} icon="tune">
        <MenuSwitchButtonItem
          checked={locked}
          onChange={(locked) => {
            notesController.setLockSelectedNotes(locked)
          }}
          disabled={areSomeNotesInReadonlySharedVault}
        >
          <Icon type="pencil-off" className={iconClass} />
          {t('preventEditing')}
        </MenuSwitchButtonItem>
        <MenuSwitchButtonItem
          checked={!hidePreviews}
          onChange={(hidePreviews) => {
            notesController.setHideSelectedNotePreviews(!hidePreviews)
          }}
          disabled={areSomeNotesInReadonlySharedVault}
        >
          <Icon type="rich-text" className={iconClass} />
          {t('showPreview')}
        </MenuSwitchButtonItem>
        <MenuSwitchButtonItem
          checked={protect}
          onChange={(protect) => {
            notesController.setProtectSelectedNotes(protect).catch(console.error)
          }}
          disabled={areSomeNotesInReadonlySharedVault}
        >
          <Icon type="lock" className={iconClass} />
          {t('files:passwordProtect')}
        </MenuSwitchButtonItem>
        {currentPrintNote &&
          currentPrintNote.key_system_identifier === undefined &&
          currentPrintNote.shared_vault_uuid === undefined && (
            <MenuSwitchButtonItem
              checked={currentPrintNote.content.passcodeProtected === true}
              onChange={(enabled) => {
                closeMenu()
                void notesController.setNotePasscodeProtection(currentPrintNote, enabled).catch(console.error)
              }}
            >
              <Icon type="lock" className={iconClass} />
              {t('pinProtect')}
            </MenuSwitchButtonItem>
          )}
        <MenuSwitchButtonItem
          checked={localOnly}
          onChange={(localOnly) => {
            notesController.setLocalOnlySelectedNotes(localOnly).catch(console.error)
          }}
          disabled={areSomeNotesInReadonlySharedVault || (!localOnly && !canEnableLocalOnly)}
        >
          <Icon type="cloud-off" className={iconClass} />
          <div className="flex flex-col">
            <div>{t('localOnly')}</div>
            <div className="text-passive-0 mt-1 text-xs">
              {canEnableLocalOnly || localOnly ? t('localOnlyAvailable') : t('localOnlyUnavailable')}
            </div>
          </div>
        </MenuSwitchButtonItem>
      </MenuSubmenu>
      {notes.length === 1 && (
        <MenuSection>
          <ChangeEditorOption
            iconClassName={iconClass}
            application={application}
            note={notes[0]}
            disabled={areSomeNotesInReadonlySharedVault}
          />
        </MenuSection>
      )}

      <MenuSubmenu label={t('organize')} icon="folder">
        {application.featuresController.isVaultsEnabled() && (
          <AddToVaultMenuOption
            iconClassName={iconClass}
            items={notes}
            disabled={!hasAdminPermissionForAllSharedNotes}
          />
        )}

        {application.navigationController.tagsCount > 0 && (
          <AddTagOption
            iconClassName={iconClass}
            navigationController={application.navigationController}
            selectedItems={notes}
            linkingController={application.linkingController}
            disabled={areSomeNotesInReadonlySharedVault}
          />
        )}
        {notes.length === 1 && (
          <MoveToFolderOption
            iconClassName={iconClass}
            navigationController={application.navigationController}
            note={notes[0]}
            disabled={areSomeNotesInReadonlySharedVault}
          />
        )}
        <MenuItem
          onClick={() => {
            notesController.setStarSelectedNotes(!starred)
          }}
          disabled={areSomeNotesInReadonlySharedVault}
        >
          <Icon type="star" className={iconClass} />
          {starred ? t('common:unstar') : t('common:star')}
          {starShortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={starShortcut} />}
        </MenuItem>

        {unpinned && (
          <MenuItem
            onClick={() => {
              notesController.setPinSelectedNotes(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="pin" className={iconClass} />
            {t('pinToTop')}
            {pinShortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={pinShortcut} />}
          </MenuItem>
        )}
        {pinned && (
          <MenuItem
            onClick={() => {
              notesController.setPinSelectedNotes(false)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="unpin" className={iconClass} />
            {t('common:unpin')}
            {pinShortcut && <KeyboardShortcutIndicator className="ml-auto" shortcut={pinShortcut} />}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setReminderOpen(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="clock" className={iconClass} />
            {noteHasReminder(notes[0]) ? t('editReminder') : t('setReminder')}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              // Standard Red Notes: route through the shared bookmark command so
              // this menu item uses the SAME spot-capture flow as Ctrl/Cmd+M.
              application.keyboardService.triggerCommand(BOOKMARK_SPOT_COMMAND)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="pin" className={iconClass} />
            {t('bookmarkSpot')}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              // Standard Red Notes: flag/unflag this note as a reusable template
              // (stored in the note's appData). Templates are listed in the
              // Templates view, from which fresh notes can be spun up.
              void notesController.setNoteIsTemplate(notes[0], !noteIsTemplate(notes[0]))
              closeMenu()
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="copy" className={iconClass} />
            {noteIsTemplate(notes[0]) ? t('removeTemplate') : t('saveTemplate')}
          </MenuItem>
        )}
      </MenuSubmenu>

      <MenuSubmenu label={t('aiTools')} icon="sparkle">
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setSuggestTagsOpen(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault || !aiAvailability.available}
          >
            <Icon type="hashtag" className={iconClass} />
            {t('suggestTopicsAI')}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setOrganizeNoteOpen(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault || !aiAvailability.available}
          >
            <Icon type="folder" className={iconClass} />
            {t('organizeNoteAI')}
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setOrganizeAllOpen(true)
          }}
          disabled={!aiAvailability.available}
        >
          <Icon type="folder" className={iconClass} />
          {t('organizeAllAI')}
        </MenuItem>
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setSplitOpen(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="menu-arrow-down" className={iconClass} />
            {t('splitNote')}
          </MenuItem>
        )}
      </MenuSubmenu>

      <MenuSubmenu label={t('exportPrint')} icon="download">
        {notes.length === 1 && (notes[0].noteType === NoteType.Super || notes[0].noteType === NoteType.Plain) && (
          <MenuItem
            onClick={() => {
              void notesController.quickExportPdf(notes[0])
              closeMenu()
            }}
          >
            <Icon type="file-pdf" className={iconClass} />
            {t('quickPDF')}
          </MenuItem>
        )}
        <MenuItem onClick={notesController.exportSelectedNotes}>
          <Icon type="download" className={iconClass} />
          {t('common:export')}
        </MenuItem>
        {notes.length === 1 && (
          <MenuItem
            onClick={printNote}
            disabled={!printSupport.supported}
            title={printSupport.supported ? undefined : printSupport.reason}
          >
            <Icon type="print" className={iconClass} />
            {t('printNote')}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem onClick={downloadImages}>
            <Icon type="image" className={iconClass} />
            {t('downloadImages')}
          </MenuItem>
        )}
      </MenuSubmenu>

      {!isStaticDemo && (
        <MenuSubmenu label={t('shareMenu')} icon="share">
          {notes.length === 1 && (
            <MenuItem
              onClick={() => {
                setShareLinkOpen(true)
              }}
            >
              <Icon type="link" className={iconClass} />
              {t('createShareLink')}
            </MenuItem>
          )}
          {notes.length === 1 && (
            <MenuItem onClick={() => setNoteAccessOpen(true)}>
              <Icon type="user" className={iconClass} />
              {t('sharing:manageNoteAccessMenu')}
            </MenuItem>
          )}
          {notes.length === 1 && (
            <MenuItem
              onClick={() => {
                setPublishGitHubOpen(true)
              }}
              disabled={areSomeNotesInReadonlySharedVault}
            >
              <Icon type="upload" className={iconClass} />
              {t('publishGitHub')}
            </MenuItem>
          )}
          {application.platform === Platform.Android && (
            <MenuItem onClick={shareSelectedItems}>
              <Icon type="share" className={iconClass} />
              {t('shareMenu')}
            </MenuItem>
          )}
        </MenuSubmenu>
      )}
      <MenuSubmenu label={t('audioMenu')} icon="mic">
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setNarrationOpen(true)
            }}
          >
            <Icon type="play" className={iconClass} />
            {t('narrateListen')}
          </MenuItem>
        )}
        {notes.length === 1 && (
          <MenuItem
            onClick={() => {
              setAudioRecorderOpen(true)
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="mic" className={iconClass} />
            {t('recordTranscribe')}
          </MenuItem>
        )}
      </MenuSubmenu>

      <MenuSection title={t('actionsMenu')} className={notes.length > 1 ? 'md:!mb-2' : ''}>
        <MenuItem onClick={duplicateSelectedNotes} disabled={areSomeNotesInReadonlySharedVault}>
          <Icon type="copy" className={iconClass} />
          {t('common:duplicate')}
        </MenuItem>
        {notes.length === 1 && canForkNote(application, notes[0]) && (
          <MenuItem
            disabled={forking}
            onClick={async () => {
              if (forking) return
              setForking(true)
              try {
                const fork = await forkNote(application, notes[0], (source) =>
                  t('editor:forkNoteTitle', { title: source.title }),
                )
                if (!fork) throw new Error(t('editor:forkNoteFailed'))
                await application.itemListController.selectItem(fork.uuid, true)
                closeMenu()
              } catch {
                addToast({ type: ToastType.Error, message: t('editor:forkNoteFailed') })
              } finally {
                setForking(false)
              }
            }}
          >
            <Icon type="copy" className={iconClass} />
            {t('editor:forkNote')}
          </MenuItem>
        )}
        {notes.length === 1 && !notes[0].trashed && application.isAuthorizedToRenderItem(notes[0]) && (
          <MenuItem onClick={() => setManagedForkUuid(notes[0].uuid)}>
            <Icon type="copy" className={iconClass} />
            {t('editor:forkManage')}
          </MenuItem>
        )}
        {unarchived && (
          <MenuItem
            onClick={async () => {
              await notesController.setArchiveSelectedNotes(true).catch(console.error)
              closeMenuAndToggleNotesList()
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="archive" className={iconClassWarning} />
            <span className="text-warning">{t('common:archive')}</span>
          </MenuItem>
        )}
        {archived && (
          <MenuItem
            onClick={async () => {
              await notesController.setArchiveSelectedNotes(false).catch(console.error)
              closeMenuAndToggleNotesList()
            }}
            disabled={areSomeNotesInReadonlySharedVault}
          >
            <Icon type="unarchive" className={iconClassWarning} />
            <span className="text-warning">{t('common:unarchive')}</span>
          </MenuItem>
        )}
        {notTrashed &&
          (altKeyDown ? (
            <MenuItem
              disabled={areSomeNotesInReadonlySharedVault}
              onClick={async () => {
                await notesController.deleteNotesPermanently()
                closeMenuAndToggleNotesList()
              }}
            >
              <Icon type="close" className="text-danger mr-2" />
              <span className="text-danger">{t('common:deletePermanently')}</span>
            </MenuItem>
          ) : (
            <MenuItem
              onClick={async () => {
                await notesController.setTrashSelectedNotes(true)
                closeMenuAndToggleNotesList()
              }}
              disabled={areSomeNotesInReadonlySharedVault}
            >
              <Icon type="trash" className={iconClassDanger} />
              <span className="text-danger">{t('common:moveToTrash')}</span>
            </MenuItem>
          ))}
        {trashed && (
          <>
            <MenuItem
              onClick={async () => {
                await notesController.setTrashSelectedNotes(false)
                closeMenuAndToggleNotesList()
              }}
              disabled={areSomeNotesInReadonlySharedVault}
            >
              <Icon type="restore" className={iconClassSuccess} />
              <span className="text-success">{t('common:restore')}</span>
            </MenuItem>
            <MenuItem
              disabled={areSomeNotesInReadonlySharedVault}
              onClick={async () => {
                await notesController.deleteNotesPermanently()
                closeMenuAndToggleNotesList()
              }}
            >
              <Icon type="close" className="text-danger mr-2" />
              <span className="text-danger">{t('common:deletePermanently')}</span>
            </MenuItem>
            <MenuItem
              onClick={async () => {
                await notesController.emptyTrash()
                closeMenuAndToggleNotesList()
              }}
              disabled={areSomeNotesInReadonlySharedVault}
            >
              <div className="flex items-start">
                <Icon type="trash-sweep" className="text-danger mr-2" />
                <div className="flex-row">
                  <div className="text-danger">{t('emptyTrash')}</div>
                  <div className="text-xs">{t('trashNoteCount', { count: notesController.trashedNotesCount })}</div>
                </div>
              </div>
            </MenuItem>
          </>
        )}
      </MenuSection>

      {notes.length === 1 && (
        <>
          <MenuSubmenu label={t('editorOptions')} icon="rich-text">
            {notes[0].noteType === NoteType.Super && <SuperNoteOptions closeMenu={closeMenu} />}

            {notes[0].noteType === NoteType.Spreadsheet && (
              <SpreadsheetNoteOptions note={notes[0]} closeMenu={closeMenu} />
            )}

            {editorForNote && (
              <MenuSection>
                <SpellcheckOptions
                  editorForNote={editorForNote}
                  notesController={notesController}
                  note={notes[0]}
                  disabled={areSomeNotesInReadonlySharedVault}
                />
              </MenuSection>
            )}

            <MenuSection>
              <NoteAppearanceOptions
                notesController={notesController}
                note={notes[0]}
                disabled={areSomeNotesInReadonlySharedVault}
              />
            </MenuSection>
          </MenuSubmenu>
          <MenuSubmenu label={t('noteDetails')} icon="info">
            <NoteAttributes className="mb-2 px-3 py-2" application={application} note={notes[0]} />
            <NoteSizeWarning note={notes[0]} />
          </MenuSubmenu>
        </>
      )}
    </>
  )
}

export default observer(NotesOptions)
