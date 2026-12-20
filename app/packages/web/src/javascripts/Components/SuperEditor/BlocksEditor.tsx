import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { FocusEvent, FunctionComponent, useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { ClearEditorPlugin } from '@lexical/react/LexicalClearEditorPlugin'
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'
import { TablePlugin } from '@lexical/react/LexicalTablePlugin'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HashtagPlugin } from '@lexical/react/LexicalHashtagPlugin'
import SuperHistoryPlugin from './Plugins/HistoryPlugin/SuperHistoryPlugin'
import ConfiguredFormattingPlugin from './Plugins/ConfiguredFormattingPlugin'
import { DocumentPages } from './Layout/DocumentPages'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { CrossReferencesPlugin } from './References/CrossReferencesPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { EditorState, LexicalEditor } from 'lexical'
import { SNNote } from '@standardrednotes/snjs'
import { CommentsPlugin } from './Plugins/CommentsPlugin/CommentsPlugin'
import HorizontalRulePlugin from './Plugins/HorizontalRulePlugin'
import CollapsiblePlugin from './Plugins/CollapsiblePlugin'
import FootnotePlugin from './Plugins/FootnotePlugin/FootnotePlugin'
import BookmarkPlugin from './Plugins/BookmarkPlugin/BookmarkPlugin'
import FoldablePlugin from './Plugins/FoldablePlugin/FoldablePlugin'
import DraggableBlockPlugin from './Plugins/DraggableBlockPlugin'
import CodeHighlightPlugin from './Plugins/CodeHighlightPlugin'
import { TabIndentationPlugin } from './Plugins/TabIndentationPlugin'
import { ChecklistTotalsPlugin } from './Checklist/ChecklistTotalsPlugin'
import { PasteFeedbackPlugin } from './Plugins/PasteFeedbackPlugin'
import { createFlushableDebounce, handleEditorChange } from './Utils'
import { SuperEditorContentId } from './Constants'
import { classNames } from '@standardrednotes/utils'
import { MarkdownTransformers } from './MarkdownTransformers'
import { RemoveBrokenTablesPlugin, TableWidgetLayoutPlugin } from './Plugins/TablePlugin'
import TableFilterPlugin from './Plugins/TableFilterPlugin/TableFilterPlugin'
import TableActionMenuPlugin from './Plugins/TableCellActionMenuPlugin'
import ToolbarPlugin from './Plugins/ToolbarPlugin/ToolbarPlugin'
import ListStylePlugin from './Plugins/ListStylePlugin/ListStylePlugin'
import BlockStylePlugin from './Plugins/BlockStylePlugin'
import NoteSelectionPlugin from './Plugins/NoteSelectionPlugin'
import { useMediaQuery, MutuallyExclusiveMediaQueryBreakpoints } from '@/Hooks/useMediaQuery'
import RemoteImagePlugin from './Plugins/RemoteImagePlugin/RemoteImagePlugin'
import CodeOptionsPlugin from './Plugins/CodeOptionsPlugin/CodeOptions'
import { SearchPlugin } from './Plugins/SearchPlugin/SearchPlugin'
import AutoLinkPlugin from './Plugins/AutoLinkPlugin/AutoLinkPlugin'
import DatetimePlugin from './Plugins/DateTimePlugin/DateTimePlugin'
import PasswordPlugin from './Plugins/PasswordPlugin/PasswordPlugin'
import { CheckListPlugin } from './Plugins/CheckListPlugin'
import EditorElementContextMenu from './Plugins/EditorElementContextMenu'
import GoogleDocsPastePlugin from './Plugins/GoogleDocsPastePlugin/GoogleDocsPastePlugin'
import MultiCursorPlugin from './Plugins/MultiCursorPlugin/MultiCursorPlugin'
import AutoPairPlugin from './Plugins/AutoPairPlugin/AutoPairPlugin'
import FormattingMarksPlugin from './Plugins/FormattingMarksPlugin/FormattingMarksPlugin'
import { FormatPainterPlugin } from './Plugins/FormatPainterPlugin'
import { SuperCollaborationPlugin, CollaborationConfig } from './Collaboration/CollaborationPlugin'
import NavigationSidebar from './Plugins/NavigationSidebarPlugin/NavigationSidebarPlugin'
import { WebApplication } from '@/Application/WebApplication'
import { CollaborationEditabilityPlugin } from './Collaboration/CollaborationEditabilityPlugin'
import { isInteractiveChecklistEditorOwner } from './Checklist/ChecklistOwnerMode'
import { AssistantStructuralBridgePlugin } from './Plugins/AssistantStructuralBridgePlugin'
import { AssistantChangeDecorationsPlugin } from './Plugins/AssistantChangeDecorationsPlugin'
import { EditorResumePlugin } from './Plugins/EditorResume/EditorResumePlugin'
import { editorResumeStorageKey } from './Plugins/EditorResume/EditorResumeStorage'
import { CommentsSidebar } from './CommentsSidebar'
import { NoteViewPreferencesBridge } from './View/ViewRibbon'
import { EditorNavigationAids } from './Plugins/EditorNavigationAids/EditorNavigationAids'
import { useEditorBehavior } from '@/View/editorBehavior'
import { useTrackedChanges } from './Review/useTrackedChanges'
import { TrackedChangesDock } from './Review/TrackedChangesDock'

