import { AbstractComponent } from '@/Components/Abstract/PureComponent'
import ChangeEditorButton from '@/Components/ChangeEditor/ChangeEditorButton'
import IframeFeatureView from '@/Components/ComponentView/IframeFeatureView'
import NoteAttachmentsList from '@/Components/NoteView/NoteAttachmentsList'
import NotesOptionsPanel from '@/Components/NotesOptions/NotesOptionsPanel'
import PinNoteButton from '@/Components/PinNoteButton/PinNoteButton'
import DictationButton from '@/Components/AudioRecorder/DictationButton'
import ProtectedItemOverlay from '@/Components/ProtectedItemOverlay/ProtectedItemOverlay'
import { ElementIds } from '@/Constants/ElementIDs'
import { log, LoggingDomain } from '@/Logging'
import { debounce, isDesktopApplication, isMobileScreen } from '@/Utils'
import { classNames, compareArrayReferences, escapeHtmlString } from '@standardrednotes/utils'
import {
  ApplicationEvent,
  ComponentArea,
  ComponentInterface,
  UIFeature,
  ComponentViewerInterface,
  ContentType,
  EditorLineWidth,
  FolderContentType,
  IframeComponentFeatureDescription,
  isUIFeatureAnIframeFeature,
  isPayloadSourceRetrieved,
  NoteType,
  PayloadEmitSource,
  PrefDefaults,
  PrefKey,
  ProposedSecondsToDeferUILevelSessionExpirationDuringActiveInteraction,
  SNNote,
  VaultUserServiceEvent,
  LocalPrefKey,
  LocalPrefDefaults,
} from '@standardrednotes/snjs'
import {
  alertDialog,
  confirmDialog,
  DELETE_NOTE_KEYBOARD_COMMAND,
  KeyboardKey,
  KeyboardModifier,
  getPrimaryModifier,
} from '@standardrednotes/ui-services'
import {
  ChangeEventHandler,
  ComponentPropsWithRef,
  createRef,
  FocusEvent,
  KeyboardEventHandler,
  RefObject,
  Suspense,
  useEffect,
} from 'react'
import type { StartupTimings } from '@/Services/SyncTransport/StartupTimings'
import { Translation, useTranslation } from 'react-i18next'
import { lazyWithRetry } from '@/Utils/lazyWithRetry'
import { loadSuperEditor } from '../SuperEditor/loadSuperEditor'
import ComponentErrorBoundary from '@/Components/ComponentErrorBoundary/ComponentErrorBoundary'
import EditorLoadingPlaceholder from './EditorLoadingPlaceholder'
// The Super (Lexical) editor and its plugin/node graph are heavy and only needed
// when a Super note is opened (plain notes are the default), so it is lazy-loaded
// out of the main bundle into an async chunk. Rendered behind <Suspense> below.
// `lazyWithRetry` retries a transient chunk failure once before surfacing it to
// the surrounding <ComponentErrorBoundary>.
const SuperEditor = lazyWithRetry(loadSuperEditor)
import IndicatorCircle from '../IndicatorCircle/IndicatorCircle'
import LinkedItemBubblesContainer from '../LinkedItems/LinkedItemBubblesContainer'
import LinkedItemsButton from '../LinkedItems/LinkedItemsButton'
import MobileItemsListButton from '../NoteGroupView/MobileItemsListButton'
import EditingDisabledBanner from './EditingDisabledBanner'
import { reloadFont, reloadTypographyProfile } from './FontFunctions'
import NoteViewFileDropTarget from './NoteViewFileDropTarget'
import { NoteViewProps } from './NoteViewProps'
import {
  transactionForAssociateComponentWithCurrentNote,
  transactionForDisassociateComponentWithCurrentNote,
} from './TransactionFunctions'
import { SuperEditorContentId } from '../SuperEditor/Constants'
import { NoteViewController } from './Controller/NoteViewController'
import { isViewActive } from './noteViewLifecycle'
import { PlainEditor, PlainEditorInterface } from './PlainEditor/PlainEditor'
import { CanvasEditor, CanvasEditorIdentifier } from './CanvasEditor/CanvasEditor'
import { BaseEditor, BaseEditorIdentifier } from './BaseEditor/BaseEditor'
import {
  SandboxEditor,
  JsSandboxEditorIdentifier,
  WebSandboxEditorIdentifier,
  sandboxModeForIdentifier,
} from './SandboxEditor/SandboxEditor'
import { CalendarEditor, CalendarEditorIdentifier } from './CalendarEditor/CalendarEditor'
import { KanbanEditor, KanbanEditorIdentifier } from './KanbanEditor/KanbanEditor'
import { TimelineEditor, TimelineEditorIdentifier } from './TimelineEditor/TimelineEditor'
import { FlashcardsEditor, FlashcardsEditorIdentifier } from './FlashcardsEditor/FlashcardsEditor'
import { MapEditor, MapEditorIdentifier } from './MapEditor/MapEditor'
import { NoteStatus } from './NoteStatusIndicator'
import NoteStatusCluster from './NoteStatusCluster'
import CollaborationInfoHUD from './CollaborationInfoHUD'
import Button from '../Button/Button'
import Icon from '../Icon/Icon'
import { EditorContentWithSafeAreaPadding } from './EditorContentWithSafeAreaPadding'
import { getNoteCustomBackgroundColor, getNoteCustomTextColor } from '@/Utils/NoteAppearance'
import HeroHeaderBanner from '../../HeroHeader/HeroHeaderBanner'
import { readEditorView } from '@/View/editorViewPreferences'
import { WritingChromeController, WritingChromeStage } from '@/View/WritingChromeController'
import { getNoteHeroHeader, HeroHeader } from '../../HeroHeader/heroHeader'
import { readNoteCoversEnabled, writeNoteCoversEnabled } from '../../HeroHeader/noteCoversPreference'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'
import {
  Bookmark,
  BookmarkAnchor,
  DEFAULT_BOOKMARK_ICON,
  capturePlainAnchor,
  generateBookmarkId,
} from '../../Bookmarks/bookmarks'
import { BOOKMARK_INSERT_DOM_EVENT } from '../SuperEditor/Plugins/BookmarkPlugin/BookmarkPlugin'
import { BOOKMARK_SPOT_COMMAND } from '../../Bookmarks/bookmarkCommand'
import { HERO_AFFORDANCE_HEIGHT, shouldShowHeroBanner } from './heroBannerScroll'
import { observeRoomTitle, roomTitle } from '../SuperEditor/Collaboration/CollaborationTitle'
import { CollaborationSaverRegistry } from '../SuperEditor/Collaboration/CollaborationSaverElection'
import { CollaborationStatusRegistry } from '../SuperEditor/Collaboration/CollaborationStatusRegistry'

function sortAlphabetically(array: ComponentInterface[]): ComponentInterface[] {
  return array.sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1))
}

type State = {
  availableStackComponents: ComponentInterface[]
  editorComponentViewer?: ComponentViewerInterface
  editorStateDidLoad: boolean
  editorTitle: string
  isDesktop?: boolean
  editorLineWidth: EditorLineWidth
  noteLocked: boolean
  readonly?: boolean
  collaborationTitleReadonly?: boolean
  noteStatus?: NoteStatus
  saveError?: boolean
  showProtectedWarning: boolean
  spellcheck: boolean
  stackComponentViewers: ComponentViewerInterface[]
  syncTakingTooLong: boolean
  monospaceFont?: boolean
  ligaturesEnabled?: boolean
  customEditorFont?: string
  editorFocused?: boolean
  headerCompact: boolean
  headerDensity: WritingChromeStage
  paneGestureEnabled?: boolean
  updateSavingIndicator?: boolean
  editorFeatureIdentifier?: string
  noteType?: NoteType
  focusModeEnabled?: boolean
  customBackgroundColor?: string
  customTextColor?: string
  heroHeader: HeroHeader | null
  /**
   * Standard Red Notes (t111): whether the cover-banner FEATURE is switched on
   * (`PrefKey.NoteCoversEnabled`, default false). Kept in state — not read at
   * render time — so flipping the setting repaints the banner slot immediately
   * via the normal PreferencesChanged -> reloadPreferences path.
   */
  coversEnabled: boolean
  /**
   * Whether the cover banner may occupy space. True only while the note's scroll
   * container is at the absolute top — see ./heroBannerScroll.
   */
  heroBannerVisible: boolean

  conflictedNotes: SNNote[]
}

function NoteRegion(props: ComponentPropsWithRef<'div'>) {
  const { t } = useTranslation('notes')
  return <div {...props} role="region" aria-label={t('noteRegionLabel', { defaultValue: 'Note' })} />
}

