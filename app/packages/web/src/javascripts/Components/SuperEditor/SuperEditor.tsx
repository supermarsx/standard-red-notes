import { WebApplication } from '@/Application/WebApplication'
import { getMcpChanges } from '@/Assistant/assistantChangeLedger'
import { getAssistantSuperNoteLiveBridge } from '@/Assistant/assistantSuperNoteLiveBridge'
import {
  AppDataField,
  ApplicationEvent,
  isLitePayload,
  isPayloadSourceRetrieved,
  NativeFeatureIdentifier,
  FeatureStatus,
  EditorLineHeightValues,
  WebAppEvent,
  LocalPrefKey,
  MutationType,
  NoteContent,
  NoteMutator,
  SNNote,
} from '@standardrednotes/snjs'
import { compareNoteConflictContent, PayloadEmitSource } from '@standardrednotes/models'
import { persistedJsonValuesEqual } from '@standardrednotes/utils'
import {
  CSSProperties,
  FocusEvent,
  FunctionComponent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { BlocksEditor } from './BlocksEditor'
import { BlocksEditorComposer } from './BlocksEditorComposer'
import { EditorControlsProvider } from './EditorControlsContext'
import { ItemSelectionPlugin } from './Plugins/ItemSelectionPlugin/ItemSelectionPlugin'
import FilePlugin from './Plugins/EncryptedFilePlugin/FilePlugin'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import { LinkingController } from '@/Controllers/LinkingController'
import LinkingControllerProvider from '../../Controllers/LinkingControllerProvider'
import ItemBubblePlugin from './Plugins/ItemBubblePlugin/ItemBubblePlugin'
import { EditorReferenceChanges, NodeObserverPlugin } from './Plugins/NodeObserverPlugin/NodeObserverPlugin'
import { FilesController } from '@/Controllers/FilesController'
import FilesControllerProvider from '@/Controllers/FilesControllerProvider'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import {
  ChangeContentCallbackPlugin,
  ChangeEditorFunction,
  registerLatestChangeEditorFunction,
} from './Plugins/ChangeContentCallback/ChangeContentCallback'
import { SUPER_SHOW_MARKDOWN_PREVIEW, getPrimaryModifier } from '@standardrednotes/ui-services'
import { SuperNoteMarkdownPreview } from './SuperNoteMarkdownPreview'
import GetMarkdownPlugin, { GetMarkdownPluginInterface } from './Plugins/GetMarkdownPlugin/GetMarkdownPlugin'
import { useResponsiveEditorFontSize } from '@/Utils/getPlaintextFontSize'
import ReadonlyPlugin from './Plugins/ReadonlyPlugin/ReadonlyPlugin'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import AutoFocusPlugin from './Plugins/AutoFocusPlugin'
import { useLocalPreference } from '@/Hooks/usePreference'
import BlockPickerMenuPlugin from './Plugins/BlockPickerPlugin/BlockPickerPlugin'
import { EditorEventSource } from '@/Types/EditorEventSource'
import { ElementIds } from '@/Constants/ElementIDs'
import { NoteFromSelectionPlugin } from './Plugins/NoteFromSelectionPlugin'
import { useCollaborationRoomAccess } from './Collaboration/useCollaborationRoomAccess'
import { COLLABORATION_WAITING_FOR_SAVER } from './Collaboration/CollaborationAvailability'
import { CollaborationRoomStatus, CollaborationStatusRegistry } from './Collaboration/CollaborationStatusRegistry'
import { flushChecklistMutationDurability } from './Checklist/ChecklistMutationBridge'
import { createChecklistTodoId } from './Lexical/Nodes/ChecklistItemNode'
import { isInteractiveChecklistEditorOwner } from './Checklist/ChecklistOwnerMode'
import { collaboratorColor } from './Collaboration/collaboratorColor'
import {
  CollaborativeDocumentRegistry,
  captureDocumentRevisionForSave,
} from './Collaboration/CollaborativeDocumentRegistry'
import { roomTitle } from './Collaboration/CollaborationTitle'
import { CollaborationSaverRegistry } from './Collaboration/CollaborationSaverElection'
import { readCollaborationRevisionStamp } from './Collaboration/CollaborationRevisionStamp'
import {
  matchesNoteEncryptionIdentity,
  resolveCollaborationKeySource,
  resolveNoteEncryptionIdentity,
} from './Collaboration/CollaborationKeyDerivation'
import {
  authorizedRetrievedEditorSurfaceNote,
  applyRetrievedEditorContent,
  bindRetrievedReconciliationLifetime,
  buildRetrievedEditorFallbackContent,
  commitRetrievedEditorSurfaceForLifetime,
  flushAuthorizedRetrievedEditorSurfaceBeforeTransition,
  freshMcpChange,
  observeAssistantChange,
  ownsRetrievedEditorBody,
  reconcileRetrievedNoteContent,
  persistAndVerifyRetrievedPayloadPair,
  persistedPayloadEnvelopesEqual,
  RetrievedEditorSurfaceState,
  RetrievedEditorUpdateToken,
  RetrievedReconciliationLifetime,
  retrievedEditorComposerLifetimeKey,
  scheduleRetrievedSyncAfterPreservation,
  serializeRetrievedConflictPreservation,
} from './Collaboration/RetrievedNoteReconciliation'
import { retrievedNoteBodiesEqual } from './Collaboration/RetrievedNoteBody'

export const SuperNotePreviewCharLimit = 160

/**
 * How long a retrieved revision that the live document does not yet contain is given to be
 * merged through the relay before it is kept as a conflicted copy. Its author is, in the
 * ordinary case, reconnecting: the stored revision arrives first and the operations behind it a
 * moment later. Long enough for a rejoin (authorize, reserve, join, state exchange), short enough
 * that a body nobody can merge is still preserved promptly.
 */
export const RETRIEVED_REVISION_MERGE_WAIT_MS = 10_000

function cloneJsonValue<Value>(value: Value): Value {
  return JSON.parse(JSON.stringify(value)) as Value
}

const AbortRetrievedConflictMutation = Symbol('abort-retrieved-conflict-mutation')

function assistantReceipt(note: SNNote): unknown {
  if (isLitePayload(note.payload)) {
    return undefined
  }
  return note.getAppDomainValue?.('assistantReceipt:v1' as AppDataField)
}
const surfaceKeyEpochs = new WeakMap<object, number>()
let nextSurfaceKeyEpoch = 1

function surfaceKeyEpoch(value: object): number {
  const existing = surfaceKeyEpochs.get(value)
  if (existing !== undefined) {
    return existing
  }
  const created = nextSurfaceKeyEpoch
  nextSurfaceKeyEpoch += 1
  surfaceKeyEpochs.set(value, created)
  return created
}

function currentSurfacePrincipal(application: WebApplication): string {
  try {
    const user = application.sessions.isSignedIn() ? application.sessions.getUser() : undefined
    return user ? `user:${user.uuid}` : 'anonymous'
  } catch {
    return 'unavailable'
  }
}

function isRetrievedConflictWriteAuthorized(
  application: WebApplication,
  expectedIdentity: NonNullable<ReturnType<typeof resolveNoteEncryptionIdentity>>,
  candidate: SNNote | undefined,
): candidate is SNNote {
  if (!candidate || candidate.locked || isLitePayload(candidate.payload)) {
    return false
  }
  try {
    const vault = application.vaults.getItemVault(candidate)
    const ownsOrdinaryItem =
      expectedIdentity.keySystemIdentifier !== null ||
      expectedIdentity.sharedVaultUuid !== null ||
      candidate.user_uuid === expectedIdentity.userUuid
    return (
      ownsOrdinaryItem &&
      !application.sessions.isCurrentSessionReadOnly() &&
      !(vault?.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)) &&
      application.isAuthorizedToRenderItem(candidate) &&
      matchesNoteEncryptionIdentity(application, expectedIdentity, candidate)
    )
  } catch {
    return false
  }
}

