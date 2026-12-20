import { bindRoomTitle } from './CollaborationTitle'
import { FunctionComponent, ReactNode, useCallback, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { CollaborationPlugin } from '@lexical/react/LexicalCollaborationPlugin'
import { LexicalCollaboration, useCollaborationContext } from '@lexical/react/LexicalCollaborationContext'
import type { InitialEditorStateType } from '@lexical/react/LexicalComposer'
import * as Y from 'yjs'
import type { Doc } from 'yjs'
import { type Provider, type SyncCursorPositionsFn } from '@lexical/yjs'
import { syncCollaborationSelectionGeometry } from './CollaborationSelectionGeometry'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { WebApplication } from '@/Application/WebApplication'
import { EncryptedYjsProvider } from './EncryptedYjsProvider'
import { bindSheetAwareness } from './SheetAwareness'
import type { Awareness } from 'y-protocols/awareness'
import { createGatewayCollabChannel } from './GatewayCollabChannel'
import { createCollaborationRoomCipher, getCollaborationReplayLedger } from './RoomCrypto'
import { MAX_PRESENT_PEERS_PER_ROOM, PresenceRegistry, PresentPeer } from './PresenceRegistry'
import { getSuperCollaborationAvailability } from './CollaborationAvailability'
import { showCollaborationPresenceActivity } from './CollaborationPresenceNotification'
import { PeerActivityTracker } from './PeerActivity'
import {
  CollaborativeDocumentRegistry,
  documentStateOf,
  type LiveCollaborativeDocument,
} from './CollaborativeDocumentRegistry'
import { trackCollaborationLastEditor } from './CollaborationLastEditor'
import type { EditorCollaborationLease } from './useCollaborationRoomAccess'
import { createCollaborationCursorTracking } from './CollaborationCursors'
import { installCollaborationSaver } from './CollaborationSaverElection'
import { collaborationDeviceId } from './CollaborationDeviceIdentity'
import { bridgeAssistantPresence, AssistantActivityAwareness } from '@/Assistant/assistantPresence'
import {
  trackEditorResumeCollaboration,
  trackEditorResumeProvider,
  clearEditorResumeCollaboration,
} from '../Plugins/EditorResume/EditorResumeCollaboration'
import {
  notifyChecklistMutationBridgeReadiness,
  registerChecklistMutationDurabilityFlusher,
} from '../Checklist/ChecklistMutationBridge'

export type CollaborationConfig = {
  /** Room id — the note uuid. All collaborators on this note share it. */
  room: string
  /** A non-extractable room key derived exclusively from client-only vault key material. */
  roomKey: CryptoKey
  /** Gateway-negotiated epoch bound into every encrypted relay payload. */
  roomEpoch: string
  /** Display name + cursor color for presence. */
  username: string
  cursorColor: string
  /**
   * Stable account id of the local user. Broadcast over awareness so peers can
   * match a live cursor/presence to a known vault member by uuid (not just name).
   */
  userUuid?: string
  /** First client to open the note seeds the doc from its current content. */
  shouldBootstrap: boolean
  /** Already-active request-bound lease; the provider attaches without replaying room-join. */
  editorLease: EditorCollaborationLease
  /** Content used to seed the shared doc on first bootstrap (the note text). */
  initialEditorState?: InitialEditorStateType
}

/** Shape of the awareness localState each @lexical/yjs client publishes. */
type AwarenessUserState = {
  name?: string
  color?: string
  focusing?: boolean
  anchorPos?: unknown
  focusPos?: unknown
  awarenessData?: { userUuid?: string; deviceId?: string }
}

type AwarenessLike = {
  clientID: number
  getStates(): Map<number, AwarenessUserState>
  on(event: 'change', cb: () => void): void
  off(event: 'change', cb: () => void): void
}

type Props = {
  onRoomTitleChange?(state: import('lexical').EditorState): void
  application: WebApplication
  config: CollaborationConfig
  checklistOwnerLeaseId?: string
  onCanonicalReadyChange?(ready: boolean): void
}

const CollaborationDocumentLifetime: FunctionComponent<{ children: ReactNode }> = ({ children }) => {
  const { yjsDocMap } = useCollaborationContext()
  const pendingDestroyRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (pendingDestroyRef.current !== undefined) {
      clearTimeout(pendingDestroyRef.current)
      pendingDestroyRef.current = undefined
    }
    return () => {
      // Lexical tears down its binding and provider in sibling passive effects.
      // Dispose the documents only after those cleanups have completed. The
      // next setup cancels this timeout during a React StrictMode effect replay.
      pendingDestroyRef.current = setTimeout(() => {
        pendingDestroyRef.current = undefined
        const documents = [...yjsDocMap.values()]
        yjsDocMap.clear()
        for (const document of documents) {
          document.destroy()
        }
      }, 0)
    }
  }, [yjsDocMap])

  return <>{children}</>
}