type BlocksEditorProps = {
  /** Exact note lifetime owned by this composer; required for aggregate todo mutations. */
  noteUuid?: string
  commentNote?: SNNote
  /**
   * Standard Red Notes (last-edit-loss fix): `bypassDebounce` is true ONLY when the
   * change originates from a lifecycle flush (note-switch/unmount/blur/logout/unload),
   * signalling the save path to skip the 700ms sync debounce so the edit is dirtied +
   * persisted immediately. Normal typing omits it (preserves the typing-freeze fix).
   */
  onChange?: (value: string, preview: string, bypassDebounce?: boolean) => void
  onSerializePendingChange?: (pending: boolean) => void
  className?: string
  children?: React.ReactNode
  previewLength?: number
  spellcheck?: boolean
  ignoreFirstChange?: boolean
  readonly?: boolean
  preparingRoom?: boolean
  retainToolbar?: boolean
  onFocus?: (event: FocusEvent) => void
  onBlur?: (event: FocusEvent) => void
  /** When set, enables live co-editing (opt-in; shared-vault notes only). */
  collaboration?: CollaborationConfig
  application?: WebApplication
  /**
   * Standard Red Notes (last-edit-loss fix): register the editor's debounce control
   * with the owner (SuperEditor -> NoteViewController + the beforeunload hook) so
   * lifecycle code can (a) detect a serialize mid-debounce and (b) force-flush it
   * before the controller/tab is torn down. Returns an unregister disposer.
   */
  registerDebounceControl?: (control: { flush: () => void; hasPending: () => boolean }) => () => void
  checklistOwnerLeaseId?: string
  persistChanges?: () => Promise<void>
  backgroundOwner?: boolean
  isChecklistOwnerActive?: () => boolean
  onChecklistOwnerReady?: () => void
}