function StartupEditorObserver({
  timings,
  container,
  mode,
  writable,
}: {
  timings: StartupTimings
  container: RefObject<HTMLDivElement | null>
  mode: string
  writable: boolean
}) {
  useEffect(() => {
    if (container.current) {
      return timings.observeEditor(container.current, mode, writable)
    }
  }, [container, mode, timings, writable])
  return null
}

class NoteView extends AbstractComponent<NoteViewProps, State> {
  readonly controller!: NoteViewController

  // Folder and note observers can fire in the same React batch, before state commits.
  private activeEditorViewer?: ComponentViewerInterface
  private insertingEditorTemplate?: Promise<unknown>

  onEditorComponentLoad?: () => void

  #observers: (() => void)[] = []

  private protectionTimeoutId: ReturnType<typeof setTimeout> | null = null
  private noteViewElementRef: RefObject<HTMLDivElement | null>
  private editorContentRef: RefObject<HTMLDivElement | null>
  private heroBannerRef: RefObject<HTMLDivElement | null>
  /**
   * THIS view's own title input. The tiled editor mounts one NoteView per open note
   * and every one renders `ElementIds.NoteTitleEditor`, so a `getElementById` lookup
   * resolves to whichever note is first in the document — see `focusTitle`.
   */
  private titleInputRef: RefObject<HTMLInputElement | null>
  /** The element the scroll listener is attached to, kept so it can be detached. */
  private scrollListenerTarget: HTMLElement | null = null
  private plainEditorRef?: PlainEditorInterface

  constructor(props: NoteViewProps) {
    super(props, props.application)

    this.controller = props.controller

    this.onEditorComponentLoad = () => {
      if (!isViewActive(this.controller)) {
        return
      }
      this.application.desktopManager?.redoSearch()
    }

    this.debounceReloadEditorComponent = debounce(this.debounceReloadEditorComponent.bind(this), 25)

    const itemVault = this.application.vaults.getItemVault(this.controller.item)

    this.state = {
      availableStackComponents: [],
      editorStateDidLoad: false,
      editorTitle: '',
      headerCompact: false,
      headerDensity: 'full',
      editorLineWidth: PrefDefaults[LocalPrefKey.EditorLineWidth],
      isDesktop: isDesktopApplication(),
      noteStatus: undefined,
      noteLocked: this.controller.item.locked,
      readonly: itemVault ? this.application.vaultUsers.isCurrentUserReadonlyVaultMember(itemVault) : undefined,
      showProtectedWarning: false,
      spellcheck: true,
      stackComponentViewers: [],
      syncTakingTooLong: false,
      editorFeatureIdentifier: this.controller.item.editorIdentifier,
      noteType: this.controller.item.noteType,
      conflictedNotes: [],
      customBackgroundColor: getNoteCustomBackgroundColor(this.controller.item),
      customTextColor: getNoteCustomTextColor(this.controller.item),
      heroHeader: getNoteHeroHeader(this.controller.item),
      coversEnabled: readNoteCoversEnabled(this.application),
      heroBannerVisible: true,
    }

    this.noteViewElementRef = createRef<HTMLDivElement>()
    this.editorContentRef = createRef<HTMLDivElement>()
    this.heroBannerRef = createRef<HTMLDivElement>()
    this.titleInputRef = createRef<HTMLInputElement>()
  }

  override deinit() {
    super.deinit()
    ;(this.controller as unknown) = undefined

    for (let i = 0; i < this.#observers.length; i++) {
      const cleanup = this.#observers[i]
      cleanup()
    }
    this.#observers.length = 0
    ;(this.#observers as unknown) = undefined

    this.clearNoteProtectionInactivityTimer()
    ;(this.ensureNoteIsInsertedBeforeUIAction as unknown) = undefined

    this.onEditorComponentLoad = undefined
    ;(this.onPanelResizeFinish as unknown) = undefined
    ;(this.authorizeAndDismissProtectedWarning as unknown) = undefined
    ;(this.editorComponentViewerRequestsReload as unknown) = undefined
    ;(this.onTitleEnter as unknown) = undefined
    ;(this.onTitleChange as unknown) = undefined
    ;(this.onPanelResizeFinish as unknown) = undefined
    ;(this.stackComponentExpanded as unknown) = undefined
    ;(this.toggleStackComponent as unknown) = undefined
    ;(this.debounceReloadEditorComponent as unknown) = undefined
    ;(this.editorContentRef as unknown) = undefined
    ;(this.heroBannerRef as unknown) = undefined
    ;(this.plainEditorRef as unknown) = undefined
  }

  getState() {
    return this.state as State
  }

  get note() {
    return this.controller.item
  }

  override shouldComponentUpdate(_nextProps: Readonly<NoteViewProps>, nextState: Readonly<State>): boolean {
    for (const key of Object.keys(nextState) as (keyof State)[]) {
      const prevValue = this.state[key]
      const nextValue = nextState[key]

      if (Array.isArray(prevValue) && Array.isArray(nextValue)) {
        const areEqual = compareArrayReferences<unknown>(prevValue, nextValue)
        if (!areEqual) {
          log(LoggingDomain.NoteView, 'Rendering due to array state change', key, prevValue, nextValue)
          return true
        }
        continue
      }

      if (prevValue !== nextValue) {
        log(LoggingDomain.NoteView, 'Rendering due to state change', key, prevValue, nextValue)
        return true
      }
    }

    return false
  }

  override componentDidMount(): void {
    super.componentDidMount()

    const refreshTitlePermission = () => {
      const sharedTitle = this.activeRoomTitle()?.read()
      if (sharedTitle !== undefined && sharedTitle !== this.state.editorTitle) {
        if (this.shouldDeferRetrievedTitle()) {
          this.pendingRetrievedTitle = sharedTitle
        } else {
          this.setState({ editorTitle: sharedTitle })
        }
      }
      const collaborationTitleReadonly = this.isCollaborationTitleReadonly()
      if (collaborationTitleReadonly !== this.state.collaborationTitleReadonly) {
        this.setState({ collaborationTitleReadonly })
      }
    }
    this.#observers.push(observeRoomTitle(this.application, this.note.uuid, refreshTitlePermission))
    this.#observers.push(CollaborationSaverRegistry.subscribe(this.note.uuid, refreshTitlePermission))
    this.#observers.push(CollaborationStatusRegistry.subscribe(this.note.uuid, refreshTitlePermission))
    refreshTitlePermission()

    // The cover banner lives above the note's scroll container, so it can only
    // learn about scrolling by listening. `scroll` does not bubble but it does
    // capture, so one capture-phase listener on the note root sees whichever of
    // the editors is actually doing the scrolling.
    this.scrollListenerTarget = this.noteViewElementRef.current
    this.scrollListenerTarget?.addEventListener('scroll', this.onNoteContentScroll, true)

    this.#observers.push(
      this.application.vaultUsers.addEventObserver((event, data) => {
        if (event === VaultUserServiceEvent.InvalidatedUserCacheForVault) {
          const vault = this.application.vaults.getItemVault(this.note)
          if ((data as string) !== vault?.sharing?.sharedVaultUuid) {
            return
          }
          this.setState({
            readonly: vault ? this.application.vaultUsers.isCurrentUserReadonlyVaultMember(vault) : undefined,
          })
        }
      }),
    )

    this.registerKeyboardShortcuts()

    this.#observers.push(
      this.controller.addNoteInnerValueChangeObserver((note, source) => {
        this.onNoteInnerChange(note, source)
      }),
    )

    this.autorun(() => {
      const syncStatus = this.controller.syncStatus

      const isFocusModeEnabled = this.application.paneController.focusModeEnabled
      const didFocusModeChange = this.state.focusModeEnabled !== isFocusModeEnabled

      const showProtectedWarning = this.application.notesController.showProtectedWarning
      const saveError = syncStatus?.type === 'error'
      const statusChanged =
        syncStatus?.type !== this.state.noteStatus?.type ||
        syncStatus?.localFailure !== this.state.noteStatus?.localFailure ||
        syncStatus?.message !== this.state.noteStatus?.message ||
        syncStatus?.description !== this.state.noteStatus?.description
      if (
        showProtectedWarning !== this.state.showProtectedWarning ||
        statusChanged ||
        saveError !== this.state.saveError ||
        this.state.syncTakingTooLong ||
        didFocusModeChange
      ) {
        this.setState({
          showProtectedWarning,
          noteStatus: syncStatus,
          saveError,
          syncTakingTooLong: false,
          focusModeEnabled: isFocusModeEnabled,
        })
      }

      if (!isFocusModeEnabled && didFocusModeChange) {
        this.controller.syncOnlyIfLargeNote()
      }
    })