/**
 * Gives one mounted editor lifetime a private Y.Doc map. The key deliberately
 * changes for a new room/key/lease preparation but remains stable across an
 * ordinary transport reconnect so retained CRDT state can merge after rejoin.
 */
export const EphemeralLexicalCollaboration: FunctionComponent<{
  lifetimeKey: string
  children?: ReactNode
}> = ({ lifetimeKey, children }) => (
  <LexicalCollaboration key={lifetimeKey}>
    <CollaborationDocumentLifetime>{children}</CollaborationDocumentLifetime>
  </LexicalCollaboration>
)

/**
 * Mounted only after SuperCollaborationPlugin receives an exact-note capability,
 * a request-bound editor lease, and a non-extractable room key derived from
 * client-only shared-vault material. Other states retain ordinary encrypted
 * persistence/sync without mounting a relay provider.
 */
const AvailableSuperCollaborationPlugin: FunctionComponent<Props> = ({
  application,
  config,
  checklistOwnerLeaseId,
  onCanonicalReadyChange,
  onRoomTitleChange,
}) => {
  const [editor] = useLexicalComposerContext()
  const syncResumeCursors = useCallback<SyncCursorPositionsFn>((binding, provider, options) => {
    cursorTrackingRef.current?.observeBinding?.(binding)
    trackEditorResumeCollaboration(binding, provider)
    syncCollaborationSelectionGeometry(binding, provider, options)
  }, [])
  const effectiveChecklistOwnerLeaseId = checklistOwnerLeaseId ?? config.editorLease.requestId
  const channel = useMemo(() => createGatewayCollabChannel(application), [application])

  // The CollaborationPlugin owns the provider lifecycle; we capture the live
  // instance here so a sibling effect can mirror its awareness into the
  // app-wide PresenceRegistry that the sidebar reads.
  const providerRef = useRef<EncryptedYjsProvider | null>(null)
  const providerReadinessDisposerRef = useRef<(() => void) | null>(null)
  const providerDurabilityDisposerRef = useRef<(() => void) | null>(null)
  const providerDocumentDisposerRef = useRef<(() => void) | null>(null)
  const providerSaverDisposerRef = useRef<(() => void) | null>(null)
  const titleRef = useRef<ReturnType<typeof bindRoomTitle> | undefined>(undefined)
  const providerAuthorDisposerRef = useRef<(() => void) | null>(null)
  const cursorsContainerRef = useRef<HTMLDivElement | null>(null)
  const cursorTrackingRef = useRef<ReturnType<typeof createCollaborationCursorTracking> | null>(null)
  const pendingProviderDestroyRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (pendingProviderDestroyRef.current !== undefined) {
      clearTimeout(pendingProviderDestroyRef.current)
      pendingProviderDestroyRef.current = undefined
    }
    return () => {
      // Lexical's own cleanup calls reconnectable disconnect(). Defer the
      // irreversible destroy until sibling cleanups complete. A StrictMode
      // setup replay cancels this terminal path before the next macrotask.
      pendingProviderDestroyRef.current = setTimeout(() => {
        pendingProviderDestroyRef.current = undefined
        // Let the saver capture its retained document/proof before the registry
        // and readiness subscriptions are withdrawn.
        providerSaverDisposerRef.current?.()
        providerSaverDisposerRef.current = null
        titleRef.current?.dispose()
        titleRef.current = undefined
        providerAuthorDisposerRef.current?.()
        providerAuthorDisposerRef.current = null
        providerReadinessDisposerRef.current?.()
        providerReadinessDisposerRef.current = null
        providerDurabilityDisposerRef.current?.()
        providerDurabilityDisposerRef.current = null
        providerDocumentDisposerRef.current?.()
        providerDocumentDisposerRef.current = null
        cursorTrackingRef.current?.dispose()
        cursorTrackingRef.current = null
        clearEditorResumeCollaboration(editor)
        onCanonicalReadyChange?.(false)
        providerRef.current?.destroy()
        providerRef.current = null
      }, 0)
    }
  }, [editor, onCanonicalReadyChange])

  const providerFactory = useMemo(() => {
    return (id: string, yjsDocMap: Map<string, Doc>): Provider => {
      let doc = yjsDocMap.get(id)
      if (!doc) {
        doc = new Y.Doc()
        yjsDocMap.set(id, doc)
      }

      const cipher = createCollaborationRoomCipher(
        config.roomKey,
        config.roomEpoch,
        undefined,
        getCollaborationReplayLedger(application, config.room, config.roomEpoch),
      )

      const registration: { document?: LiveCollaborativeDocument } = {}
      const provider = new EncryptedYjsProvider(
        doc,
        config.room,
        channel,
        cipher,
        undefined,
        config.editorLease.requestId,
        {
          activeLease: config.editorLease,
          shouldBootstrap: config.shouldBootstrap,
          expectedRoomEpoch: config.roomEpoch,
          validateAttachment: config.editorLease.validateAttachment,
          reactivate: config.editorLease.reactivate,
          onFatal: config.editorLease.fail,
          onBootstrapRetry: config.editorLease.retryBootstrap,
          ...(config.editorLease.setProviderCanonicalOwnership
            ? {
                setCanonicalOwnership: (active: boolean) =>
                  config.editorLease.setProviderCanonicalOwnership?.(active, registration.document),
              }
            : {}),
          onPresenceActivity: (activity) => showCollaborationPresenceActivity(activity, config.userUuid),
        },
      )
      trackEditorResumeProvider(editor, provider)
      let everCanonicalReady = provider.isCanonicalReady()
      providerReadinessDisposerRef.current?.()
      providerReadinessDisposerRef.current = provider.onCanonicalReadyChange((ready) => {
        everCanonicalReady ||= ready
        titleRef.current?.refresh()
        onCanonicalReadyChange?.(ready)
        notifyChecklistMutationBridgeReadiness(application)
      })
      providerDurabilityDisposerRef.current?.()
      providerDurabilityDisposerRef.current = registerChecklistMutationDurabilityFlusher(
        application,
        config.room,
        effectiveChecklistOwnerLeaseId,
        async () => {
          if (!provider.isCanonicalReady() || !provider.isRoomJoined()) {
            throw new Error('The collaboration provider is not mutation-ready.')
          }
          await provider.flush()
          if (!provider.isCanonicalReady() || !provider.isRoomJoined() || provider.getLastSyncFailure()) {
            throw new Error('The collaboration provider could not flush this checklist update.')
          }
        },
        () => provider.isCanonicalReady() && provider.isRoomJoined(),
      )
      // What the rest of the app may know of this document: its epoch, how much it holds, and
      // when that changes. It is how a stored revision of the note is told from the document.
      const sharedDocument = doc
      providerAuthorDisposerRef.current?.()
      const authorship = config.userUuid
        ? trackCollaborationLastEditor(sharedDocument, { userUuid: config.userUuid, name: config.username }, () =>
            provider.isCanonicalReady(),
          )
        : undefined
      providerAuthorDisposerRef.current = authorship?.dispose ?? null
      providerDocumentDisposerRef.current?.()
      registration.document = {
        lastEditor: () => authorship?.read(),
        epoch: config.roomEpoch,
        state: () => {
          const ready = provider.isCanonicalReady()
          everCanonicalReady ||= ready
          return ready ? documentStateOf(sharedDocument) : undefined
        },
        retainedState: () => {
          everCanonicalReady ||= provider.isCanonicalReady()
          return everCanonicalReady ? documentStateOf(sharedDocument) : undefined
        },
        subscribe: (listener) => {
          sharedDocument.on('update', listener)
          return () => sharedDocument.off('update', listener)
        },
      }
      providerDocumentDisposerRef.current = CollaborativeDocumentRegistry.set(config.room, registration.document)
      titleRef.current?.dispose()
      const title = bindRoomTitle(
        application,
        config.room,
        () => {
          const identity = provider.getActiveEditorLeaseIdentity()
          return identity?.roomEpoch === config.roomEpoch ? identity.leaseId : undefined
        },
        doc,
        () => provider.isCanonicalReady() && provider.isRoomJoined(),
        () => editor.isEditable(),
        () => {
          // A single Yjs update may also contain body edits. Let the binding
          // finish applying them before reading the Lexical snapshot.
          queueMicrotask(() => {
            if (titleRef.current?.refresh === title.refresh && provider.isCanonicalReady()) {
              onRoomTitleChange?.(editor.getEditorState())
            }
          })
        },
      )
      const stopEditing = editor.registerEditableListener(title.refresh)
      titleRef.current = {
        ...title,
        dispose: () => {
          stopEditing()
          title.dispose()
        },
      }
      providerRef.current = provider
      providerSaverDisposerRef.current?.()
      providerSaverDisposerRef.current = installCollaborationSaver(
        application,
        config.room,
        config.userUuid,
        config.editorLease.requestId,
        provider,
        config.roomEpoch,
      )
      cursorTrackingRef.current?.dispose()
      cursorTrackingRef.current = createCollaborationCursorTracking(
        provider,
        editor,
        () => cursorsContainerRef.current,
        config.userUuid,
      )
      return cursorTrackingRef.current.provider
    }
  }, [
    application,
    channel,
    editor,
    config.editorLease,
    config.room,
    config.roomEpoch,
    config.roomKey,
    config.shouldBootstrap,
    config.userUuid,
    config.username,
    effectiveChecklistOwnerLeaseId,
    onCanonicalReadyChange,
    onRoomTitleChange,
  ])

  const awarenessData = useMemo(
    () => (config.userUuid ? { userUuid: config.userUuid, deviceId: collaborationDeviceId() } : undefined),
    [config.userUuid],
  )

  useEffect(() => {
    const provider = providerRef.current
    if (!provider || !config.userUuid) {
      return
    }
    return bridgeAssistantPresence(
      provider.awareness as unknown as AssistantActivityAwareness,
      config.room,
      config.userUuid,
    )
  }, [config.room, config.roomEpoch, config.userUuid])

  useEffect(() => {
    const provider = providerRef.current
    if (provider) {
      return bindSheetAwareness(editor, provider.awareness as unknown as Awareness)
    }
    return undefined
  }, [editor, config.room, config.roomEpoch])

  // Mirror live awareness (who else has this note open) into the registry so the
  // presence sidebar can show genuinely-online collaborators. Excludes the local
  // client; clears the room on unmount.
  useEffect(() => {
    const provider = providerRef.current
    if (!provider) {
      return
    }
    const awareness = provider.awareness as unknown as AwarenessLike
    const room = config.room

    // Who is typing is read off the edits this client applies and the carets in awareness;
    // the tracker calls back when a peer STOPS typing, which no inbound frame announces.
    const activity = new PeerActivityTracker(() => publish())

    function publish(): void {
      const peers: PresentPeer[] = []
      const present = new Set<number>()
      awareness.getStates().forEach((state, clientId) => {
        if (peers.length >= MAX_PRESENT_PEERS_PER_ROOM) {
          return
        }
        if (clientId === awareness.clientID) {
          return
        }
        if (!state || (!state.name && !state.awarenessData?.userUuid)) {
          return
        }
        present.add(clientId)
        activity.observeCaret(clientId, state.anchorPos, state.focusPos)
        peers.push({
          userUuid: state.awarenessData?.userUuid,
          deviceId: state.awarenessData?.deviceId,
          name: state.name ?? '',
          color: state.color ?? '#888888',
          clientId,
          ...(typeof state.focusing === 'boolean' ? { focusing: state.focusing } : {}),
          ...activity.describe(clientId),
        })
      })
      activity.retain(present)
      PresenceRegistry.setPeers(room, peers)
    }

    const stopObservingEdits = provider.onPeerEdit((clientId) => activity.noteEdit(clientId))
    awareness.on('change', publish)
    publish()

    return () => {
      stopObservingEdits()
      awareness.off('change', publish)
      activity.dispose()
      PresenceRegistry.clearRoom(room)
    }
    // Re-bind when the room changes (a new provider is created per room).
  }, [config.room])

  return (
    <>
      {/* Lexical portals its own inner cursor div here. Its offsetParent is this
          fixed outer div, giving the renderer viewport coordinates. */}
      {createPortal(
        <div
          ref={cursorsContainerRef}
          aria-hidden="true"
          style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 10, visibility: 'hidden' }}
        />,
        document.body,
      )}
      <CollaborationPlugin
        id={config.room}
        providerFactory={providerFactory}
        shouldBootstrap={config.shouldBootstrap}
        initialEditorState={config.initialEditorState}
        username={config.username}
        cursorColor={config.cursorColor}
        awarenessData={awarenessData}
        cursorsContainerRef={cursorsContainerRef}
        syncCursorPositionsFn={syncResumeCursors}
      />
    </>
  )
}

/**
 * Fail-closed entry point. The note-level caller supplies a freshly prepared
 * non-extractable room key and exact-note capability; this final runtime check
 * prevents construction where WebCrypto itself is unavailable.
 */
export const SuperCollaborationPlugin: FunctionComponent<Props> = (props) => {
  if (!getSuperCollaborationAvailability().available) {
    return null
  }

  const lifetimeKey = `${props.config.room}:${props.config.roomEpoch}:${props.config.editorLease.requestId}`
  return (
    <EphemeralLexicalCollaboration lifetimeKey={lifetimeKey}>
      <AvailableSuperCollaborationPlugin {...props} />
    </EphemeralLexicalCollaboration>
  )
}