function resolveRetrievedLifetimeIdentity(
  application: WebApplication,
  candidate: SNNote,
  ownerMatchesCurrentPrincipal: boolean,
) {
  if (!ownerMatchesCurrentPrincipal) {
    return undefined
  }
  try {
    const identity = resolveNoteEncryptionIdentity(application, candidate)
    if (identity) {
      return identity
    }

    // Templates and unsynced local notes have no server user_uuid yet. Give
    // their solo editor a local-only identity bound to the exact session/root
    // object; it can authorize rendering but can never match a relay lease.
    if (
      candidate.locked ||
      isLitePayload(candidate.payload) ||
      candidate.key_system_identifier !== undefined ||
      candidate.shared_vault_uuid !== undefined ||
      !application.isAuthorizedToRenderItem(candidate)
    ) {
      return undefined
    }
    const user = application.sessions.isSignedIn() ? application.sessions.getUser() : undefined
    if (!user) {
      return candidate.user_uuid === undefined
        ? {
            noteUuid: candidate.uuid,
            userUuid: 'local-anonymous',
            sessionUser: application,
            sourceId: `local-anonymous:${surfaceKeyEpoch(application)}:${candidate.uuid}`,
            keySystemIdentifier: null,
            sharedVaultUuid: null,
          }
        : undefined
    }
    if (candidate.user_uuid !== undefined && candidate.user_uuid !== user.uuid) {
      return undefined
    }
    const rootKey = application.encryption.getRootKey()
    if (!rootKey?.masterKey) {
      return undefined
    }
    return {
      noteUuid: candidate.uuid,
      userUuid: user.uuid,
      sessionUser: user,
      sourceId: `local-unsynced:${surfaceKeyEpoch(rootKey)}:${candidate.uuid}`,
      keySystemIdentifier: null,
      sharedVaultUuid: null,
    }
  } catch {
    return undefined
  }
}

type Props = {
  application: WebApplication
  controller: NoteViewController
  linkingController: LinkingController
  filesController: FilesController
  spellcheck: boolean
  readonly?: boolean
  onFocus?: (event: FocusEvent) => void
  onBlur?: (event: FocusEvent) => void
  customBackgroundColor?: string
  customTextColor?: string
  /** Exact editor lifetime used by detached Todo management and provider flushes. */
  checklistOwnerLeaseId?: string
  /** Mount only persistence/collaboration; suppress visible and global editor behavior. */
  backgroundOwner?: boolean
}

type RetrievedEditorSurfaceOwner = {
  controller: NoteViewController
  principal: string
}

type RetrievedEditorSurface = RetrievedEditorSurfaceState<RetrievedEditorSurfaceOwner, SNNote>