export const BlocksEditor: FunctionComponent<BlocksEditorProps> = ({
  noteUuid,
  commentNote,
  onChange,
  onSerializePendingChange,
  className,
  children,
  previewLength,
  spellcheck,
  ignoreFirstChange = false,
  readonly,
  preparingRoom = false,
  retainToolbar = false,
  onFocus,
  onBlur,
  collaboration,
  application,
  registerDebounceControl,
  checklistOwnerLeaseId,
  persistChanges,
  backgroundOwner = false,
  isChecklistOwnerActive,
  onChecklistOwnerReady,
}) => {
  const { t } = useTranslation('editor')
  const interactiveOwner = isInteractiveChecklistEditorOwner(backgroundOwner)
  const { localMultiCursorEnabled, formBuilderEnabled } = useEditorBehavior(interactiveOwner ? application : undefined)
  const [didIgnoreFirstChange, setDidIgnoreFirstChange] = useState(false)
  const collaborationLifetimeKey = collaboration
    ? `${collaboration.room}:${collaboration.editorLease.requestId}`
    : undefined
  const [readyCollaborationLifetime, setReadyCollaborationLifetime] = useState<string | undefined>()
  const collaborationCanonicalReady =
    collaborationLifetimeKey === undefined || readyCollaborationLifetime === collaborationLifetimeKey
  const trackedChanges = useTrackedChanges({
    application,
    note: interactiveOwner ? commentNote : undefined,
    ready: !preparingRoom && collaborationCanonicalReady,
    readonly,
    name: collaboration?.username,
  })

  const handleCanonicalReadyChange = useCallback(
    (ready: boolean) => {
      setReadyCollaborationLifetime((current) => {
        if (ready) {
          return collaborationLifetimeKey
        }
        return current === collaborationLifetimeKey ? undefined : current
      })
    },
    [collaborationLifetimeKey],
  )

  /**
   * Standard Red Notes (FIX 1): serializing the whole document
   * (JSON.stringify(editorState.toJSON())) is O(doc-size) and previously ran on
   * EVERY change, freezing typing on large (e.g. 500KB) notes. We DEBOUNCE the
   * serialize/onChange with a trailing timer so rapid typing serializes at most
   * once per window. Correctness is preserved by FLUSHING any pending serialize
   * on blur and on unmount, so the latest content is always captured before
   * save/blur and no trailing edit is lost.
   */
  const SerializeDebounceMs = 350
  // Live rooms must checkpoint during sustained typing, not only after a pause.
  const collaborationRef = useRef(collaboration)
  collaborationRef.current = collaboration
  // Refs keep the debounced serialize stable across renders while always reading
  // the current onChange/previewLength.
  const onChangeRef = useRef(onChange)
  const serializeStatus = useRef(onSerializePendingChange)
  serializeStatus.current = onSerializePendingChange
  const previewLengthRef = useRef(previewLength)
  onChangeRef.current = onChange
  previewLengthRef.current = previewLength

  /**
   * Standard Red Notes (last-edit-loss fix): when the pending serialize is FLUSHED at
   * a lifecycle boundary (note-switch/unmount/blur/logout/unload) we forward
   * bypassDebounce=true to onChange so the save path skips the 700ms sync debounce and
   * the edit is dirtied + persisted immediately. Set true only for the duration of a
   * lifecycle flush; the normal trailing fire keeps it false (preserves typing perf).
   */
  const flushShouldBypassRef = useRef(false)

  const debouncedSerializeRef = useRef(
    createFlushableDebounce(
      (editorState: EditorState) => {
        const bypass = flushShouldBypassRef.current
        editorState.read(() => {
          handleEditorChange(editorState, previewLengthRef.current, (value, previewText) => {
            onChangeRef.current?.(value, previewText, bypass)
          })
        })
        serializeStatus.current?.(false)
      },
      SerializeDebounceMs,
      () => (collaborationRef.current ? SerializeDebounceMs : undefined),
    ),
  )

  // A rename changes the encrypted room even when Lexical's body is idle.
  const queueTitleCheckpoint = useCallback((state: EditorState) => {
    debouncedSerializeRef.current(state)
    serializeStatus.current?.(debouncedSerializeRef.current.hasPending())
  }, [])

  // Flush the pending serialize, forwarding bypassDebounce so the lifecycle save is
  // immediate. The flag is reset afterwards so a later natural trailing fire debounces.
  const flushWithBypass = useCallback(() => {
    flushShouldBypassRef.current = true
    try {
      debouncedSerializeRef.current.flush()
    } finally {
      flushShouldBypassRef.current = false
    }
  }, [])

  const persistCanonicalEditorState = useCallback((editorState: EditorState) => {
    // The provider's correlated/bootstrap snapshot may have updated Lexical
    // while OnChange was deliberately gated. Persist that exact visible state
    // immediately so it survives even if the originating peer disappears before
    // its own save debounce. This is a read only operation on Lexical/Yjs.
    editorState.read(() => {
      handleEditorChange(editorState, previewLengthRef.current, (value, previewText) => {
        onChangeRef.current?.(value, previewText, true)
      })
    })
  }, [])

  /**
   * Standard Red Notes (last-edit-loss fix): expose the debounce's flush + hasPending
   * to the owner (SuperEditor -> NoteViewController, and the beforeunload hook) so
   * lifecycle code can detect a mid-debounce edit and force it through the save path
   * before teardown. Re-registers if the callback identity changes.
   */
  useEffect(() => {
    if (!registerDebounceControl || preparingRoom) {
      return
    }
    const debounced = debouncedSerializeRef.current
    return registerDebounceControl({
      flush: flushWithBypass,
      hasPending: () => debounced.hasPending(),
    })
  }, [registerDebounceControl, flushWithBypass, preparingRoom])

  const handleChange = useCallback(
    (editorState: EditorState, _editor: LexicalEditor) => {
      // Lexical emits binding/bootstrap changes as well as user changes. Until
      // the provider has proved canonical state, neither kind may enter the
      // ordinary encrypted note-save debounce: doing so could persist an empty
      // or partially typed pre-bootstrap document over the real note.
      if (!collaborationCanonicalReady) {
        return
      }
      if (ignoreFirstChange && !didIgnoreFirstChange) {
        setDidIgnoreFirstChange(true)
        return
      }

      // Always remember the latest state; the trailing flush serializes it.
      debouncedSerializeRef.current(editorState)
      serializeStatus.current?.(debouncedSerializeRef.current.hasPending())
    },
    [collaborationCanonicalReady, ignoreFirstChange, didIgnoreFirstChange],
  )

  // Flush any pending serialize when the editor loses focus so a save triggered
  // by blur never loses the last keystrokes. Bypass the sync debounce so the blur
  // save is immediate.
  const handleBlur = useCallback(
    (event: FocusEvent) => {
      flushWithBypass()
      onBlur?.(event)
    },
    [onBlur, flushWithBypass],
  )

  // Flush on unmount so an in-flight debounced edit is captured (and the timer is
  // not left dangling) when the editor is torn down.
  useEffect(() => {
    return () => {
      flushWithBypass()
    }
  }, [flushWithBypass])

  /**
   * Standard Red Notes (last-edit-loss fix — beforeunload best-effort): beforeunload
   * cannot await async work, so on tab close/reload we SYNCHRONOUSLY flush the pending
   * serialize with the sync debounce BYPASSED. That dirties the item and initiates the
   * local IDB save synchronously, maximizing the chance it persists and making the
   * native unsaved-changes warning (driven by useUnsavedChangesWarning) accurate. A
   * truly last-instant edit may still not finish its async IDB write before the tab
   * dies — accepted; this is a large improvement over the prior silent no-op loss.
   */
  useEffect(() => {
    if (!interactiveOwner) {
      return
    }
    const handleBeforeUnload = () => {
      flushWithBypass()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [flushWithBypass, interactiveOwner])

  const [floatingAnchorElem, setFloatingAnchorElem] = useState<HTMLDivElement | null>(null)

  const onRef = (_floatingAnchorElem: HTMLDivElement) => {
    if (_floatingAnchorElem !== null) {
      setFloatingAnchorElem(_floatingAnchorElem)
    }
  }

  const isMobile = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const toolbar = (
    <ToolbarPlugin
      key="editor-ribbon"
      noteUuid={noteUuid}
      note={commentNote}
      flushChanges={flushWithBypass}
      retainWhileReadonly={retainToolbar}
      readonly={readonly}
      contentReady={!preparingRoom && collaborationCanonicalReady}
      trackedChanges={interactiveOwner ? trackedChanges : undefined}
      formBuilderEnabled={interactiveOwner && formBuilderEnabled}
    />
  )
  if (preparingRoom) {
    if (!interactiveOwner) {
      return null
    }
    return (
      <>
        {!isMobile && toolbar}
        <SkeletonList
          className="flex-grow p-4"
          rowClassName="even:w-4/5"
          label={t('noteEditorEncryptedLoading', { defaultValue: 'Loading encrypted note…' })}
        />
        {isMobile && toolbar}
      </>
    )
  }

  if (!interactiveOwner) {
    return (
      <>
        <ListPlugin />
        <OnChangePlugin onChange={handleChange} ignoreSelectionChange={true} />
        <CollaborationEditabilityPlugin
          editable={!readonly && collaborationCanonicalReady}
          canonicalReady={collaborationCanonicalReady}
          collaborationLifetimeKey={collaborationLifetimeKey}
          onCanonicalState={persistCanonicalEditorState}
        />
        {collaboration && application ? (
          <SuperCollaborationPlugin
            application={application}
            config={collaboration}
            checklistOwnerLeaseId={checklistOwnerLeaseId}
            onRoomTitleChange={queueTitleCheckpoint}
            onCanonicalReadyChange={handleCanonicalReadyChange}
          />
        ) : (
          <SuperHistoryPlugin />
        )}
        <CheckListPlugin
          noteUuid={noteUuid}
          ownerLeaseId={checklistOwnerLeaseId}
          flushChanges={flushWithBypass}
          persistChanges={persistChanges}
          ownerRole="detached"
          isOwnerActive={isChecklistOwnerActive}
          onOwnerReady={onChecklistOwnerReady}
        />
        {children}
      </>
    )
  }

  return (
    <>
      {noteUuid && application && (
        <EditorResumePlugin
          storageKey={editorResumeStorageKey(
            application.identifier,
            application.sessions.getUser()?.uuid ?? 'offline',
            noteUuid,
          )}
          ready={collaborationCanonicalReady && (!readonly || Boolean(collaboration))}
        />
      )}
      {noteUuid && <AssistantStructuralBridgePlugin noteUuid={noteUuid} />}
      {noteUuid && <AssistantChangeDecorationsPlugin noteUuid={noteUuid} />}
      {!isMobile && toolbar}
      <CommentsPlugin note={commentNote} />
      {/*
        Standard Red Notes: dock the on-screen navigation sidebar (Word-style
        outline of headings + bookmarks) to the LEFT of the editor content. The
        inner `relative min-h-0 flex-grow` wrapper is preserved verbatim —
        `#blocks-editor` height and the `.editor` floatingAnchorElem (used by the
        Draggable-block / Table-action-menu floating plugins) depend on it. The
        sidebar renders null when hidden or on mobile.
      */}
      <div className="relative flex min-h-0 flex-grow flex-row overflow-hidden">
        <NavigationSidebar noteUuid={noteUuid} />
        <EditorNavigationAids noteUuid={noteUuid}>
          <DocumentPages noteUuid={noteUuid}>
            <RichTextPlugin
              contentEditable={
                <div id="blocks-editor" className="editor-scroller h-full min-h-0">
                  <div className="editor z-0 overflow-hidden" ref={onRef}>
                    <ContentEditable
                      id={SuperEditorContentId}
                      data-assistant-note-uuid={noteUuid}
                      className={classNames(
                        // pointer-coarse:overscroll-y-contain — on iOS a swipe that reaches the
                        // end of the note otherwise chains to the page, which the keyboard has
                        // made pannable, and the whole app slides instead of the note bouncing.
                        'ContentEditable__root relative overflow-y-auto p-4 text-(length:--font-size) leading-(--line-height) focus:shadow-none focus:outline-none pointer-coarse:overscroll-y-contain',
                        className,
                      )}
                      spellCheck={spellcheck}
                      onFocus={onFocus}
                      onBlur={handleBlur}
                    />
                    <div className="search-highlight-container pointer-events-none absolute top-0 left-0 h-full w-full" />
                  </div>
                </div>
              }
              placeholder={
                <div className="text-passive-1 pointer-events-none absolute start-4 top-4 text-(length:--font-size)">
                  <Trans
                    t={t}
                    i18nKey="editorCommandPlaceholder"
                    components={{ slash: <kbd className="bg-passive-4-opacity-variant rounded p-0.5" /> }}
                  />
                </div>
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
          </DocumentPages>
        </EditorNavigationAids>
        {commentNote && <CommentsSidebar note={commentNote} />}
        {commentNote && trackedChanges.open && <TrackedChangesDock note={commentNote} controls={trackedChanges} />}
      </div>
      {noteUuid && <NoteViewPreferencesBridge noteUuid={noteUuid} />}
      {isMobile && toolbar}
      <ListPlugin />
      <ListStylePlugin />
      <BlockStylePlugin />
      <NoteSelectionPlugin />
      <MarkdownShortcutPlugin transformers={MarkdownTransformers} />
      <TablePlugin hasCellMerge hasHorizontalScroll />
      <TableWidgetLayoutPlugin />
      <OnChangePlugin onChange={handleChange} ignoreSelectionChange={true} />
      <CollaborationEditabilityPlugin
        editable={!readonly && collaborationCanonicalReady}
        canonicalReady={collaborationCanonicalReady}
        collaborationLifetimeKey={collaborationLifetimeKey}
        onCanonicalState={persistCanonicalEditorState}
      />
      {collaboration && application ? (
        <SuperCollaborationPlugin
          application={application}
          config={collaboration}
          checklistOwnerLeaseId={checklistOwnerLeaseId}
          onRoomTitleChange={queueTitleCheckpoint}
          onCanonicalReadyChange={handleCanonicalReadyChange}
        />
      ) : (
        <SuperHistoryPlugin />
      )}
      <HorizontalRulePlugin />
      <ClearEditorPlugin />
      <CheckListPlugin
        noteUuid={noteUuid}
        ownerLeaseId={checklistOwnerLeaseId}
        flushChanges={flushWithBypass}
        persistChanges={persistChanges}
        ownerRole="interactive"
        isOwnerActive={isChecklistOwnerActive}
        onOwnerReady={onChecklistOwnerReady}
      />
      <CodeHighlightPlugin />
      <EditorElementContextMenu key={noteUuid} noteUuid={noteUuid} flushChanges={flushWithBypass} />
      {application && interactiveOwner && <ConfiguredFormattingPlugin keyboardService={application.keyboardService} />}
      <LinkPlugin />
      <CrossReferencesPlugin noteUuid={noteUuid} />
      <HashtagPlugin />
      <CollapsiblePlugin />
      <FootnotePlugin />
      <BookmarkPlugin />
      <FoldablePlugin />
      <TabIndentationPlugin />
      <ChecklistTotalsPlugin />
      <PasteFeedbackPlugin />
      <RemoveBrokenTablesPlugin />
      {/*
        Mounted unconditionally, read-only notes included: a persisted filter is
        synced, so a reader who did not set it still has to be told that rows are
        hidden. The plugin suppresses its own editing affordances when the editor
        is not editable and keeps only the disclosure.
      */}
      <TableFilterPlugin />
      <RemoteImagePlugin />
      <CodeOptionsPlugin />
      <SearchPlugin />
      <DatetimePlugin />
      <PasswordPlugin />
      <AutoLinkPlugin />
      <GoogleDocsPastePlugin />
      <MultiCursorPlugin key={noteUuid} enabled={localMultiCursorEnabled && !readonly && collaborationCanonicalReady} />
      <AutoPairPlugin />
      <FormattingMarksPlugin />
      <FormatPainterPlugin />
      {!readonly && floatingAnchorElem && (
        <>
          <DraggableBlockPlugin anchorElem={floatingAnchorElem} />
          <TableActionMenuPlugin anchorElem={floatingAnchorElem} cellMerge />
        </>
      )}
      {children}
    </>
  )
}