    this.reloadEditorComponent().catch(console.error)
    this.reloadStackComponents().catch(console.error)

    const showProtectedWarning =
      this.note.protected &&
      (!this.application.hasProtectionSources() || !this.application.protections.hasUnprotectedAccessSession())
    this.setShowProtectedOverlay(showProtectedWarning)

    this.reloadPreferences().catch(console.error)

    if (this.controller.isTemplateNote) {
      setTimeout(() => {
        if (!isViewActive(this.controller)) {
          return
        }
        if (this.controller.templateNoteOptions?.autofocusBehavior === 'title') {
          this.focusTitle()
        }
      })
    }
  }

  setPlainEditorRef = (ref: PlainEditorInterface | null) => {
    this.plainEditorRef = ref || undefined
  }

  override componentDidUpdate(_prevProps: NoteViewProps, prevState: State): void {
    if (
      this.state.showProtectedWarning != undefined &&
      prevState.showProtectedWarning !== this.state.showProtectedWarning
    ) {
      this.reloadEditorComponent().catch(console.error)
    }
  }

  onNoteInnerChange(note: SNNote, source: PayloadEmitSource): void {
    log(LoggingDomain.NoteView, 'On inner note change', PayloadEmitSource[source])

    if (note.uuid !== this.note.uuid) {
      throw Error('Editor received changes for non-current note')
    }

    let title = this.state.editorTitle

    if (isPayloadSourceRetrieved(source) || source === PayloadEmitSource.AssistantChanged) {
      /**
       * Standard Red Notes (t99): adopting a retrieved title is correct — it is how a genuine
       * edit from another device reaches this input — but NOT while the user is typing into
       * this very field. A sync round-trip landing mid-keystroke used to overwrite the input
       * with the server's copy, discarding everything typed since, which is the second half of
       * the "mid typing a new note title it will unfocus and be borked" report. (The first half
       * was the editor handover; that is fixed separately. This mechanism is independent and
       * needs no lost focus to bite.)
       *
       * The narrowing is deliberately the smallest one that cannot lose typing: defer ONLY when
       * this note's title input actually holds focus AND its value has diverged from the item,
       * i.e. there are uncommitted local changes in the field. Anything else — the field
       * unfocused, or focused but clean — adopts exactly as before.
       */
      if (this.shouldDeferRetrievedTitle()) {
        this.pendingRetrievedTitle = note.title
      } else {
        title = note.title
      }
    }

    if (!this.state.editorTitle) {
      title = note.title
    }

    const sharedTitle = this.activeRoomTitle()?.read()
    if (sharedTitle !== undefined) {
      title = this.shouldDeferRetrievedTitle() ? this.state.editorTitle : sharedTitle
    }
    if (title !== this.state.editorTitle) {
      this.setState({
        editorTitle: title,
      })
    }

    // A deferred adoption must not leave the input permanently diverged from the item.
    this.reconcileDeferredRemoteTitle()

    if (note.locked !== this.state.noteLocked) {
      this.setState({
        noteLocked: note.locked,
      })
    }

    if (note.editorIdentifier !== this.state.editorFeatureIdentifier || note.noteType !== this.state.noteType) {
      this.setState({
        editorFeatureIdentifier: note.editorIdentifier,
        noteType: note.noteType,
        editorTitle: sharedTitle ?? note.title,
      })

      void this.reloadEditorComponent()
    }

    this.reloadSpellcheck().catch(console.error)

    this.reloadLineWidth()

    this.reloadAppearanceColors(note)

    this.reloadHeroHeader(note)

    const isTemplateNoteInsertedToBeInteractableWithEditor = source === PayloadEmitSource.LocalInserted && note.dirty
    if (isTemplateNoteInsertedToBeInteractableWithEditor) {
      return
    }

    if (note.lastSyncBegan || note.dirty) {
      const currentStatus = this.controller.syncStatus
      const isWaitingToSyncLargeNote = currentStatus?.type === 'waiting'
      if (note.lastSyncEnd) {
        const hasStartedNewSync = note.lastSyncBegan && note.lastSyncBegan.getTime() > note.lastSyncEnd.getTime()
        const shouldShowSavedStatus = note.lastSyncBegan && note.lastSyncEnd.getTime() > note.lastSyncBegan.getTime()
        if (hasStartedNewSync) {
          this.controller.showSavingStatus()
        } else if (this.state.noteStatus && shouldShowSavedStatus && !isWaitingToSyncLargeNote) {
          this.controller.showAllChangesSavedStatus()
        }
      } else if (note.lastSyncBegan) {
        this.controller.showSavingStatus()
      }
    }
  }

  /**
   * The elements that scroll the note body itself. Anything else inside the note
   * view that happens to scroll (a wide table, a code block, a popover list) must
   * NOT move the cover banner — its scrollTop has nothing to do with where the
   * reader is in the document.
   */
  private isNoteBodyScroller(element: HTMLElement): boolean {
    return (
      element.id === SuperEditorContentId ||
      element.id === ElementIds.EditorContent ||
      element.id === ElementIds.NoteTextEditor
    )
  }

  /**
   * How much height hiding the banner would hand back. Measured from the live
   * element when there is one; `offsetHeight` is 0 on the frame before layout
   * (and in any environment without one), so fall back to what the banner is
   * configured to be rather than to 0 — a 0 here would switch off the
   * anti-flicker guard in ./heroBannerScroll exactly when it is needed.
   *
   * Standard Red Notes (t111): the stored `heroHeader.height` is only a legal
   * fallback while covers are ENABLED. Turning the feature off preserves the
   * stored cover byte-for-byte (by requirement — there is no migration), so
   * `state.heroHeader` is still non-null and still carries its 100..480px
   * height, but what actually renders in the slot is the one-line hidden-cover
   * notice. Claiming up to 480px for a ~26px strip would arm the anti-flicker
   * guard with the wrong magnitude and keep the notice pinned on notes that
   * ought to scroll it away. A measurement must not claim more than its source
   * establishes.
   */
  private heroBannerHeight(): number {
    const measured = this.heroBannerRef?.current?.offsetHeight ?? 0
    if (measured > 0) {
      return measured
    }
    if (!this.state.coversEnabled) {
      return HERO_AFFORDANCE_HEIGHT
    }
    return this.state.heroHeader?.height ?? HERO_AFFORDANCE_HEIGHT
  }

  onNoteContentScroll = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLElement) || !this.isNoteBodyScroller(target)) {
      return
    }

    const heroBannerVisible = shouldShowHeroBanner({
      scrollTop: target.scrollTop,
      scrollHeight: target.scrollHeight,
      clientHeight: target.clientHeight,
      bannerHeight: this.heroBannerHeight(),
      currentlyVisible: this.state.heroBannerVisible,
    })

    if (heroBannerVisible !== this.state.heroBannerVisible) {
      this.setState({ heroBannerVisible })
    }
  }

  override componentWillUnmount(): void {
    this.headerChrome.dispose()
    this.scrollListenerTarget?.removeEventListener('scroll', this.onNoteContentScroll, true)
    this.scrollListenerTarget = null

    if (this.activeEditorViewer) {
      this.application.componentManager.destroyComponentViewer(this.activeEditorViewer)
      this.activeEditorViewer = undefined
    }

    super.componentWillUnmount()
  }

  override async onAppLaunch() {
    await super.onAppLaunch()
    // This can resolve after the view was torn down (e.g. a transient template
    // note on a smart view, or rapid tab switching), at which point deinit has
    // nulled the controller/application — bail out so we don't touch them.
    if (!isViewActive(this.controller)) {
      return
    }
    this.streamItems()
  }

  override async onAppEvent(eventName: ApplicationEvent) {
    if (this.controller?.dealloced) {
      return
    }

    switch (eventName) {
      case ApplicationEvent.LocalPreferencesChanged:
      case ApplicationEvent.PreferencesChanged:
        void this.reloadPreferences()
        void this.reloadStackComponents()
        break
      case ApplicationEvent.HighLatencySync:
        this.setState({ syncTakingTooLong: true })
        break
      case ApplicationEvent.CompletedFullSync: {
        this.setState({ syncTakingTooLong: false })
        const isInErrorState = this.state.saveError
        /** if we're still dirty, don't change status, a sync is likely upcoming. */
        if (!this.note.dirty && isInErrorState) {
          this.controller.showAllChangesSavedStatus()
        }
        break
      }
      case ApplicationEvent.FailedSync:
        /**
         * Only show error status in editor if the note is dirty.
         * Otherwise, it means the originating sync came from somewhere else
         * and we don't want to display an error here.
         */
        if (this.note.dirty) {
          this.controller.showErrorSyncStatus()
        }
        break
      case ApplicationEvent.LocalDatabaseWriteError:
        this.controller.showErrorSyncStatus({
          type: 'error',
          localFailure: true,
          translation: { message: 'noteSaveLocalIssue', description: 'noteSaveLocalDetail' },
        })
        break
      case ApplicationEvent.UnprotectedSessionBegan: {
        this.setShowProtectedOverlay(false)
        if (this.application.protections.requiresPasscode(this.note)) {
          this.forceUpdate()
          void this.reloadEditorComponent().catch(console.error)
        }
        break
      }
      case ApplicationEvent.UnprotectedSessionExpired: {
        if (this.application.protections.requiresPasscode(this.note)) {
          this.forceUpdate()
          void this.reloadEditorComponent().catch(console.error)
        } else if (this.note.protected) {
          this.hideProtectedNoteIfInactive()
        }
        break
      }
    }
  }

  getSecondsElapsedSinceLastEdit(): number {
    return (Date.now() - this.note.userModifiedDate.getTime()) / 1000
  }

  hideProtectedNoteIfInactive(): void {
    const secondsElapsedSinceLastEdit = this.getSecondsElapsedSinceLastEdit()
    if (secondsElapsedSinceLastEdit >= ProposedSecondsToDeferUILevelSessionExpirationDuringActiveInteraction) {
      this.setShowProtectedOverlay(true)
    } else {
      const secondsUntilTheNextCheck =
        ProposedSecondsToDeferUILevelSessionExpirationDuringActiveInteraction - secondsElapsedSinceLastEdit
      this.startNoteProtectionInactivityTimer(secondsUntilTheNextCheck)
    }
  }

  startNoteProtectionInactivityTimer(timerDurationInSeconds: number): void {
    this.clearNoteProtectionInactivityTimer()
    this.protectionTimeoutId = setTimeout(() => {
      this.hideProtectedNoteIfInactive()
    }, timerDurationInSeconds * 1000)
  }

  clearNoteProtectionInactivityTimer(): void {
    if (this.protectionTimeoutId) {
      clearTimeout(this.protectionTimeoutId)
    }
  }

  authorizeAndDismissProtectedWarning = async () => {
    let showNoteContents = true

    if (this.application.hasProtectionSources()) {
      showNoteContents = await this.application.authorizeNoteAccess(this.note)
    }

    if (!showNoteContents) {
      return
    }

    this.setShowProtectedOverlay(false)
    this.focusTitle()
  }

  streamItems() {
    if (!isViewActive(this.controller)) {
      return
    }
    this.#observers.push(
      this.application.items.streamItems<SNNote>(ContentType.TYPES.Note, async () => {
        if (!this.note) {
          return
        }

        this.setState({
          conflictedNotes: this.application.items.conflictsOf(this.note.uuid) as SNNote[],
        })
      }),
      this.application.items.streamItems(FolderContentType, () => {
        this.forceUpdate()
        void this.reloadEditorComponent().catch(console.error)
      }),
    )
  }

  private createComponentViewer(component: UIFeature<IframeComponentFeatureDescription>) {
    if (!component) {
      throw Error('Cannot create component viewer for undefined component')
    }
    const viewer = this.application.componentManager.createComponentViewer(component, { uuid: this.note.uuid })
    return viewer
  }

  public editorComponentViewerRequestsReload = (viewer: ComponentViewerInterface): void => {
    if (viewer === this.activeEditorViewer) {
      void this.reloadEditorComponent(viewer).catch(console.error)
    }
  }

  debounceReloadEditorComponent() {
    this.reloadEditorComponent().catch(console.error)
  }

  private destroyCurrentEditorComponent() {
    const currentComponentViewer = this.activeEditorViewer
    if (currentComponentViewer) {
      this.activeEditorViewer = undefined
      this.application.componentManager.destroyComponentViewer(currentComponentViewer)
      this.setState({
        editorComponentViewer: undefined,
      })
    }
  }

  async reloadEditorComponent(requestedReload?: ComponentViewerInterface): Promise<void> {
    if (!isViewActive(this.controller)) {
      return
    }
    log(LoggingDomain.NoteView, 'Reload editor component')
    if (this.state.showProtectedWarning || !this.application.isAuthorizedToRenderItem(this.note)) {
      this.destroyCurrentEditorComponent()
      return
    }

    /** Canvas, Base, Sandbox, Calendar, Kanban, and Timeline editors are
     * web-only editors selected via editorIdentifier; they are not iframe/native
     * components, so skip component-viewer resolution. */
    if (
      this.note.editorIdentifier === CanvasEditorIdentifier ||
      this.note.editorIdentifier === BaseEditorIdentifier ||
      this.note.editorIdentifier === JsSandboxEditorIdentifier ||
      this.note.editorIdentifier === WebSandboxEditorIdentifier ||
      this.note.editorIdentifier === CalendarEditorIdentifier ||
      this.note.editorIdentifier === KanbanEditorIdentifier ||
      this.note.editorIdentifier === TimelineEditorIdentifier ||
      this.note.editorIdentifier === FlashcardsEditorIdentifier ||
      this.note.editorIdentifier === MapEditorIdentifier
    ) {
      this.destroyCurrentEditorComponent()
      this.setState({ editorStateDidLoad: true })
      return
    }

    const newUIFeature = this.application.componentManager.editorForNote(this.note)

    /** Component editors cannot interact with template notes so the note must be inserted */
    if (isUIFeatureAnIframeFeature(newUIFeature) && this.controller.isTemplateNote) {
      this.insertingEditorTemplate ??= this.controller.insertTemplatedNote().finally(() => {
        this.insertingEditorTemplate = undefined
      })
    }

    if (this.insertingEditorTemplate) {
      await this.insertingEditorTemplate
      // Selection and access can change while the item is being inserted.
      return this.reloadEditorComponent(requestedReload)
    }

    if (isUIFeatureAnIframeFeature(newUIFeature)) {
      const current = this.activeEditorViewer
      if (
        current &&
        current !== requestedReload &&
        current.componentUniqueIdentifier.value === newUIFeature.uniqueIdentifier.value &&
        current.url === (this.application.componentManager.urlForFeature(newUIFeature) ?? '')
      ) {
        return
      }
      this.destroyCurrentEditorComponent()
      this.activeEditorViewer = this.createComponentViewer(newUIFeature)
      this.setState({
        editorComponentViewer: this.activeEditorViewer,
        editorStateDidLoad: true,
      })
    } else {
      this.destroyCurrentEditorComponent()
      reloadFont(this.state.monospaceFont, this.state.customEditorFont, this.state.ligaturesEnabled)
      this.setState({
        editorStateDidLoad: true,
      })
    }
  }

  hasAvailableExtensions() {
    return this.application.actions.extensionsInContextOfItem(this.note).length > 0
  }

  onTitleEnter: KeyboardEventHandler<HTMLInputElement> = ({ key, currentTarget }) => {
    if (key !== KeyboardKey.Enter) {
      return
    }

    currentTarget.blur()
    this.plainEditorRef?.focus()
  }

  private activeRoomTitle() {
    const uuid = this.note.uuid
    const binding = roomTitle(this.application, uuid)
    return binding?.leaseId && CollaborationSaverRegistry.get(uuid)?.leaseId === binding.leaseId ? binding : undefined
  }

  private isCollaborationTitleReadonly(): boolean {
    const saver = CollaborationSaverRegistry.get(this.note.uuid)
    const status = CollaborationStatusRegistry.getState(this.note.uuid)?.status
    if (status && 'readonly' in status && status.readonly) {
      return true
    }
    const binding = roomTitle(this.application, this.note.uuid)
    if (binding) {
      return (
        !saver ||
        saver.leaseId !== binding.leaseId ||
        (saver.paused && !saver.localEditReady) ||
        !binding.ready() ||
        !binding.editable()
      )
    }
    return !!saver || status?.kind === 'active'
  }

  onTitleChange: ChangeEventHandler<HTMLInputElement> = ({ currentTarget }) => {
    if (this.state.noteLocked || this.state.readonly || this.isCollaborationTitleReadonly()) {
      return
    }
    const binding = this.activeRoomTitle()
    if (binding) {
      this.titleEditedSinceFocus = true
      const title = currentTarget.value
      if (binding.write(title)) {
        this.setState({ editorTitle: title })
      }
      return
    }
    log(LoggingDomain.NoteView, 'Performing save after title change')

    // Uncommitted local changes now exist in the field; a retrieved title must not clobber them.
    this.titleEditedSinceFocus = true

    const title = currentTarget.value

    this.setState({
      editorTitle: title,
    })

    this.controller
      .saveAndAwaitLocalPropagation({
        title: title,
        isUserModified: true,
        dontGeneratePreviews: true,
      })
      .catch(console.error)
  }

  /**
   * Focus THIS note's title input, and never a sibling tile's.
   *
   * Standard Red Notes (t112): this used to be
   * `document.getElementById(ElementIds.NoteTitleEditor)?.focus()`. The tiled editor
   * mounts one NoteView per open note (NoteGroupView keeps every open tab mounted and
   * merely hides the inactive ones), so with two or more notes open that id is
   * duplicated and `getElementById` returns the FIRST one in document order. A new
   * note autofocusing its title, or a protected note being revealed, therefore yanked
   * focus into the first tab's title field — and `onTitleFocus` selects its text, so
   * the next keystroke overwrote a title belonging to a note the user was not even
   * looking at. The read side of the same hazard is handled by `isTitleInputFocused`.
   *
   * A ref is the fix because it is per instance by construction: no DOM query here can
   * be made safe while the id is shared.
   */
  focusTitle() {
    this.titleInputRef.current?.focus()
  }

  /**
   * Standard Red Notes (t99): a retrieved title we declined to display because the user was
   * mid-edit in the field. Held so the adoption can still happen once they are done, rather
   * than being dropped (which would leave the input permanently diverged from the item).
   */
  private pendingRetrievedTitle: string | undefined = undefined

  /**
   * Is THIS note's title input the focused element? Scoped by `data-srn-note-uuid` rather than
   * by `ElementIds.NoteTitleEditor`, because the tiled editor mounts one NoteView per open note
   * and they all render an input carrying that same id — matching on the id alone would treat a
   * sibling tile's focused title as this one's.
   */
  private isTitleInputFocused(): boolean {
    const active = document.activeElement as HTMLElement | null
    return active?.dataset?.srnNoteUuid !== undefined && active.dataset.srnNoteUuid === this.note?.uuid
  }

  /**
   * Has the user typed into the title field since they entered it? This, not a value comparison,
   * is the "uncommitted local changes" half of the predicate.
   *
   * A comparison cannot work here: by the time this observer runs, NoteViewController.streamItems
   * has ALREADY advanced `this.item` to the incoming note, so `this.note.title` equals the
   * retrieved title and the pre-change value is gone. Comparing `state.editorTitle` against the
   * incoming title instead would report "dirty" for every retrieved change that actually differs
   * — which is every one worth adopting — so the field would never accept a remote edit while
   * merely focused.
   */
  private titleEditedSinceFocus = false

  private shouldDeferRetrievedTitle(): boolean {
    // Focused but untouched: there is nothing of the user's to lose, so adopt normally.
    return this.isTitleInputFocused() && this.titleEditedSinceFocus
  }

  onTitleFocus = (event: FocusEvent<HTMLInputElement>) => {
    this.headerChrome.focus()
    this.titleEditedSinceFocus = false
    event.target.select()
  }

  /**
   * Apply a deferred remote title once the user is no longer editing the field.
   *
   * Waits for `hasPendingLocalSave` to clear because the editor save is debounced (~700ms)
   * before the item is mutated: adopting `note.title` while the user's own keystrokes are still
   * in flight would show the PREVIOUS value and throw away what they just typed. Leaving the
   * deferral in place is safe — that pending save propagates locally, which emits an inner
   * change, which calls back here with the item finally authoritative. If the user's edit landed
   * last it simply wins, which is the correct outcome for a title they were actively editing.
   */
  private reconcileDeferredRemoteTitle(): void {
    if (this.pendingRetrievedTitle === undefined) {
      return
    }
    const sharedTitle = this.activeRoomTitle()?.read()
    if (this.isTitleInputFocused() || (sharedTitle === undefined && this.controller.hasPendingLocalSave)) {
      return
    }

    this.pendingRetrievedTitle = undefined
    this.titleEditedSinceFocus = false

    const authoritativeTitle = sharedTitle ?? this.note?.title
    if (authoritativeTitle !== undefined && authoritativeTitle !== this.state.editorTitle) {
      this.setState({ editorTitle: authoritativeTitle })
    }
  }

  onTitleBlur = () => {
    this.reconcileDeferredRemoteTitle()
  }

  setShowProtectedOverlay(show: boolean) {
    this.application.notesController.setShowProtectedWarning(show)
  }

  async deleteNote(permanently: boolean) {
    const { application, controller, note } = this
    if (controller.isTemplateNote) {
      alertDialog({ text: () => i18n.t('notes:trashActionDraft') }).catch(console.error)
      return
    }

    if (note.locked) {
      alertDialog({ text: () => i18n.t('notes:trashActionLockedOne') }).catch(console.error)
      return
    }

    const name = escapeHtmlString(note.title)
    const text = name
      ? () => i18n.t(permanently ? 'notes:trashActionDeleteNamed' : 'notes:trashActionMoveNamed', { name })
      : () => i18n.t(permanently ? 'notes:trashActionDeleteOne' : 'notes:trashActionMoveOne')
    const confirmed = await confirmDialog({ text, confirmButtonStyle: 'danger' })
    if (!confirmed || this.application !== application || this.controller !== controller) {
      return
    }

    // The editor can move to a different note while the confirmation is open.
    const current = this.note
    if (current?.uuid !== note.uuid || current.locked) {
      return
    }
    if (permanently) {
      this.performNoteDeletion(current)
    } else {
      controller
        .saveAndAwaitLocalPropagation({
          title: this.state.editorTitle,
          bypassDebouncer: true,
          dontGeneratePreviews: true,
          isUserModified: true,
          customMutate: (mutator) => {
            mutator.trashed = true
          },
        })
        .catch(console.error)
    }
  }

  performNoteDeletion(note: SNNote) {
    this.application.mutator
      .deleteItem(note)
      .then(() => this.application.sync.sync())
      .catch(console.error)
  }

  onPanelResizeFinish = async (width: number, left: number, isMaxWidth: boolean) => {
    if (isMaxWidth) {
      await this.application.setPreference(PrefKey.EditorWidth, null)
    } else {
      if (width !== undefined && width !== null) {
        await this.application.setPreference(PrefKey.EditorWidth, width)
      }
    }
    if (left !== undefined && left !== null) {
      await this.application.setPreference(PrefKey.EditorLeft, left)
    }
    this.application.sync.sync().catch(console.error)
  }

  async reloadSpellcheck() {
    const spellcheck = this.application.notesController.getSpellcheckStateForNote(this.note)
    if (spellcheck !== this.state.spellcheck) {
      reloadFont(this.state.monospaceFont, this.state.customEditorFont, this.state.ligaturesEnabled)
      this.setState({ spellcheck })
    }
  }

  reloadLineWidth() {
    if (!isViewActive(this.controller)) {
      return
    }
    const editorLineWidth = this.application.notesController.getEditorWidthForNote(this.note)

    if (editorLineWidth !== this.state.editorLineWidth) {
      this.setState({ editorLineWidth })
    }
  }

  reloadAppearanceColors(note: SNNote) {
    const customBackgroundColor = getNoteCustomBackgroundColor(note)
    const customTextColor = getNoteCustomTextColor(note)

    if (customBackgroundColor !== this.state.customBackgroundColor || customTextColor !== this.state.customTextColor) {
      this.setState({
        customBackgroundColor,
        customTextColor,
      })
    }
  }

  /**
   * Standard Red Notes: keep the cover banner reactive. Re-reads the note's
   * hero-header appData and updates state only when it changed (a new/removed
   * cover or an adjusted height/focal point), so setting a cover updates live.
   */
  reloadHeroHeader(note: SNNote) {
    const heroHeader = getNoteHeroHeader(note)
    const prev = this.state.heroHeader
    const changed =
      (prev === null) !== (heroHeader === null) ||
      prev?.imageDataUrl !== heroHeader?.imageDataUrl ||
      prev?.height !== heroHeader?.height ||
      prev?.focalY !== heroHeader?.focalY
    if (changed) {
      this.setState({ heroHeader })
    }
  }

  showHeroError = (message: () => string) => {
    addLocalizedToast({ type: ToastType.Error }, () => ({ message: message() }))
  }

  /**
   * Standard Red Notes (t111): the hidden-cover notice's one-click route out.
   * Writes the synced preference; the resulting PreferencesChanged event flows
   * back through `reloadPreferences` and repaints the slot as a real banner.
   */
  enableNoteCovers = () => {
    writeNoteCoversEnabled(this.application, true).catch(console.error)
  }

  async reloadPreferences() {
    if (!isViewActive(this.controller)) {
      return
    }
    log(LoggingDomain.NoteView, 'Reload preferences')
    const monospaceFont = this.application.preferences.getLocalValue(
      LocalPrefKey.EditorMonospaceEnabled,
      PrefDefaults[LocalPrefKey.EditorMonospaceEnabled],
    )

    const ligaturesEnabled = this.application.preferences.getLocalValue(
      LocalPrefKey.EditorLigaturesEnabled,
      LocalPrefDefaults[LocalPrefKey.EditorLigaturesEnabled],
    )

    const customEditorFont = this.application.getPreference(
      PrefKey.EditorFontFamily,
      PrefDefaults[PrefKey.EditorFontFamily],
    )

    // Standard Red Notes: resolve + apply the active typography profile. Read
    // here (alongside the font) so it re-applies on every PreferencesChanged —
    // i.e. whenever the active profile or a profile's contents change.
    const typographyProfiles = this.application.getPreference(
      PrefKey.TypographyProfiles,
      PrefDefaults[PrefKey.TypographyProfiles],
    )
    const activeTypographyProfileId = this.application.getPreference(
      PrefKey.ActiveTypographyProfileId,
      PrefDefaults[PrefKey.ActiveTypographyProfileId],
    )

    const updateSavingIndicator = this.application.getPreference(
      PrefKey.UpdateSavingStatusIndicator,
      PrefDefaults[PrefKey.UpdateSavingStatusIndicator],
    )

    const paneGestureEnabled = this.application.getPreference(
      PrefKey.PaneGesturesEnabled,
      PrefDefaults[PrefKey.PaneGesturesEnabled],
    )

    // Standard Red Notes (t111): the covers feature gate. Read here so that
    // toggling it anywhere — Preferences, or the hidden-cover notice's
    // [Show covers] — repaints this note's banner slot straight away.
    const coversEnabled = readNoteCoversEnabled(this.application)

    await this.reloadSpellcheck()

    this.reloadLineWidth()

    this.setState({
      monospaceFont,
      ligaturesEnabled,
      customEditorFont,
      updateSavingIndicator,
      paneGestureEnabled,
      coversEnabled,
    })

    reloadFont(monospaceFont, customEditorFont, ligaturesEnabled)
    reloadTypographyProfile(typographyProfiles, activeTypographyProfileId)
  }

  async reloadStackComponents() {
    log(LoggingDomain.NoteView, 'Reload stack components')
    const enabledComponents = sortAlphabetically(
      this.application.componentManager
        .thirdPartyComponentsForArea(ComponentArea.EditorStack)
        .filter((component) => this.application.componentManager.isComponentActive(component)),
    )

    const needsNewViewer = enabledComponents.filter((component) => {
      const hasExistingViewer = this.state.stackComponentViewers.find(
        (viewer) => viewer.componentUniqueIdentifier.value === component.uuid,
      )
      return !hasExistingViewer
    })

    const needsDestroyViewer = this.state.stackComponentViewers.filter((viewer) => {
      const viewerComponentExistsInEnabledComponents = enabledComponents.find((component) => {
        return component.uuid === viewer.componentUniqueIdentifier.value
      })
      return !viewerComponentExistsInEnabledComponents
    })

    const newViewers: ComponentViewerInterface[] = []
    for (const component of needsNewViewer) {
      newViewers.push(
        this.application.componentManager.createComponentViewer(
          new UIFeature<IframeComponentFeatureDescription>(component),
          {
            uuid: this.note.uuid,
          },
        ),
      )
    }

    for (const viewer of needsDestroyViewer) {
      this.application.componentManager.destroyComponentViewer(viewer)
    }
    this.setState({
      availableStackComponents: enabledComponents,
      stackComponentViewers: newViewers,
    })
  }

  stackComponentExpanded = (component: ComponentInterface): boolean => {
    return !!this.state.stackComponentViewers.find(
      (viewer) => viewer.componentUniqueIdentifier.value === component.uuid,
    )
  }

  toggleStackComponent = async (component: ComponentInterface) => {
    if (!component.isExplicitlyEnabledForItem(this.note.uuid)) {
      await this.application.mutator.runTransactionalMutation(
        transactionForAssociateComponentWithCurrentNote(component, this.note),
      )
    } else {
      await this.application.mutator.runTransactionalMutation(
        transactionForDisassociateComponentWithCurrentNote(component, this.note),
      )
    }
    this.application.sync.sync().catch(console.error)
  }

  registerKeyboardShortcuts() {
    const moveNoteToTrash = () => {
      this.deleteNote(this.note.trashed).catch(console.error)
    }

    this.#observers.push(
      this.application.keyboardService.addCommandHandler({
        command: DELETE_NOTE_KEYBOARD_COMMAND,
        notTags: ['INPUT', 'TEXTAREA'],
        notElementIds: [SuperEditorContentId],
        onKeyDown: moveNoteToTrash,
      }),
    )

    // Standard Red Notes: Ctrl/Cmd+M bookmarks the current spot. We register the
    // binding ourselves (primary modifier + 'm'), preventDefault so the browser's
    // default Ctrl+M does not fire, and add a handler. Works while focused in the
    // editor (we do NOT exclude INPUT/TEXTAREA so plaintext capture can read the
    // textarea selection).
    this.application.keyboardService.registerShortcut({
      command: BOOKMARK_SPOT_COMMAND,
      key: 'm',
      modifiers: [getPrimaryModifier(this.application.platform) as KeyboardModifier],
      preventDefault: true,
    })
    this.#observers.push(
      this.application.keyboardService.addCommandHandler({
        command: BOOKMARK_SPOT_COMMAND,
        onKeyDown: (event) => {
          event.preventDefault?.()
          this.bookmarkCurrentSpot().catch(console.error)
          return true
        },
      }),
    )
  }

  /**
   * Standard Red Notes: capture the current spot in the active note as a bookmark
   * and persist it to the note's appData (via NotesController). Reachable from the
   * Ctrl/Cmd+M shortcut, the note-options menu, and (for Super) the Insert "/" menu.
   *
   *  - Super note: pre-generate a bookmark id, dispatch a DOM event the Super
   *    BookmarkPlugin listens for to insert an inline anchor node carrying that id.
   *    The anchor is part of the document and moves with edits (robust).
   *  - Plain note: read the textarea caret offset + a surrounding snippet so the
   *    spot can be re-located if the offset drifts (best-effort; plaintext offsets
   *    can drift on edits — the snippet mitigates this).
   *  - Both store a coarse scrollTop fallback.
   */
  bookmarkCurrentSpot = async (): Promise<void> => {
    if (!this.note || this.note.locked) {
      return
    }

    const bookmarkId = generateBookmarkId()
    const defaultLabel = i18n.t('settings:bookmarkAggregateDefaultLabel', {
      title: this.note.title?.trim() || i18n.t('settings:recentNotesUntitled'),
    })
    let anchor: BookmarkAnchor | undefined

    /**
     * Standard Red Notes (t112): every lookup below is scoped to THIS tile.
     *
     * The tiled editor mounts one NoteView per open note, so `#super-editor`,
     * `#super-editor-content` and `#note-text-editor` each exist once per open note and
     * `document.getElementById` answers whichever is first in the document. This is a
     * WRITE path, which makes that far worse than the focus theft of the same shape: the
     * insertion event below was dispatched at the FIRST tile's Super editor, putting an
     * inline anchor node into a document belonging to a note the user was not editing,
     * while the anchor stored against THIS note was measured from that other note's
     * scroll position and caret. Silent corruption at one end and a wrong anchor at the
     * other, from a shortcut (Ctrl/Cmd+M) the user pressed deliberately.
     *
     * The `document` fallback is unreachable from the UI (every route into this method
     * comes from the rendered tree, so the root ref is set) and only preserves the old
     * behaviour for a caller that has not rendered yet.
     */
    const tile: ParentNode = this.noteViewElementRef.current ?? document

    if (this.note.noteType === NoteType.Super) {
      const superEl = tile.querySelector<HTMLElement>(`#${ElementIds.SuperEditor}`)
      const contentEl = tile.querySelector<HTMLElement>(`#${SuperEditorContentId}`)
      anchor = {
        kind: 'super',
        bookmarkId,
        scrollTop: contentEl?.scrollTop,
      }
      // Drive the inline-anchor insertion through the Super plugin.
      superEl?.dispatchEvent(new CustomEvent(BOOKMARK_INSERT_DOM_EVENT, { detail: { bookmarkId }, bubbles: false }))
    } else {
      const textarea = tile.querySelector<HTMLTextAreaElement>(`#${ElementIds.NoteTextEditor}`)
      const text = this.note.text ?? ''
      const offset = textarea?.selectionStart ?? 0
      anchor = capturePlainAnchor(text, offset, textarea?.scrollTop)
    }

    if (!anchor) {
      return
    }

    const bookmark: Bookmark = {
      id: bookmarkId,
      label: defaultLabel,
      icon: DEFAULT_BOOKMARK_ICON,
      anchor,
      createdAt: new Date().toISOString(),
    }

    await this.application.notesController.upsertNoteBookmark(this.note, bookmark)
    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('settings:bookmarkAggregateCaptured'),
    }))
  }

  ensureNoteIsInsertedBeforeUIAction = async () => {
    if (this.controller.isTemplateNote) {
      await this.controller.insertTemplatedNote()
    }
  }

  onEditorFocus = () => {
    this.setState({ editorFocused: true })
    if (readEditorView(this.note, this.application).compactTitle) {
      this.headerChrome.release()
    }
  }

  private headerChrome = new WritingChromeController((stage) =>
    this.setState({ headerCompact: stage !== 'full', headerDensity: stage }),
  )

  private onNoteBodyInteraction = (event: FocusEvent | import('react').FormEvent) => {
    if (
      this.editorContentRef.current?.contains(event.target as Node) &&
      readEditorView(this.note, this.application).compactTitle
    ) {
      this.headerChrome.release()
    }
  }

  onEditorBlur = (event: FocusEvent) => {
    if (event.relatedTarget?.id === ElementIds.NoteOptionsButton) {
      return
    }
    this.setState({ editorFocused: false })
  }

  triggerSyncOnAction = () => {
    if (!this.controller) {
      // component might've already unmounted
      return
    }
    this.controller.syncNow()
  }

  override render() {
    if (this.controller.dealloced) {
      return null
    }

    if (this.state.showProtectedWarning || !this.application.isAuthorizedToRenderItem(this.note)) {
      const requiresAppPasscode = this.application.protections.requiresPasscode(this.note)
      return (
        <ProtectedItemOverlay
          showAccountMenu={() => this.application.showAccountMenu()}
          hasProtectionSources={this.application.hasProtectionSources()}
          onViewItem={this.authorizeAndDismissProtectedWarning}
          itemType={'note'}
          requiresAppPasscode={requiresAppPasscode}
          hasAppPasscode={!requiresAppPasscode || this.application.hasPasscode()}
          openSecurity={() => this.application.openPreferences('security')}
        />
      )
    }

    const noteUuid = this.note.uuid
    const compactHeader = this.state.headerCompact && readEditorView(this.note, this.application).compactTitle
    const renderHeaderOptions = isMobileScreen() ? !this.state.editorFocused && !compactHeader : true

    const editorMode =
      this.note.editorIdentifier === CanvasEditorIdentifier
        ? 'canvas'
        : this.note.editorIdentifier === BaseEditorIdentifier
          ? 'base'
          : this.note.editorIdentifier === JsSandboxEditorIdentifier ||
              this.note.editorIdentifier === WebSandboxEditorIdentifier
            ? 'sandbox'
            : this.note.editorIdentifier === CalendarEditorIdentifier
              ? 'calendar'
              : this.note.editorIdentifier === KanbanEditorIdentifier
                ? 'kanban'
                : this.note.editorIdentifier === TimelineEditorIdentifier
                  ? 'timeline'
                  : this.note.editorIdentifier === FlashcardsEditorIdentifier
                    ? 'flashcards'
                    : this.note.editorIdentifier === MapEditorIdentifier
                      ? 'map'
                      : this.note.noteType === NoteType.Super
                        ? 'super'
                        : this.state.editorStateDidLoad && !this.state.editorComponentViewer
                          ? 'plain'
                          : this.state.editorComponentViewer
                            ? 'component'
                            : 'plain'

    const shouldShowConflictsButton = this.state.conflictedNotes.length > 0 && !this.state.readonly

    return (
      <NoteRegion
        className="section editor sn-component h-full md:max-h-full"
        ref={this.noteViewElementRef}
        // Standard Red Notes (t112): marks this tile's whole subtree as belonging to one
        // open note. The tiled editor mounts one of these per open note, so the editor
        // ids inside it (#note-title-editor, #note-text-editor, #super-editor-content,
        // #editor-content) are duplicated across tiles: a DOM consumer that needs a
        // specific note must narrow to one tile first or it will mix two notes together.
        // ./Print/PrintNote.ts does exactly that.
        data-srn-note-view={this.note.uuid}
        onFocusCapture={this.onNoteBodyInteraction}
        onInputCapture={this.onNoteBodyInteraction}
      >
        {this.note && (
          <NoteViewFileDropTarget
            note={this.note}
            linkingController={this.application.linkingController}
            filesController={this.application.filesController}
            noteViewElement={this.noteViewElementRef.current}
          />
        )}

        {this.state.readonly && (
          <div className="bg-warning-faded text-accessory-tint-3 flex items-center px-3.5 py-2 text-sm">
            <Icon type="pencil-off" className="mr-3" />
            <Translation ns="editor">{(t) => t('noteEditorNoWriteAccess')}</Translation>
          </div>
        )}

        {this.state.noteLocked && (
          <EditingDisabledBanner
            onClick={() => this.application.notesController.setLockSelectedNotes(!this.state.noteLocked)}
            noteLocked={this.state.noteLocked}
          />
        )}

        {/* The cover banner is a decoration, not a control: it only occupies the
            writing area while the reader is at the absolute top of the document,
            and is unmounted (so the space is genuinely returned) the moment they
            scroll. The locked / readonly warnings above are deliberately NOT
            treated this way — a warning must not scroll out of existence. The
            hidden-cover notice (t111) IS treated this way, because it too is a
            disclosure about a decoration rather than a warning.

            The slot exists at all only when there is something to put in it:
            with covers ON, a cover or an editable note that could be given one;
            with covers OFF, only a note that already HAS a cover, which must say
            so rather than lose it silently. Covers off + no cover renders
            nothing at all — no wrapper, no empty box, no trace of a feature the
            user has not enabled. */}
        {this.note &&
          this.state.heroBannerVisible &&
          (this.state.coversEnabled
            ? this.state.heroHeader || !(this.state.noteLocked || this.state.readonly)
            : !!this.state.heroHeader) && (
            <div ref={this.heroBannerRef} data-note-hero-banner="">
              <HeroHeaderBanner
                note={this.note}
                hero={this.state.heroHeader}
                notesController={this.application.notesController}
                filesController={this.application.filesController}
                coversEnabled={this.state.coversEnabled}
                disabled={this.state.noteLocked || !!this.state.readonly}
                onError={this.showHeroError}
                onShowCovers={this.enableNoteCovers}
              />
            </div>
          )}

        {this.note && (
          <div
            id="editor-title-bar"
            data-note-header-compact={compactHeader ? 'true' : undefined}
            data-note-header-density={compactHeader ? this.state.headerDensity : 'full'}
            onMouseEnter={this.headerChrome.hoverStart}
            onMouseLeave={this.headerChrome.hoverEnd}
            onFocusCapture={this.headerChrome.focus}
            onBlurCapture={(event) => {
              if (
                !event.currentTarget.contains(event.relatedTarget as Node) &&
                readEditorView(this.note, this.application).compactTitle
              ) {
                this.headerChrome.release()
              }
            }}
            // No `pt-*` here: `.content-title-bar` in _editor.scss is unlayered and
            // Tailwind v4 utilities are not, so the SCSS padding wins regardless of
            // specificity. A utility here would read as setting the top padding and
            // would do nothing. Change the density in _editor.scss.
            className="content-title-bar section-title-bar z-editor-title-bar bg-default w-full"
            style={{ backgroundColor: this.state.customBackgroundColor, color: this.state.customTextColor }}
          >
            <div
              className={classNames(
                'note-title-row mb-2 flex min-w-0 justify-between md:mb-0 md:flex-nowrap md:gap-4 xl:items-center',
                shouldShowConflictsButton ? 'items-center' : 'items-start',
                !renderHeaderOptions ? 'flex-nowrap gap-4' : 'flex-wrap gap-2',
              )}
            >
              <div className={classNames(this.state.noteLocked && 'locked', 'flex min-w-0 flex-grow items-center')}>
                <MobileItemsListButton />
                <div className="title min-w-0 flex-grow overflow-hidden">
                  {/**
                   * `id` is shared by every mounted tile's title input (see ElementIDs.ts);
                   * `data-srn-note-uuid` is what identifies THIS note's field, and
                   * `titleInputRef` is what reaches it from this instance. Nothing may go
                   * back to resolving this input by its id.
                   */}
                  <Translation ns="tooltips">
                    {(t) => (
                      <input
                        ref={this.titleInputRef}
                        className="input text-lg"
                        dir="auto"
                        data-srn-note-uuid={noteUuid}
                        disabled={this.state.noteLocked || this.state.readonly || this.state.collaborationTitleReadonly}
                        title={
                          this.state.collaborationTitleReadonly
                            ? t('sharing:collabSessionReadonlySummary')
                            : this.state.headerCompact
                              ? this.state.editorTitle
                              : undefined
                        }
                        id={ElementIds.NoteTitleEditor}
                        onChange={this.onTitleChange}
                        onFocus={this.onTitleFocus}
                        onBlur={this.onTitleBlur}
                        onKeyUp={this.onTitleEnter}
                        spellCheck={false}
                        value={this.state.editorTitle}
                        autoComplete="off"
                        style={
                          this.state.customTextColor
                            ? { backgroundColor: 'transparent', color: this.state.customTextColor }
                            : undefined
                        }
                      />
                    )}
                  </Translation>
                </div>
                <NoteStatusCluster
                  note={this.note}
                  controller={this.controller}
                  status={this.state.noteStatus}
                  syncTakingTooLong={this.state.syncTakingTooLong}
                  updateSavingIndicator={this.state.updateSavingIndicator}
                />
              </div>
              {shouldShowConflictsButton && (
                <Translation ns="settings">
                  {(t) => (
                    <Button
                      id={ElementIds.ConflictResolutionButton}
                      className="flex items-center"
                      primary
                      colorStyle="warning"
                      small
                      title={t('conflictOpenTabHint')}
                      onClick={(event) =>
                        this.application.paneController.openConflictTab(this.note.uuid, this.note.title, {
                          background: event.ctrlKey || event.metaKey,
                        })
                      }
                      onMouseDown={(event) => {
                        // Suppress the middle-click autoscroll affordance.
                        if (event.button === 1) {
                          event.preventDefault()
                        }
                      }}
                      onAuxClick={(event) => {
                        if (event.button === 1) {
                          event.preventDefault()
                          this.application.paneController.openConflictTab(this.note.uuid, this.note.title, {
                            background: true,
                          })
                        }
                      }}
                    >
                      <Icon type="merge" size="small" className="mr-2" />
                      {t('conflictCount', { count: this.state.conflictedNotes.length })}
                    </Button>
                  )}
                </Translation>
              )}
              <div className="note-view-options-buttons flex items-center gap-3">
                {renderHeaderOptions && (
                  <NoteAttachmentsList
                    note={this.note}
                    filesController={this.application.filesController}
                    readonly={!!this.state.readonly}
                  />
                )}
                {!this.state.readonly && renderHeaderOptions && (
                  <>
                    <LinkedItemsButton
                      linkingController={this.application.linkingController}
                      onClick={this.triggerSyncOnAction}
                      onClickPreprocessing={this.ensureNoteIsInsertedBeforeUIAction}
                    />
                    <ChangeEditorButton
                      noteViewController={this.controller}
                      onClick={this.triggerSyncOnAction}
                      onClickPreprocessing={this.ensureNoteIsInsertedBeforeUIAction}
                    />
                    <PinNoteButton
                      notesController={this.application.notesController}
                      onClickPreprocessing={this.ensureNoteIsInsertedBeforeUIAction}
                    />
                    <DictationButton />
                  </>
                )}
                <NotesOptionsPanel
                  notesController={this.application.notesController}
                  onClick={this.triggerSyncOnAction}
                  onClickPreprocessing={this.ensureNoteIsInsertedBeforeUIAction}
                  onButtonBlur={() => {
                    this.setState({
                      editorFocused: false,
                    })
                  }}
                />
              </div>
            </div>
            <div className="mt-2.5 mb-1 md:hidden" data-note-title-details="">
              <CollaborationInfoHUD item={this.note} />
            </div>
            <div className="hidden md:block" data-note-title-details="">
              <LinkedItemBubblesContainer
                item={this.note}
                linkingController={this.application.linkingController}
                readonly={this.state.readonly}
              />
            </div>
          </div>
        )}

        {this.state.editorStateDidLoad &&
          !this.controller.isTemplateNote &&
          this.application.clientSyncDiagnostics?.startupTimings && (
            <StartupEditorObserver
              timings={this.application.clientSyncDiagnostics.startupTimings}
              container={this.editorContentRef}
              mode={editorMode}
              writable={!this.state.noteLocked && !this.state.readonly}
            />
          )}
        <EditorContentWithSafeAreaPadding editorLineWidth={this.state.editorLineWidth} ref={this.editorContentRef}>
          {editorMode === 'component' && this.state.editorComponentViewer && (
            <div className="component-view relative flex-grow">
              {this.state.paneGestureEnabled && <div className="absolute top-0 left-0 h-full w-[20px] md:hidden" />}
              <IframeFeatureView
                key={this.state.editorComponentViewer.identifier}
                componentViewer={this.state.editorComponentViewer}
                noteController={this.controller}
                onLoad={this.onEditorComponentLoad}
                requestReload={this.editorComponentViewerRequestsReload}
                readonly={this.state.readonly}
              />
            </div>
          )}

          {editorMode === 'plain' && (
            <PlainEditor
              application={this.application}
              spellcheck={this.state.spellcheck}
              ref={this.setPlainEditorRef}
              controller={this.controller}
              locked={this.state.noteLocked || !!this.state.readonly}
              onFocus={this.onEditorFocus}
              onBlur={this.onEditorBlur}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'canvas' && (
            <CanvasEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'base' && (
            <BaseEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'sandbox' && (
            <SandboxEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              mode={sandboxModeForIdentifier(this.note.editorIdentifier)}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'calendar' && (
            <CalendarEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'kanban' && (
            <KanbanEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'timeline' && (
            <TimelineEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'flashcards' && (
            <FlashcardsEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'map' && (
            <MapEditor
              key={this.note.uuid}
              application={this.application}
              controller={this.controller}
              readonly={this.state.readonly}
              customBackgroundColor={this.state.customBackgroundColor}
              customTextColor={this.state.customTextColor}
            />
          )}

          {editorMode === 'super' && (
            <div
              className={classNames('blocks-editor w-full flex-grow overflow-hidden')}
              style={{ backgroundColor: this.state.customBackgroundColor, color: this.state.customTextColor }}
            >
              <ComponentErrorBoundary region="editor">
                <Suspense fallback={<EditorLoadingPlaceholder redNote />}>
                  <SuperEditor
                    key={this.note.uuid}
                    application={this.application}
                    linkingController={this.application.linkingController}
                    filesController={this.application.filesController}
                    spellcheck={this.state.spellcheck}
                    controller={this.controller}
                    readonly={this.state.readonly}
                    onFocus={this.onEditorFocus}
                    onBlur={this.onEditorBlur}
                    customBackgroundColor={this.state.customBackgroundColor}
                    customTextColor={this.state.customTextColor}
                  />
                </Suspense>
              </ComponentErrorBoundary>
            </div>
          )}
        </EditorContentWithSafeAreaPadding>

        <div id="editor-pane-component-stack">
          {this.state.availableStackComponents.length > 0 && (
            <div
              id="component-stack-menu-bar"
              className="border-border bg-contrast text-text flex h-6 w-full items-center justify-between border-t border-solid px-2 py-0"
            >
              <div className="flex h-full">
                {this.state.availableStackComponents.map((component) => {
                  const active = this.application.componentManager.isComponentActive(component)
                  return (
                    <div
                      key={component.uuid}
                      onClick={() => {
                        this.toggleStackComponent(component).catch(console.error)
                      }}
                      className="flex flex-grow cursor-pointer items-center justify-center [&:not(:first-child)]:ml-3"
                    >
                      <div className="flex h-full items-center [&:not(:first-child)]:ml-2">
                        {this.stackComponentExpanded(component) && active && <IndicatorCircle style="info" />}
                        {!this.stackComponentExpanded(component) && <IndicatorCircle style="neutral" />}
                      </div>
                      <div className="flex h-full items-center [&:not(:first-child)]:ml-2">
                        <div className="text-xs font-bold whitespace-nowrap">{component.name}</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="sn-component">
            {this.state.stackComponentViewers.map((viewer) => {
              return (
                <div className="component-view component-stack-item" key={viewer.identifier}>
                  <IframeFeatureView key={viewer.identifier} componentViewer={viewer} />
                </div>
              )
            })}
          </div>
        </div>
      </NoteRegion>
    )
  }
}

export default NoteView