export const SuperEditor: FunctionComponent<Props> = ({
  application,
  linkingController,
  filesController,
  spellcheck,
  controller,
  readonly,
  onFocus,
  onBlur,
  customBackgroundColor,
  customTextColor,
  checklistOwnerLeaseId,
  backgroundOwner = false,
}) => {
  const { t } = useTranslation(['settings', 'editor'])
  const markdownPreviewCommandName = t('shortcutSettingsToggleMarkdown', { defaultValue: 'Toggle Markdown preview' })
  const [generatedChecklistOwnerLeaseId] = useState(createChecklistTodoId)
  const effectiveChecklistOwnerLeaseId = checklistOwnerLeaseId ?? generatedChecklistOwnerLeaseId
  const interactiveOwner = isInteractiveChecklistEditorOwner(backgroundOwner)
  const isChecklistOwnerActive = useCallback(
    () => backgroundOwner || application.itemControllerGroup.activeItemViewController === controller,
    [application.itemControllerGroup, backgroundOwner, controller],
  )
  const handleChecklistOwnerReady = useCallback(() => {
    if (!backgroundOwner) {
      application.itemControllerGroup.markVisibleChecklistControllerReady(controller)
    }
  }, [application.itemControllerGroup, backgroundOwner, controller])
  const [initialEditorSurface] = useState<RetrievedEditorSurface>(() => {
    const principal = currentSurfacePrincipal(application)
    const authoritativeNote = application.items.findItem<SNNote>(controller.item.uuid)
    const initialNote = authoritativeNote ?? controller.item
    const identity = resolveRetrievedLifetimeIdentity(application, initialNote, true)
    return {
      owner: { controller, principal },
      lifetime: bindRetrievedReconciliationLifetime(undefined, {
        identity,
        noteUuid: initialNote.uuid,
        serverUpdatedAtTimestamp: initialNote.serverUpdatedAtTimestamp ?? 0,
        text: initialNote.text,
        previewPlain: initialNote.preview_plain,
        previewHtml: initialNote.preview_html || undefined,
      }),
      generation: 1,
      note: initialNote,
    }
  })
  const committedEditorSurface = useRef(initialEditorSurface)
  const note = useRef(initialEditorSurface.note)
  // React can publish the new controller item before the retrieved observer
  // runs. Retain the last receipt independently of that render-time ref.
  const previousReceipt = useRef(initialEditorSurface.note)
  const surfaceOwner = useRef(initialEditorSurface.owner)
  const surfaceGeneration = useRef(initialEditorSurface.generation)
  const retrievedLifetimeRef = useRef<RetrievedReconciliationLifetime>(initialEditorSurface.lifetime)
  const changeEditorFunction = useRef<ChangeEditorFunction | undefined>(undefined)
  const ignoreNextChange = useRef<RetrievedEditorUpdateToken | undefined>(undefined)
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false)
  const getMarkdownPlugin = useRef<GetMarkdownPluginInterface | null>(null)
  const [featureStatus, setFeatureStatus] = useState<FeatureStatus>(FeatureStatus.Entitled)
  const [, requestSurfaceReconciliation] = useState(0)

  const activeSurfacePrincipal = currentSurfacePrincipal(application)
  const committedSurfaceAtRender = committedEditorSurface.current
  const controllerChanged = committedSurfaceAtRender.owner.controller !== controller
  const nextSurfaceOwner = useMemo(
    () => (controllerChanged ? { controller, principal: activeSurfacePrincipal } : committedSurfaceAtRender.owner),
    [activeSurfacePrincipal, committedSurfaceAtRender.owner, controller, controllerChanged],
  )
  const authoritativeControllerNote = application.items.findItem<SNNote>(controller.item.uuid)
  const lifetimeNote = authoritativeControllerNote ?? controller.item
  const lifetimeIdentity = resolveRetrievedLifetimeIdentity(
    application,
    lifetimeNote,
    nextSurfaceOwner.principal === activeSurfacePrincipal,
  )
  const retrievedLifetime = bindRetrievedReconciliationLifetime(committedSurfaceAtRender.lifetime, {
    identity: lifetimeIdentity,
    noteUuid: lifetimeNote.uuid,
    serverUpdatedAtTimestamp: lifetimeNote.serverUpdatedAtTimestamp ?? 0,
    text: lifetimeNote.text,
    previewPlain: lifetimeNote.preview_plain,
    previewHtml: lifetimeNote.preview_html || undefined,
  })
  const resetEditorSurface = controllerChanged || committedSurfaceAtRender.lifetime !== retrievedLifetime
  const plannedEditorSurface = useMemo<RetrievedEditorSurface>(
    () => ({
      owner: nextSurfaceOwner,
      lifetime: retrievedLifetime,
      generation: committedSurfaceAtRender.generation + (resetEditorSurface ? 1 : 0),
      note: lifetimeNote,
    }),
    [committedSurfaceAtRender.generation, lifetimeNote, nextSurfaceOwner, resetEditorSurface, retrievedLifetime],
  )

  useLayoutEffect(() => {
    const expectedOwner = nextSurfaceOwner
    const expectedLifetime = retrievedLifetime
    return () => {
      flushAuthorizedRetrievedEditorSurfaceBeforeTransition({
        expectedOwner,
        expectedLifetime,
        ownerRef: surfaceOwner,
        lifetimeRef: retrievedLifetimeRef,
        validateAuthorization: () => {
          if (expectedOwner.principal !== currentSurfacePrincipal(application)) {
            return false
          }
          const candidate = application.items.findItem<SNNote>(expectedLifetime.noteUuid)
          if (!candidate) {
            return false
          }
          const liveIdentity = resolveRetrievedLifetimeIdentity(application, candidate, true)
          return Boolean(
            authorizedRetrievedEditorSurfaceNote({
              lifetime: expectedLifetime,
              identity: liveIdentity,
              note: candidate,
            }),
          )
        },
        hasPendingChanges: () => controller.editorHasPendingChanges(),
        flushPendingChanges: () => controller.flushEditorSerialize(),
      })
    }
  }, [application, controller, nextSurfaceOwner, retrievedLifetime])

  useLayoutEffect(() => {
    const committed = commitRetrievedEditorSurfaceForLifetime({
      expectedPrevious: committedSurfaceAtRender,
      next: plannedEditorSurface,
      committedSurfaceRef: committedEditorSurface,
      ownerRef: surfaceOwner,
      lifetimeRef: retrievedLifetimeRef,
      generationRef: surfaceGeneration,
      noteRef: note,
      changeEditorFunctionRef: changeEditorFunction,
      ignoreNextChangeRef: ignoreNextChange,
    })
    if (!committed) {
      // A newer commit won the race. Re-plan synchronously before the browser
      // can dispatch input against a render whose handlers have stale ownership.
      requestSurfaceReconciliation((version) => version + 1)
      return
    }
    if (resetEditorSurface) {
      previousReceipt.current = plannedEditorSurface.note
      getMarkdownPlugin.current = null
    }
  }, [committedSurfaceAtRender, plannedEditorSurface, resetEditorSurface])

  const { latestEditorText, latestEditorPreview, durableState: retrievedDurableState } = retrievedLifetime
  const { conflictPreservationQueue } = retrievedLifetime
  const authorizedEditorNote = authorizedRetrievedEditorSurfaceNote({
    lifetime: retrievedLifetime,
    identity: lifetimeIdentity,
    note: lifetimeNote,
  })

  useEffect(() => {
    if (!authorizedEditorNote) {
      return
    }
    const noteUuid = authorizedEditorNote.uuid
    return controller.registerEditorDurabilityFlush(async () => {
      await flushChecklistMutationDurability(application, noteUuid, effectiveChecklistOwnerLeaseId)
      await CollaborationSaverRegistry.awaitDurable(noteUuid)
    })
  }, [application, authorizedEditorNote, controller, effectiveChecklistOwnerLeaseId])

  const reloadFeatureStatus = useCallback(() => {
    setFeatureStatus(
      application.features.getFeatureStatus(
        NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SuperEditor).getValue(),
        {
          inContextOfItem: note.current,
        },
      ),
    )
  }, [application.features])

  useEffect(() => {
    reloadFeatureStatus()
  }, [reloadFeatureStatus])

  useEffect(() => {
    return application.addEventObserver(async (event) => {
      switch (event) {
        case ApplicationEvent.FeaturesAvailabilityChanged:
        case ApplicationEvent.UserRolesChanged:
        case ApplicationEvent.LocalDataLoaded:
          reloadFeatureStatus()
          break
      }
    })
  }, [application, reloadFeatureStatus])

  const keyboardService = application.keyboardService
  const baseEditorReadonly =
    !authorizedEditorNote ||
    authorizedEditorNote.locked ||
    application.sessions.isCurrentSessionReadOnly() ||
    Boolean(readonly) ||
    featureStatus !== FeatureStatus.Entitled
  const collaborationAccess = useCollaborationRoomAccess(application, lifetimeNote, true)
  const editorLease = collaborationAccess.status === 'ready' ? collaborationAccess.editorLease : undefined
  const collaborationIdentity =
    collaborationAccess.status === 'ready' &&
    retrievedLifetime.identity &&
    collaborationAccess.sourceId === retrievedLifetime.identity.sourceId &&
    collaborationAccess.userUuid === retrievedLifetime.identity.userUuid &&
    collaborationAccess.sessionUser === retrievedLifetime.identity.sessionUser
      ? retrievedLifetime.identity
      : undefined

  const [collaborationSaver, setCollaborationSaver] = useState(() => CollaborationSaverRegistry.get(lifetimeNote.uuid))
  useEffect(() => {
    const update = () => setCollaborationSaver(CollaborationSaverRegistry.get(lifetimeNote.uuid))
    update()
    return CollaborationSaverRegistry.subscribe(lifetimeNote.uuid, update)
  }, [lifetimeNote.uuid])
  // The elected bootstrapper may seed only the clean, revision-matched body
  // returned by the freshness barrier; never fall back to a render-time note.
  const collaboration =
    authorizedEditorNote &&
    collaborationIdentity &&
    collaborationAccess.status === 'ready' &&
    editorLease &&
    typeof collaborationAccess.initialEditorState === 'string'
      ? {
          room: authorizedEditorNote.uuid,
          roomKey: collaborationAccess.roomKey,
          roomEpoch: collaborationAccess.roomEpoch,
          username: collaborationAccess.username,
          userUuid: collaborationAccess.userUuid,
          cursorColor: collaboratorColor(collaborationAccess.userUuid),
          shouldBootstrap: editorLease.shouldBootstrap,
          editorLease,
          initialEditorState: collaborationAccess.initialEditorState,
        }
      : undefined
  // The lease whose Lexical/Yjs binding the committed composer mounted. A ready
  // lease can exist without one (the identity is still settling), and a
  // retrieved body must then still reach that plain composer.
  const mountedCollaborationLease = useRef<typeof editorLease>(undefined)
  const mountedCollaborationLeaseValue = collaboration?.editorLease
  useLayoutEffect(() => {
    mountedCollaborationLease.current = mountedCollaborationLeaseValue
  }, [mountedCollaborationLeaseValue])
  // The initial encrypted editor starts empty and receives its body exactly once
  // from the canonical provider. Do not first paint a standalone editor only to
  // replace it with an empty collaborative composer a moment later.
  const initialComposerLease = useRef<{ lifetime: RetrievedReconciliationLifetime; requestId?: string }>({
    lifetime: retrievedLifetime,
  })
  const committedInitialLease =
    initialComposerLease.current.lifetime === retrievedLifetime ? initialComposerLease.current.requestId : undefined
  const firstComposerLease = committedInitialLease ?? (collaboration ? editorLease?.requestId : undefined)
  const preparingInitialComposer =
    !committedInitialLease &&
    collaborationAccess.status === 'preparing' &&
    application.sockets.hasConfiguredWebSocketUrl?.() !== false
  const usesInitialComposer =
    preparingInitialComposer || Boolean(collaboration && editorLease?.requestId === firstComposerLease)
  useLayoutEffect(() => {
    initialComposerLease.current = { lifetime: retrievedLifetime, requestId: firstComposerLease }
  }, [retrievedLifetime, firstComposerLease])
  // A shared note must not expose a temporary ordinary editor while joining:
  // its pending serialization could race the clean bootstrap snapshot and be
  // discarded when the authoritative editor replaces that surface.
  const sharedCollaborationJoining =
    Boolean(lifetimeNote.shared_vault_uuid) &&
    !collaboration &&
    application.sockets.hasConfiguredWebSocketUrl?.() !== false &&
    resolveCollaborationKeySource(application, lifetimeNote).available
  const isEditorReadonly =
    preparingInitialComposer ||
    baseEditorReadonly ||
    sharedCollaborationJoining ||
    (Boolean(collaboration) &&
      (!collaborationSaver || (collaborationSaver.paused && !collaborationSaver.localEditReady)))
  const editorSavePermission = useRef({ noteUuid: lifetimeNote.uuid, readonly: isEditorReadonly, live: false })
  editorSavePermission.current = {
    noteUuid: lifetimeNote.uuid,
    readonly: isEditorReadonly,
    live: Boolean(collaboration),
  }
  const mayPersistEditorBody = useCallback((noteUuid: string) => {
    const permission = editorSavePermission.current
    return (
      permission.noteUuid === noteUuid &&
      !permission.readonly &&
      (!permission.live || CollaborationSaverRegistry.get(noteUuid)?.isSaver === true)
    )
  }, [])

  /**
   * Publish collaboration state for the title-bar status chip.
   *
   * Established collaboration recovery is reported in the status row rather
   * than replacing the editing surface. This mount is the one that already knows
   * the answer; the chip reads it rather than mounting the (expensive,
   * traffic-generating) room-access hook a second time.
   *
   * "Active" deliberately tracks the real `collaboration` object rather than
   * `status === 'ready'`: an authorized room that has not produced a usable lease
   * and initial state is still settling, not live. And a mounted provider that
   * does not yet own canonical state (a newcomer waiting for a peer's copy, a
   * socket loss) is reported as still preparing: the editor is read-only or
   * offline then, so a green chip would be a lie.
   */
  const collaborationRoom = lifetimeNote.uuid
  const collaborationIsLive = Boolean(collaboration)
  const collaborationIsCanonical =
    collaborationAccess.status === 'ready' && collaborationAccess.providerOwnsCanonicalState === true
  const collaborationUnavailableReason =
    collaborationAccess.status === 'disabled' ? collaborationAccess.reason : undefined
  const collaborationRecovery = collaborationAccess.status === 'disabled' ? collaborationAccess.recovery : undefined
  const collaborationRetriesExhausted =
    collaborationAccess.status === 'disabled' && collaborationAccess.retriesExhausted === true
  const publishedCollaborationStatus = useMemo<CollaborationRoomStatus>(() => {
    if (collaborationIsLive) {
      if (collaborationSaver?.paused && !collaborationSaver.localEditReady) {
        return {
          kind: 'unavailable',
          readonly: true,
          reason: COLLABORATION_WAITING_FOR_SAVER,
          recovery: 'transient',
        }
      }
      return collaborationIsCanonical
        ? { kind: 'active' }
        : { kind: 'preparing', awaitingPeerState: true, readonly: true }
    }
    if (collaborationUnavailableReason !== undefined) {
      return {
        kind: 'unavailable',
        reason: collaborationUnavailableReason,
        ...(collaborationRecovery ? { recovery: collaborationRecovery } : {}),
        ...(sharedCollaborationJoining ? { readonly: true } : {}),
        ...(collaborationRetriesExhausted ? { retriesExhausted: true } : {}),
      }
    }
    return { kind: 'preparing', ...(sharedCollaborationJoining ? { readonly: true } : {}) }
  }, [
    collaborationIsLive,
    collaborationIsCanonical,
    collaborationSaver?.paused,
    collaborationSaver?.localEditReady,
    collaborationUnavailableReason,
    collaborationRecovery,
    collaborationRetriesExhausted,
    sharedCollaborationJoining,
  ])

  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    CollaborationStatusRegistry.setStatus(collaborationRoom, publishedCollaborationStatus)
  }, [collaborationRoom, interactiveOwner, publishedCollaborationStatus])

  // Separate from the publish effect so a status change does not momentarily
  // deregister the room (which would also forget that it had ever been live).
  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    return () => {
      CollaborationStatusRegistry.clearRoom(collaborationRoom)
    }
  }, [collaborationRoom, interactiveOwner])

  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    return application.commands.addWithShortcut(
      SUPER_SHOW_MARKDOWN_PREVIEW,
      'Super notes',
      markdownPreviewCommandName,
      () => setShowMarkdownPreview((s) => !s),
      'markdown',
    )
  }, [application.commands, interactiveOwner, markdownPreviewCommandName])

  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    const platform = application.platform
    const primaryModifier = getPrimaryModifier(application.platform)

    return keyboardService.registerExternalKeyboardShortcutHelpItems([
      {
        key: 'k',
        modifiers: [primaryModifier],
        description: 'Link',
        descriptionKey: 'editor:link',
        category: 'Formatting',
        platform: platform,
      },
    ])
  }, [application.platform, interactiveOwner, keyboardService])

  const closeMarkdownPreview = useCallback(() => {
    setShowMarkdownPreview(false)
  }, [])

  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    return application.actions.addPayloadRequestHandler((uuid) => {
      const candidate = note.current
      const lifetime = retrievedLifetimeRef.current
      const liveIdentity = resolveRetrievedLifetimeIdentity(
        application,
        candidate,
        surfaceOwner.current.principal === currentSurfacePrincipal(application),
      )
      const authorized = lifetime
        ? authorizedRetrievedEditorSurfaceNote({ lifetime, identity: liveIdentity, note: candidate })
        : undefined
      if (uuid === authorized?.uuid) {
        const basePayload = authorized.payload.ejected()
        return {
          ...basePayload,
          content: {
            ...basePayload.content,
            text: getMarkdownPlugin.current?.getMarkdown() ?? basePayload.content.text,
          },
        }
      }
    })
  }, [application, interactiveOwner])

  const handleChange = useCallback(
    async (value: string, preview: string, bypassDebounce?: boolean) => {
      if (
        surfaceOwner.current !== nextSurfaceOwner ||
        retrievedLifetimeRef.current !== retrievedLifetime ||
        !retrievedLifetime.identity
      ) {
        return
      }
      // This ref is updated synchronously, including when a retrieved payload
      // flushes the editor's pending serialize. It is therefore the exact
      // retained Y.Doc body used for divergent durable-state reconciliation.
      latestEditorText.current = value
      latestEditorPreview.current = { previewPlain: preview, previewHtml: undefined }
      if (ignoreNextChange.current !== undefined) {
        ignoreNextChange.current = undefined
        return
      }
      if (isEditorReadonly || !mayPersistEditorBody(retrievedLifetime.noteUuid)) {
        return
      }
      if (collaborationIsLive && !CollaborationSaverRegistry.get(retrievedLifetime.noteUuid)?.isSaver) {
        // Peers' edits already travel through Yjs. They must never dirty an
        // account item, including lifecycle serialization on blur or unmount.
        if (bypassDebounce) {
          void CollaborationSaverRegistry.flush(retrievedLifetime.noteUuid)
        }
        return
      }

      // A later mutation must not stamp a vector ahead of this serialized body:
      // that would falsely acknowledge intervening edits that it never saved.
      // A conservative snapshot behind the body only asks the saver to save again.
      const uuid = retrievedLifetime.noteUuid
      const binding = collaborationIsLive ? roomTitle(application, uuid) : undefined
      if (binding && (!binding.ready() || binding.leaseId !== CollaborationSaverRegistry.get(uuid)?.leaseId)) {
        return
      }
      const title = binding?.read()
      const stampForSavedBody = captureDocumentRevisionForSave(uuid, value)

      void controller.saveAndAwaitLocalPropagation({
        canSave: () =>
          mayPersistEditorBody(uuid) &&
          (!binding || (roomTitle(application, uuid) === binding && binding.ready() && binding.read() === title)),
        ...(title !== undefined ? { title } : {}),
        text: value,
        isUserModified: true,
        ...(collaborationIsLive
          ? { changeAuthor: CollaborativeDocumentRegistry.get(retrievedLifetime.noteUuid)?.lastEditor?.() ?? null }
          : {}),
        collaborationRevision: stampForSavedBody,
        // Live rooms already batch serialization. Send that checkpoint to the
        // fenced socket queue without adding the controller's 700ms debounce.
        // Lifecycle flushes also bypass it for ordinary notes.
        bypassDebouncer: bypassDebounce || collaborationIsLive,
        previews: {
          previewPlain: preview,
          previewHtml: undefined,
        },
      })
    },
    [
      application,
      collaborationIsLive,
      controller,
      isEditorReadonly,
      mayPersistEditorBody,
      latestEditorPreview,
      latestEditorText,
      nextSurfaceOwner,
      retrievedLifetime,
    ],
  )

  const collaborationSaveRef = useRef(handleChange)
  collaborationSaveRef.current = handleChange
  useEffect(() => {
    if (!collaborationSaver?.isSaver || latestEditorText.current === undefined) {
      return
    }
    // Becoming saver must persist the retained document even if there is no
    // subsequent edit (the former saver may have vanished mid-debounce).
    void collaborationSaveRef.current(latestEditorText.current, latestEditorPreview.current?.previewPlain ?? '', true)
  }, [collaborationSaver?.saveRequest, collaborationSaver?.isSaver, latestEditorText, latestEditorPreview])

  /**
   * Standard Red Notes (last-edit-loss fix): register the editor's debounce control
   * (flush + hasPending) with the controller so lifecycle code (ItemGroupController
   * note-switch, ConfirmSignoutModal, beforeunload) can force a pending edit through
   * the save path before this editor/controller is torn down. Stable identity so the
   * BlocksEditor effect registers once.
   */
  const registerDebounceControl = useCallback(
    (control: { flush: () => void; hasPending: () => boolean }) => {
      return controller.registerEditorFlush(control.flush, control.hasPending)
    },
    [controller],
  )
  const onSerializePendingChange = useCallback(
    (pending: boolean) => controller.setReceiptSerializing(pending),
    [controller],
  )

  const handleEditorReferenceChanges = useCallback(
    (changes: EditorReferenceChanges) => {
      void (async () => {
        if (surfaceOwner.current !== nextSurfaceOwner || retrievedLifetimeRef.current !== retrievedLifetime) {
          return
        }
        // A new-note editor starts from a non-persisted template item. Insert it
        // before resolving newly added references, then carry this editor's own
        // controller item through reconciliation (never the later UI selection).
        if (changes.added.length > 0 && controller.isTemplateNote) {
          await controller.insertTemplatedNote()
        }

        if (surfaceOwner.current !== nextSurfaceOwner || retrievedLifetimeRef.current !== retrievedLifetime) {
          return
        }
        await linkingController.reconcileEditorReferenceChanges(controller.item, changes)
      })().catch(console.error)
    },
    [controller, linkingController, nextSurfaceOwner, retrievedLifetime],
  )

  const registerChangeEditorFunction = useCallback((callback: ChangeEditorFunction) => {
    return registerLatestChangeEditorFunction(changeEditorFunction, callback)
  }, [])

  useEffect(() => {
    // Bind this observer lifetime to the exact session/root-key lease that
    // mounted it. A later same-UUID account/vault render must never substitute
    // its lease or key source into already-queued plaintext work.
    const expectedIdentity = collaborationIdentity
    const receiptLease = editorLease
    const expectedSurfaceOwner = nextSurfaceOwner
    const collaborationBindingMounted = () =>
      Boolean(receiptLease) && mountedCollaborationLease.current === receiptLease
    // A detached binding whose Y.Doc once held canonical state still owns the
    // body: the room serves it and the saver persists it. A joining binding that
    // never established state owns nothing yet and must neither be seeded from
    // HTTP nor have its empty body saved over the original.
    const retainsEstablishedDocument = () => {
      if (!expectedIdentity || !collaborationBindingMounted()) {
        return false
      }
      const document = CollaborativeDocumentRegistry.get(expectedIdentity.noteUuid)
      return Boolean(document && (document.state() ?? document.retainedState?.()))
    }
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote, source) => {
      if (surfaceOwner.current !== expectedSurfaceOwner || retrievedLifetimeRef.current !== retrievedLifetime) {
        return
      }
      const liveIdentity = resolveRetrievedLifetimeIdentity(
        application,
        updatedNote,
        surfaceOwner.current.principal === currentSurfacePrincipal(application),
      )
      if (
        !authorizedRetrievedEditorSurfaceNote({
          lifetime: retrievedLifetime,
          identity: liveIdentity,
          note: updatedNote,
        })
      ) {
        return
      }
      if (updatedNote.uuid !== note.current.uuid) {
        throw Error('Editor received changes for non-current note')
      }

      const previous = previousReceipt.current
      const previousAssistantReceipt = assistantReceipt(previous)
      const incomingAssistantReceipt = assistantReceipt(updatedNote)
      const assistantEdit = observeAssistantChange(
        retrievedLifetime.seenAssistantReceipts,
        previousAssistantReceipt,
        incomingAssistantReceipt,
        updatedNote.userModifiedDate instanceof Date ? updatedNote.userModifiedDate.getTime() : NaN,
        previous.text !== updatedNote.text,
        previous.title !== updatedNote.title,
      )
      const revision = updatedNote.serverUpdatedAtTimestamp ?? 0
      const previousRevision = previous.serverUpdatedAtTimestamp ?? 0
      if (source !== PayloadEmitSource.InitialObserverRegistrationPush && revision >= previousRevision) {
        previousReceipt.current = updatedNote
      }
      if (
        source === PayloadEmitSource.RemoteSaved &&
        !updatedNote.dirty &&
        revision > retrievedDurableState.serverUpdatedAtTimestamp &&
        retrievedNoteBodiesEqual(updatedNote.text, latestEditorText.current)
      ) {
        retrievedDurableState.serverUpdatedAtTimestamp = revision
        retrievedDurableState.text = updatedNote.text
      }

      if (
        (source === PayloadEmitSource.AssistantChanged || source === PayloadEmitSource.NoteBodyReplaced) &&
        updatedNote.text !== note.current.text
      ) {
        const applied = changeEditorFunction.current
          ? applyRetrievedEditorContent({
              text: updatedNote.text,
              changeEditor: changeEditorFunction.current,
              ignoreNextChangeRef: ignoreNextChange,
              isLifetimeCurrent: () =>
                surfaceOwner.current === expectedSurfaceOwner && retrievedLifetimeRef.current === retrievedLifetime,
              flushEditorSerialize: () => controller.flushEditorSerialize(),
              history: 'push',
            })
          : false
        if (applied) {
          retrievedDurableState.text = updatedNote.text
          latestEditorText.current = updatedNote.text
          latestEditorPreview.current = {
            previewPlain: updatedNote.preview_plain,
            previewHtml: updatedNote.preview_html || undefined,
          }
        }
      }

      if (isPayloadSourceRetrieved(source)) {
        const authoritativeIncoming = expectedIdentity
          ? application.items.findItem<SNNote>(expectedIdentity.noteUuid)
          : undefined
        let incomingContentSnapshot: NoteContent | undefined
        let externalEdit: { body: boolean; title: boolean } | undefined
        try {
          const receiptIsValid = Boolean(
            expectedIdentity &&
            receiptLease &&
            ownsRetrievedEditorBody({
              committedLifetime: retrievedLifetimeRef.current,
              expectedLifetime: retrievedLifetime,
              expectedIdentity,
              liveIdentity,
              ownerMatchesCurrentPrincipal: surfaceOwner.current.principal === currentSurfacePrincipal(application),
              collaboration: receiptLease,
              retainsEstablishedDocument,
              latestEditorText: latestEditorText.current,
              durableText: retrievedDurableState.text,
            }) &&
            authoritativeIncoming &&
            isRetrievedConflictWriteAuthorized(application, expectedIdentity, updatedNote) &&
            isRetrievedConflictWriteAuthorized(application, expectedIdentity, authoritativeIncoming) &&
            authoritativeIncoming.serverUpdatedAtTimestamp === updatedNote.serverUpdatedAtTimestamp &&
            authoritativeIncoming.text === updatedNote.text,
          )
          if (receiptIsValid) {
            // Eject and deep-copy only after proving this is the full payload
            // from the exact mounted session/root-key identity.
            incomingContentSnapshot = cloneJsonValue(updatedNote.payload.ejected().content)
            if (
              source === PayloadEmitSource.RemoteRetrieved &&
              authoritativeIncoming === updatedNote &&
              !updatedNote.dirty &&
              !previous.dirty &&
              !isLitePayload(previous.payload) &&
              updatedNote.userModifiedDate instanceof Date &&
              revision > previousRevision
            ) {
              const modifiedAt = updatedNote.userModifiedDate.getTime()
              // Evaluate ledger retention on the writer's clock. A server
              // timestamp or this receiver's Date.now() may be offset.
              // MCP mutations retain existing assistant receipts. A changed
              // receipt must qualify on its own, even if a sync batched edits.
              const proof = persistedJsonValuesEqual(previousAssistantReceipt, incomingAssistantReceipt)
                ? freshMcpChange(
                    getMcpChanges(previous, modifiedAt),
                    getMcpChanges(updatedNote, modifiedAt),
                    modifiedAt,
                  )
                : assistantEdit
              if (
                proof &&
                (previous.text === updatedNote.text ||
                  (proof.body && !readCollaborationRevisionStamp(incomingContentSnapshot)))
              ) {
                externalEdit = proof
              }
            }
          }
        } catch {
          externalEdit = undefined
        }
        /**
         * Standard Red Notes (last-edit-loss fix): a retrieved sync payload is about
         * to REPLACE the editor contents. If a local keystroke is still sitting in the
         * serialize debounce (not yet dirty), applying the retrieved state here would
         * swallow that pending edit with no conflict copy. Flush the pending local
         * serialize FIRST so it dirties the item and the conflict system preserves it
         * as a conflicted copy, instead of silently discarding it. No-op when there is
         * no pending local edit, so the normal retrieved-update path is unchanged.
         */
        reconcileRetrievedNoteContent({
          text: updatedNote.text,
          serverUpdatedAtTimestamp: updatedNote.serverUpdatedAtTimestamp,
          collaboration: receiptLease,
          collaborationBindingMounted,
          externalChange:
            externalEdit && receiptLease && expectedIdentity
              ? {
                  body: externalEdit.body,
                  previousText: previous.text,
                  title:
                    externalEdit.title && previous.title !== updatedNote.title
                      ? {
                          previous: previous.title,
                          next: updatedNote.title,
                          binding: () => roomTitle(application, expectedIdentity.noteUuid),
                        }
                      : undefined,
                  role: () => {
                    // Recheck the live lease and account item after flushing any
                    // pending keystroke. A retained or joining document cannot seed.
                    const uuid = expectedIdentity.noteUuid
                    const saver = CollaborationSaverRegistry.get(uuid)
                    const binding = roomTitle(application, uuid)
                    const document = CollaborativeDocumentRegistry.get(uuid)
                    if (
                      surfaceOwner.current !== expectedSurfaceOwner ||
                      retrievedLifetimeRef.current !== retrievedLifetime ||
                      previousReceipt.current !== updatedNote ||
                      application.items.findItem(uuid) !== updatedNote ||
                      !receiptLease.validateAttachment() ||
                      !saver?.saverLeaseId ||
                      saver.paused ||
                      !binding?.ready() ||
                      binding.leaseId !== saver.leaseId ||
                      document?.epoch !== receiptLease.roomEpoch ||
                      !document.state()
                    ) {
                      return undefined
                    }
                    if (!saver.isSaver) {
                      return 'peer'
                    }
                    return saver.saverLeaseId === saver.leaseId &&
                      saver.saveFence?.room === uuid &&
                      mayPersistEditorBody(uuid) &&
                      binding.editable()
                      ? 'saver'
                      : undefined
                  },
                  matchesLiveBody: (text) =>
                    getAssistantSuperNoteLiveBridge(expectedIdentity.noteUuid)?.matchesBody?.(text) === true,
                }
              : undefined,
          collaborationHasLocalDivergence: () =>
            Boolean(receiptLease && !retrievedNoteBodiesEqual(latestEditorText.current, retrievedDurableState.text)),
          currentCollaborativeText: () => latestEditorText.current,
          currentEditorText: () => latestEditorText.current,
          durableState: retrievedDurableState,
          editorHasPendingChanges: () => controller.editorHasPendingChanges(),
          flushEditorSerialize: () => controller.flushEditorSerialize(),
          changeEditor: changeEditorFunction.current,
          ignoreNextChangeRef: ignoreNextChange,
          isEditorLifetimeCurrent: () =>
            surfaceOwner.current === expectedSurfaceOwner && retrievedLifetimeRef.current === retrievedLifetime,
          preserveDivergentRetrieved:
            expectedIdentity && receiptLease && incomingContentSnapshot
              ? async () => {
                  const capturedIncomingContent = incomingContentSnapshot
                  // A stored revision always lags the live document while anyone types, so "its
                  // text is not the editor's text" is true of nearly every revision that arrives
                  // and says nothing about whether it holds anything the document lacks. Its
                  // stamp does: if the live document has applied every insertion and deletion
                  // the revision was serialized from -- now, or once the relay has delivered what
                  // its author did while away -- there is nothing in it to preserve, and no copy
                  // is made.
                  const incomingStamp = readCollaborationRevisionStamp(capturedIncomingContent)
                  if (
                    incomingStamp &&
                    (await CollaborativeDocumentRegistry.whenCovers(
                      expectedIdentity.noteUuid,
                      incomingStamp,
                      RETRIEVED_REVISION_MERGE_WAIT_MS,
                    ))
                  ) {
                    return true
                  }
                  let incomingConflict: SNNote | undefined
                  const currentOriginal = () => application.items.findItem<SNNote>(expectedIdentity.noteUuid)
                  const originalIsWritable = () =>
                    isRetrievedConflictWriteAuthorized(application, expectedIdentity, currentOriginal())
                  const stillOwnsCollaborativeBody = () => {
                    if (surfaceOwner.current !== expectedSurfaceOwner) {
                      return false
                    }
                    const current = currentOriginal()
                    const currentIdentity = current
                      ? resolveRetrievedLifetimeIdentity(
                          application,
                          current,
                          surfaceOwner.current.principal === currentSurfacePrincipal(application),
                        )
                      : undefined
                    return ownsRetrievedEditorBody({
                      committedLifetime: retrievedLifetimeRef.current,
                      expectedLifetime: retrievedLifetime,
                      expectedIdentity,
                      liveIdentity: currentIdentity,
                      ownerMatchesCurrentPrincipal:
                        surfaceOwner.current.principal === currentSurfacePrincipal(application),
                      collaboration: receiptLease,
                      retainsEstablishedDocument,
                      latestEditorText: latestEditorText.current,
                      durableText: retrievedDurableState.text,
                    })
                  }
                  const livePayloadMatches = (uuid: string, expected: SNNote['payload']): boolean => {
                    const live = application.items.findItem<SNNote>(uuid)
                    return Boolean(
                      live &&
                      !isLitePayload(live.payload) &&
                      persistedPayloadEnvelopesEqual(live.payloadRepresentation(), expected),
                    )
                  }
                  const persistPair = async (first: SNNote, second: SNNote, validate: () => boolean): Promise<void> => {
                    const firstPayload = first.payloadRepresentation()
                    const secondPayload = second.payloadRepresentation()
                    await persistAndVerifyRetrievedPayloadPair({
                      first: firstPayload,
                      second: secondPayload,
                      validate: () =>
                        validate() &&
                        livePayloadMatches(first.uuid, firstPayload) &&
                        livePayloadMatches(second.uuid, secondPayload),
                      persist: (payloads) => application.sync.persistPayloads(payloads),
                      read: (uuid) => application.sync.getFullContentPayload(uuid),
                    })
                  }

                  // A failed checkpoint can leave the conflict in the item store. Reuse
                  // that branch on retry, but still persist and verify both payloads.
                  const existingCopy = (current: SNNote, content: NoteContent) => {
                    for (const { uuid } of application.items.conflictsOf(current.uuid)) {
                      const copy = application.items.findItem<SNNote>(uuid)
                      if (
                        copy &&
                        copy.uuid !== current.uuid &&
                        copy.content_type === current.content_type &&
                        copy.conflictOf === current.uuid &&
                        copy.duplicate_of === current.uuid &&
                        !copy.trashed &&
                        !copy.locked &&
                        !isLitePayload(copy.payload) &&
                        copy.user_uuid === current.user_uuid &&
                        copy.shared_vault_uuid === current.shared_vault_uuid &&
                        copy.key_system_identifier === current.key_system_identifier &&
                        application.isAuthorizedToRenderItem(copy) &&
                        compareNoteConflictContent(copy.payload.content, content, true) === 'equal'
                      ) {
                        return copy
                      }
                    }
                    return undefined
                  }
                  const serialized = serializeRetrievedConflictPreservation({
                    previous: conflictPreservationQueue.current,
                    validateBeforeDuplicate: () => {
                      return originalIsWritable() && stillOwnsCollaborativeBody()
                    },
                    // Relay operations may arrive while waiting for coverage or an earlier save.
                    // Recompare at the mutation boundary, even if the state vectors still differ.
                    isAlreadyPreserved: () =>
                      latestEditorText.current !== undefined &&
                      retrievedNoteBodiesEqual(latestEditorText.current, capturedIncomingContent.text),
                    duplicate: async () => {
                      const current = currentOriginal()
                      if (!isRetrievedConflictWriteAuthorized(application, expectedIdentity, current)) {
                        throw AbortRetrievedConflictMutation
                      }
                      // Keep the genuinely newer retrieved body as a normal
                      // conflicted copy. Never inject divergent HTTP JSON into an
                      // actively-owned Y.Doc, which would emit CRDT deletions.
                      const duplicated =
                        existingCopy(current, capturedIncomingContent) ??
                        (await application.mutator.duplicateItem(current, true, capturedIncomingContent))
                      if (
                        !originalIsWritable() ||
                        isLitePayload(duplicated.payload) ||
                        duplicated.duplicate_of !== expectedIdentity.noteUuid ||
                        duplicated.conflictOf !== expectedIdentity.noteUuid
                      ) {
                        throw AbortRetrievedConflictMutation
                      }
                      incomingConflict = duplicated
                    },
                    validateBeforeSave: () => originalIsWritable() && Boolean(incomingConflict),
                    getLatestValue: () => ({
                      text: latestEditorText.current,
                      previews: { ...latestEditorPreview.current },
                    }),
                    save: async ({ text, previews }) => {
                      const conflict = incomingConflict
                      const saveTarget = currentOriginal()
                      if (
                        !conflict ||
                        !isRetrievedConflictWriteAuthorized(application, expectedIdentity, saveTarget) ||
                        !stillOwnsCollaborativeBody()
                      ) {
                        throw AbortRetrievedConflictMutation
                      }

                      // Mutate directly so the conflict copy and restored E3 can
                      // be submitted to storage together. NoteSyncController's
                      // save promise resolves before its unawaited sync and cannot
                      // serve as a durability acknowledgement here.
                      await application.mutator.changeItem<NoteMutator>(
                        saveTarget,
                        (mutator) => {
                          const boundary = currentOriginal()
                          if (
                            !isRetrievedConflictWriteAuthorized(application, expectedIdentity, boundary) ||
                            !stillOwnsCollaborativeBody()
                          ) {
                            throw AbortRetrievedConflictMutation
                          }
                          mutator.text = text
                          mutator.preview_plain = previews.previewPlain
                          mutator.preview_html = previews.previewHtml
                        },
                        MutationType.UpdateUserTimestamps,
                      )

                      const restored = currentOriginal()
                      const latestValueStillMatches = () =>
                        latestEditorText.current === text &&
                        latestEditorPreview.current.previewPlain === previews.previewPlain &&
                        latestEditorPreview.current.previewHtml === previews.previewHtml
                      if (
                        !isRetrievedConflictWriteAuthorized(application, expectedIdentity, restored) ||
                        !stillOwnsCollaborativeBody() ||
                        !latestValueStillMatches() ||
                        restored.text !== text ||
                        restored.preview_plain !== previews.previewPlain ||
                        (restored.preview_html || undefined) !== previews.previewHtml
                      ) {
                        throw AbortRetrievedConflictMutation
                      }

                      await persistPair(conflict, restored, () => {
                        return originalIsWritable() && stillOwnsCollaborativeBody() && latestValueStillMatches()
                      })
                    },
                    preserveLatestFallback: async ({ text, previews }) => {
                      const conflict = incomingConflict
                      const current = currentOriginal()
                      const latestValueStillMatches = () =>
                        latestEditorText.current === text &&
                        latestEditorPreview.current.previewPlain === previews.previewPlain &&
                        latestEditorPreview.current.previewHtml === previews.previewHtml
                      if (
                        !conflict ||
                        !isRetrievedConflictWriteAuthorized(application, expectedIdentity, current) ||
                        !latestValueStillMatches()
                      ) {
                        throw AbortRetrievedConflictMutation
                      }
                      const currentPayloadSnapshot = current.payloadRepresentation()
                      const fallbackContent = buildRetrievedEditorFallbackContent({
                        currentContent: current.payload.ejected().content,
                        text,
                        previewPlain: previews.previewPlain,
                        previewHtml: previews.previewHtml,
                      })
                      // The restore can succeed in memory before its checkpoint fails,
                      // or the room can converge during duplication. Require the latest
                      // metadata as well as the body before reusing either payload.
                      if (
                        compareNoteConflictContent(current.payload.content, fallbackContent) === 'equal' ||
                        compareNoteConflictContent(conflict.payload.content, fallbackContent, true) === 'equal'
                      ) {
                        await persistPair(conflict, current, () => originalIsWritable() && latestValueStillMatches())
                        return
                      }
                      // If the provider/editor lifetime ended after the incoming
                      // copy, never let the stale controller overwrite the primary.
                      // Preserve the latest editor body plus every independently
                      // copied live metadata field as a second conflict copy.
                      const fallback =
                        existingCopy(current, fallbackContent) ??
                        (await application.mutator.duplicateItem(current, true, fallbackContent))
                      if (
                        !originalIsWritable() ||
                        !livePayloadMatches(current.uuid, currentPayloadSnapshot) ||
                        !latestValueStillMatches() ||
                        isLitePayload(fallback.payload) ||
                        fallback.duplicate_of !== expectedIdentity.noteUuid ||
                        fallback.conflictOf !== expectedIdentity.noteUuid
                      ) {
                        throw AbortRetrievedConflictMutation
                      }
                      await persistPair(
                        conflict,
                        fallback,
                        () =>
                          originalIsWritable() &&
                          livePayloadMatches(current.uuid, currentPayloadSnapshot) &&
                          latestValueStillMatches(),
                      )
                    },
                  })
                  const work = scheduleRetrievedSyncAfterPreservation({
                    work: serialized.work,
                    validate: originalIsWritable,
                    schedule: () => {
                      void application.sync.sync().catch(console.error)
                    },
                  })
                  conflictPreservationQueue.current = work.then(
                    () => undefined,
                    () => undefined,
                  )
                  return work
                }
              : undefined,
        })
      }

      note.current = updatedNote
    })

    return disposer
  }, [
    application,
    collaborationIdentity,
    conflictPreservationQueue,
    controller,
    controller.item.uuid,
    editorLease,
    latestEditorPreview,
    latestEditorText,
    mayPersistEditorBody,
    nextSurfaceOwner,
    retrievedDurableState,
    retrievedLifetime,
  ])

  const [lineHeight] = useLocalPreference(LocalPrefKey.EditorLineHeight)
  const [fontSize] = useLocalPreference(LocalPrefKey.EditorFontSize)
  const responsiveFontSize = useResponsiveEditorFontSize(fontSize, false)

  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    const invalidURLClickFix = (event: MouseEvent) => {
      if ((event.target as HTMLElement).tagName !== 'A') {
        return
      }
      const isAbsoluteLink = (event.target as HTMLAnchorElement).getAttribute('href')?.startsWith('http')
      if (!isAbsoluteLink) {
        event.preventDefault()
      }
    }

    const element = ref.current

    if (element) {
      element.addEventListener('click', invalidURLClickFix)
    }

    return () => {
      if (element) {
        element.removeEventListener('click', invalidURLClickFix)
      }
    }
  }, [interactiveOwner])

  const handleFocus = useCallback(
    (event: FocusEvent) => {
      application.notifyWebEvent(WebAppEvent.EditorDidFocus, { eventSource: EditorEventSource.UserInteraction })
      onFocus?.(event)
    },
    [application, onFocus],
  )

  return (
    <div
      id={interactiveOwner ? ElementIds.SuperEditor : undefined}
      className="font-editor relative flex h-full w-full flex-col"
      style={
        {
          '--line-height': EditorLineHeightValues[lineHeight],
          '--font-size': responsiveFontSize,
          // Standard Red Notes: per-note custom appearance. Omitted (undefined)
          // when the note has no override so the theme controls the surface.
          backgroundColor: customBackgroundColor,
          color: customTextColor,
        } as CSSProperties
      }
      ref={ref}
    >
      <ErrorBoundary>
        <LinkingControllerProvider controller={linkingController}>
          <FilesControllerProvider controller={filesController}>
            <EditorControlsProvider identity={retrievedLifetime} room={authorizedEditorNote?.uuid}>
              {!authorizedEditorNote ? (
                <div className="text-passive-1 flex h-full items-center justify-center text-sm">
                  {t('editor:noteEditorAccessChanging')}
                </div>
              ) : (
                <BlocksEditorComposer
                  key={retrievedEditorComposerLifetimeKey({
                    noteUuid: authorizedEditorNote.uuid,
                    generation: plannedEditorSurface.generation,
                    ...(usesInitialComposer
                      ? { leaseRequestId: 'startup' }
                      : collaborationAccess.status === 'ready' && editorLease
                        ? { leaseRequestId: editorLease.requestId }
                        : {}),
                  })}
                  readonly={isEditorReadonly || preparingInitialComposer}
                  initialValue={authorizedEditorNote.text}
                  collaborating={Boolean(collaboration) || preparingInitialComposer}
                >
                  <BlocksEditor
                    preparingRoom={preparingInitialComposer}
                    retainToolbar
                    noteUuid={authorizedEditorNote.uuid}
                    commentNote={authorizedEditorNote}
                    onChange={handleChange}
                    className="blocks-editor h-full resize-none"
                    previewLength={SuperNotePreviewCharLimit}
                    spellcheck={spellcheck}
                    readonly={isEditorReadonly}
                    onFocus={handleFocus}
                    onBlur={onBlur}
                    application={application}
                    collaboration={collaboration}
                    registerDebounceControl={registerDebounceControl}
                    onSerializePendingChange={onSerializePendingChange}
                    checklistOwnerLeaseId={effectiveChecklistOwnerLeaseId}
                    persistChanges={() => controller.flushAndAwaitPendingSaveStrict()}
                    backgroundOwner={backgroundOwner}
                    isChecklistOwnerActive={isChecklistOwnerActive}
                    onChecklistOwnerReady={handleChecklistOwnerReady}
                  >
                    {interactiveOwner && <ItemSelectionPlugin currentNote={authorizedEditorNote} />}
                    {interactiveOwner && <FilePlugin currentNote={authorizedEditorNote} />}
                    {interactiveOwner && <ItemBubblePlugin />}
                    {interactiveOwner && <GetMarkdownPlugin ref={getMarkdownPlugin} />}
                    <ChangeContentCallbackPlugin providerCallback={registerChangeEditorFunction} />
                    {interactiveOwner && <NodeObserverPlugin onChange={handleEditorReferenceChanges} />}
                    {readonly === undefined && !collaboration && !sharedCollaborationJoining && (
                      <ReadonlyPlugin note={authorizedEditorNote} forceReadonly={isEditorReadonly} />
                    )}
                    {interactiveOwner && <AutoFocusPlugin isEnabled={controller.isTemplateNote} />}
                    {interactiveOwner && <BlockPickerMenuPlugin />}
                    {interactiveOwner && <NoteFromSelectionPlugin currentNote={authorizedEditorNote} />}
                  </BlocksEditor>
                </BlocksEditorComposer>
              )}
            </EditorControlsProvider>
          </FilesControllerProvider>
        </LinkingControllerProvider>
        {authorizedEditorNote && (
          <ModalOverlay isOpen={showMarkdownPreview} close={closeMarkdownPreview}>
            <SuperNoteMarkdownPreview note={authorizedEditorNote} closeDialog={closeMarkdownPreview} />
          </ModalOverlay>
        )}
      </ErrorBoundary>
    </div>
  )
}
