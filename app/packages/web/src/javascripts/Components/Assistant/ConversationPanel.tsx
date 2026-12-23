import { getAssistantCopy, useAssistantCopy, type AssistantCopy } from './useAssistantCopy'
import { englishAssistantCopy } from '@/Assistant/assistantCopy'
import i18n from '@/Internationalization/i18n'
import Spinner from '@/Components/Spinner/Spinner'
import { AssistantPresence } from '@/Assistant/assistantPresence'
import {
  AssistantChatStorageError,
  assistantChatStorageMessage,
  type AssistantChatStorageFailure,
  type AssistantSharedChatBinding,
} from '@/Assistant/assistantSyncedChats'
import { formatChatStorageDiagnostic } from '@/Assistant/assistantChatStorageFailure'
import { reportAssistantHistoryFailure, reportAssistantHistoryRecovery } from '@/Assistant/assistantHistoryDiagnostics'
import { changedAssistantMessageIds } from '@/Assistant/assistantMessageRevisions'
import {
  AssistantAttachment,
  AssistantAttachmentError,
  type AttachmentFailureKey,
  MAX_ASSISTANT_ATTACHMENTS,
  assertAttachmentBudget,
  attachmentImages,
  attachmentUserText,
  declaredDirectImageSupport,
  prepareAssistantAttachment,
} from '@/Assistant/attachments'
import { AttachmentPreview } from './ComposerAttachments'
import AssistantMessageContent from './AssistantMessageContent'
import AssistantChangeDiff from './AssistantChangeDiff'
import { useAssistantAutoScroll } from './useAssistantAutoScroll'
import AssistantActivityGroup from './AssistantActivityGroup'
import { AssistantActionNotAllowedError } from '@/Assistant/AssistantActionNotAllowedError'
import {
  AssistantChatSendError,
  isAssistantChatErrorKey,
  renderAssistantChatError,
  type AssistantChatErrorKey,
} from '@/Assistant/assistantChatFailureCopy'
import { AssistantCompletionError } from '@/Assistant/AssistantCompletionError'
import type { AssistantChatContextSnapshot } from '@/Assistant/assistantDirectiveContext'
import AssistantComposer from './AssistantComposer'
import PersonalModelControls from './PersonalModelControls'
import {
  personalPreferences,
  usePersonalModels,
  resolvePersonalModel,
  type PersonalModel,
} from '@/Assistant/personalChatGPT'
import AssistantModeSelector from './AssistantModeSelector'
import AssistantQuestionCard from './AssistantQuestionCard'
import { useAssistantUserQuestion } from './useAssistantUserQuestion'
import AssistantToolPermissionSelector from './AssistantToolPermissionSelector'
import { useAssistantComposerSync } from './useAssistantComposerSync'
import type { AssistantChatComposerPatch } from '@/Assistant/assistantChatComposerState'
import AssistantTranscriptCopyButton from './AssistantTranscriptCopyButton'
import SaveResearchReport from './SaveResearchReport'
import type { DeepResearchProgress } from '@/Assistant/deepResearch'
import type { AssistantConversationMode } from '@/Assistant/conversationModes'
import { runConversationMode } from '@/Assistant/conversationModeRunner'
import { ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { ApplicationEvent, ContentType, PrefKey, SNNote, isNote, isLitePayload } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { confirmAssistantWebRequest } from './confirmAssistantWebRequest'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import Button from '@/Components/Button/Button'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { AssistantToolCall, ChatMessage as AgentChatMessage, Provider, ToolExecutionOutcome } from '@/Assistant/types'
import { run } from '@/Assistant/agent'
import { achievements, METRICS } from '@/Achievements'
import { AssistantTools, AssistantToolContext, TodoItem, TOOL_DEFINITIONS } from '@/Assistant/tools'
import { ASSISTANT_SYSTEM_PROMPT, SUB_AGENT_SYSTEM_PROMPT, wrapUntrustedNoteContext } from '@/Assistant/prompts'
import { composeSystemPromptWithPersona, getAssistantAccountScope, getPersona } from '@/Assistant/personaSettings'
import ContextSelector from './ContextSelector'
import AssistantUsageMeter from './AssistantUsageMeter'
import AssistantNoticeDismissal from './AssistantNoticeDismissal'
import { AssistantUsageResponse, TokenWindowUsage } from '@/Assistant/usageMeter'
import {
  accumulateChatTokenUsage,
  EMPTY_CHAT_TOKEN_USAGE,
  observeProviderTokenUsage,
} from '@/Assistant/usageMeterProvider'
import {
  AssistantContextSelection,
  assistantContextOwnerKey,
  buildContextForSelection,
  resolveContextNoteUuids,
  captureAssistantTextSelection,
} from '@/Assistant/assistantContextSource'
import {
  resolveActiveProfileOverrides,
  buildAssistantProvider,
  getSelectionAIAvailability,
} from '@/Assistant/selectionActions'
import {
  AssistantChatHistoryCheckpoint,
  PersistedAssistantMessage,
  type AssistantActivityOmittedCounts,
  createAssistantChatHistoryCheckpoint,
  persistAssistantChatHistoryStrict,
  sanitizeAssistantChatMessages,
  readAssistantChatHistoryResult,
} from '@/Assistant/assistantChatHistory'
import { getMaxRunTimeMs, loadSamplingSettings } from '@/Assistant/samplingSettings'
import {
  canPreflightAutoAllow,
  legacyConfirmBeforeWriteForMode,
  reviewAssistantAction,
  shouldConfirmAssistantTool,
  AssistantActionReviewReason,
  AssistantToolPermissionMode,
} from '@/Assistant/assistantActionReview'
import {
  describeAssistantTool,
  describeAssistantToolConfirmation,
  AssistantToolConfirmation,
  isIrreversibleAssistantTool,
} from '@/Assistant/assistantPresentation'
import {
  persistAssistantContextScope,
  persistAssistantNoticeDismissed,
  readAssistantContextScope,
  readAssistantNoticeDismissed,
  readAssistantNoticeReminderAt,
  AssistantNoticeDismissal as NoticeDismissalChoice,
  ASSISTANT_DATA_EXPOSURE_NOTICE_KEY,
} from '@/Assistant/assistantLocalSettings'
import { createAssistantTextDeltaBatcher } from '@/Assistant/assistantTextDeltaBatcher'
import { boundProviderHistory, DEFAULT_PROVIDER_HISTORY_CHARACTER_BUDGET } from '@/Assistant/providerHistory'
import {
  AssistantChatDirective,
  assistantDirectiveTargetInstructions,
  parseAssistantDirectivePrompt,
} from '@/Assistant/assistantDirectives'
import {
  assistantSessionPrincipalMatches,
  captureAssistantSessionPrincipal,
} from '@/Assistant/assistantSessionPrincipal'
import {
  AssistantNoteChange,
  AssistantNoteChangeDirection,
  assistantNoteSnapshotMatches,
  captureAssistantNoteSnapshot,
  flushAssistantNoteEditors,
} from '@/Assistant/assistantNoteChanges'
import { applyAssistantChangeHistory } from '@/Assistant/assistantChangeLedger'
import {
  assistantChangeActionErrorKey,
  type AssistantChangeActionErrorKey,
} from '@/Assistant/assistantChangeActionError'
import AssistantMessageActions from './AssistantMessageActions'
import { acquireAssistantChatRun, AssistantChatRunGuard } from '@/Assistant/assistantChatRunLease'
import {
  acknowledgeAssistantSharedVersions,
  reconcileAssistantSharedMessages,
} from '@/Assistant/assistantSharedHistory'
import { serializeAssistantProvider } from '@/Assistant/serializedProvider'

export type ToolEntry = {
  id: string
  /** Provider ids can repeat between responses; never use this as a UI identity. */
  providerCallId?: string
  name: string
  args: unknown
  /** Static client-generated label restored from the redacted audit record. */
  persistedLabel?: string
  outcome?: ToolExecutionOutcome
  describeFailure?: () => string
  authorization?: {
    decision: 'allow' | 'deny'
    source: 'policy' | 'safety-review' | 'user-once' | 'user-chat'
  }
  noteChange?: AssistantNoteChange
  noteChangePosition?: 'before' | 'after'
  noteChangePending?: boolean
  noteChangeError?: AssistantChangeActionErrorKey
}

type UIMessage =
  | { kind: 'user'; id: string; text: string; steered?: boolean; attachments?: AssistantAttachment[] }
  | {
      kind: 'assistant'
      id: string
      text: string
      tools: ToolEntry[]
      activityOmittedCounts?: AssistantActivityOmittedCounts
      streaming?: boolean
      progressTextLength?: number
    }
  | {
      kind: 'error'
      id: string
      text: string
      errorKey?: AssistantChatErrorKey
      storageFailure?: AssistantChatStorageFailure
      describeError?: () => string | undefined
      // Session only. A ribbon follow-up must keep the original note or excerpt boundary.
      recoveryDirective?: AssistantChatDirective
    }

function localizedChatError(
  id: string,
  key: AssistantChatErrorKey,
  storageFailure?: AssistantChatStorageFailure,
): Extract<UIMessage, { kind: 'error' }> {
  return {
    kind: 'error',
    id,
    text: renderAssistantChatError(key, getAssistantCopy, storageFailure),
    errorKey: key,
    ...(storageFailure ? { storageFailure } : {}),
  }
}

const hydrateAssistantHistory = (history: PersistedAssistantMessage[]): UIMessage[] =>
  history.map((message): UIMessage => {
    if (message.kind === 'assistant') {
      return {
        kind: 'assistant',
        id: message.id,
        text: message.text,
        progressTextLength: message.progressTextLength,
        activityOmittedCounts: message.activityOmittedCounts,
        tools: (message.activities ?? []).map((activity) => {
          const persistedChange = activity.noteChange
          return {
            id: activity.id,
            name: activity.name,
            args: {},
            persistedLabel: activity.label,
            authorization: activity.authorization,
            outcome: activity.outcome,
            ...(persistedChange
              ? {
                  noteChange: {
                    noteUuid: persistedChange.noteUuid,
                    noteTitle: persistedChange.noteTitle,
                    before: persistedChange.before,
                    after: persistedChange.after,
                    patch: persistedChange.patch,
                    addedLines: persistedChange.addedLines,
                    removedLines: persistedChange.removedLines,
                    truncated: persistedChange.truncated,
                  } as AssistantNoteChange,
                  noteChangePosition: persistedChange.position,
                }
              : {}),
          }
        }),
      }
    }
    if (message.kind === 'user') {
      return {
        kind: 'user',
        id: message.id,
        text: message.text,
        steered: message.steered,
        attachments: message.attachments,
      }
    }
    return {
      kind: 'error',
      id: message.id,
      text: message.text,
      errorKey: message.errorKey,
      storageFailure: message.storageFailure,
    }
  })

type ConversationPrompt = {
  attachments?: AssistantAttachment[]
  providerPrompt: string
  directive?: AssistantChatDirective
  mode?: AssistantConversationMode
  context?: AssistantContextSelection
}

// Recovery preserves the originating note scope, mode, draft and attachments.
// Keep retry state local to this chat session, outside persisted error text.
type RunRecovery = {
  errorId: string
  userId: string
  request: ConversationPrompt & { context: AssistantContextSelection }
  noteUuids: Set<string>
  restored: boolean
  progress: boolean
}

const sameRetryFiles = (current: AssistantAttachment[], original: AssistantAttachment[] = []) =>
  current.length === original.length && current.every((file, index) => file === original[index])

const KNOWN_ASSISTANT_TOOL_NAMES = new Set([...TOOL_DEFINITIONS.map((tool) => tool.name), 'delegate'])
const MAX_LIVE_ASSISTANT_NOTE_CHANGES = 6

// Only fields declared by a real tool can identify a target. Extra UUIDs on
// searches, creation requests or web calls confer no presence.
function toolPresenceTarget(
  application: WebApplication,
  call: AssistantToolCall,
  scope: ReadonlySet<string>,
  snapshots: ReadonlyMap<string, ReturnType<typeof captureAssistantNoteSnapshot>>,
) {
  const tool = TOOL_DEFINITIONS.find((entry) => entry.name === call.name)
  const schema = tool?.inputSchema as { properties?: Record<string, unknown> } | undefined
  if (!tool || !schema?.properties || !call.args || typeof call.args !== 'object' || Array.isArray(call.args)) {
    return
  }
  const args = call.args as Record<string, unknown>
  const field = schema.properties.noteUuid ? 'noteUuid' : schema.properties.uuid ? 'uuid' : undefined
  if (!field || (args.uuid !== undefined && args.noteUuid !== undefined)) {
    return
  }
  const readable = (uuid: string) => {
    const note = application.items.findItem<SNNote>(uuid)
    if (
      note &&
      isNote(note) &&
      note.uuid === uuid &&
      !note.locked &&
      !isLitePayload(note.payload) &&
      application.isAuthorizedToRenderItem(note)
    ) {
      return note
    }
    return undefined
  }
  const uuid = args[field]
  let note: SNNote | undefined
  if (typeof uuid === 'string' && scope.has(uuid)) {
    note = readable(uuid)
  } else if (uuid === undefined && call.name.startsWith('reminders.') && typeof args.title === 'string') {
    const title = args.title.trim().toLowerCase()
    if (!title) {
      return
    }
    for (const id of scope) {
      const candidate = readable(id)
      if (candidate && !candidate.trashed && candidate.title.trim().toLowerCase() === title) {
        if (note) {
          return
        }
        note = candidate
      }
    }
  }
  if (!note) {
    return
  }
  if (tool.mutating) {
    const expected = snapshots.get(note.uuid)
    const vault = application.vaults?.getItemVault?.(note)
    if (
      application.sessions?.isCurrentSessionReadOnly?.() ||
      (vault?.isSharedVaultListing() && application.vaultUsers?.isCurrentUserReadonlyVaultMember?.(vault)) ||
      (expected && call.name !== 'notes.patchBlocks' && !assistantNoteSnapshotMatches(note, expected))
    ) {
      return
    }
  }
  return { noteUuid: note.uuid, status: tool.mutating ? ('editing' as const) : ('reading' as const) }
}

const retainNewestAssistantNoteChanges = (messages: UIMessage[]): UIMessage[] => {
  let retained = 0
  return messages
    .slice()
    .reverse()
    .map((message) => {
      if (message.kind !== 'assistant') {
        return message
      }
      const tools = message.tools
        .slice()
        .reverse()
        .map((tool) => {
          if (!tool.noteChange) {
            return tool
          }
          retained++
          return retained <= MAX_LIVE_ASSISTANT_NOTE_CHANGES
            ? tool
            : {
                ...tool,
                noteChange: undefined,
                noteChangePosition: undefined,
                noteChangePending: undefined,
                noteChangeError: undefined,
              }
        })
        .reverse()
      return { ...message, tools }
    })
    .reverse()
}

const describeContextPreview = (
  preview: {
    scope: AssistantContextSelection['scope']
    noteCount: number
    characters: number
    truncated: boolean
    noteTitles: string[]
  },
  copy: AssistantCopy,
) => {
  const { scope, noteCount, characters, truncated, noteTitles } = preview
  if (noteCount === 0) {
    return copy(scope === 'current-note' ? 'assistantContextNoActiveNote' : 'assistantContextNoNotes')
  }
  const locale = i18n.resolvedLanguage
  const number = new Intl.NumberFormat(locale)
  const sentences = [
    copy('assistantContextSending', { notes: number.format(noteCount), characters: number.format(characters) }),
  ]
  if (truncated) {
    sentences.push(copy('assistantContextTruncated'))
  }
  if (noteTitles.length > 0) {
    const titles = new Intl.ListFormat(locale).format(
      noteTitles.slice(0, 2).map((title) => `“${title || copy('assistantUntitledNote')}”`),
    )
    sentences.push(copy('assistantContextTitles', { titles }))
  }
  if (noteTitles.length > 2) {
    sentences.push(copy('assistantContextMoreTitles', { count: number.format(noteTitles.length - 2) }))
  }
  return sentences.join(' ')
}

type Props = {
  application: WebApplication
  tabId: string
  /** Stable owner scope supplied by AssistantView during account transitions. */
  accountScope: string
  /** False when this browsing context cannot safely own durable chat storage. */
  persistenceAllowed: boolean
  /** Only the visible chat computes its potentially expensive live context preview. */
  isActive?: boolean
  runPersistence?: (operation: () => Promise<void>) => Promise<boolean>
  registerPersistenceFinalizer?: (finalizer: () => Promise<void>) => () => void
  /** Called the first time the user sends a message in this conversation. */
  onFirstUserMessage?: (text: string) => void
  /** One-shot editor action routed by AssistantView into the active chat only. */
  directive?: AssistantChatDirective
  onDirectiveConsumed?: (directiveId: string) => void
  recentChats?: ReactNode
  onContextSnapshot?: (snapshot: AssistantChatContextSnapshot) => void
  conversationMode?: AssistantConversationMode
  onModeChange?: (mode: AssistantConversationMode) => void
  sharedChat?: AssistantSharedChatBinding
}

function ConversationPanelImpl({
  application,
  tabId,
  accountScope,
  persistenceAllowed,
  isActive = true,
  runPersistence,
  registerPersistenceFinalizer,
  onFirstUserMessage,
  directive,
  onDirectiveConsumed,
  recentChats,
  sharedChat,
  onContextSnapshot,
  conversationMode = 'agent',
  onModeChange,
}: Props) {
  const copy = useAssistantCopy()
  const { presentPane } = useResponsiveAppPane()

  const [initialHistoryRead] = useState(() => {
    return sharedChat?.history
      ? {
          status: 'found' as const,
          messages: sharedChat.history.messages,
          deniedToolNames: sharedChat.history.deniedToolNames,
        }
      : !sharedChat && persistenceAllowed
        ? readAssistantChatHistoryResult(application.storage, accountScope, tabId)
        : ({ status: 'missing' } as const)
  })
  const historyReadFailed = initialHistoryRead.status === 'error'
  const [historyFailure, setHistoryFailure] = useState<'read' | 'write' | null>(historyReadFailed ? 'read' : null)
  const historyDiagnosticSource = JSON.stringify([accountScope, tabId])
  const [historyFailureDetail, setHistoryFailureDetail] = useState<AssistantChatStorageFailure>()
  const historyFailureDetailRef = useRef<AssistantChatStorageFailure | undefined>(undefined)
  const effectivePersistenceAllowed = persistenceAllowed && historyFailure !== 'read'
  const [messages, setMessages] = useState<UIMessage[]>(() =>
    hydrateAssistantHistory(initialHistoryRead.status === 'found' ? initialHistoryRead.messages : []),
  )
  const composerUpdateRef = useRef<(patch: AssistantChatComposerPatch) => void>(() => undefined)
  const [input, setInputState] = useState(sharedChat?.history?.composer?.draft?.value?.text ?? '')
  const inputRef = useRef(input)
  const setInput = useCallback((value: string) => {
    inputRef.current = value
    setInputState(value)
    composerUpdateRef.current({
      draft: value || attachmentsRef.current.length ? { text: value, attachments: attachmentsRef.current } : null,
    })
  }, [])
  const [isRunning, setIsRunning] = useState(false)
  const [researchProgress, setResearchProgress] = useState<DeepResearchProgress | null>(null)
  const [researchReports, setResearchReports] = useState<{ id: string; text: string; scope: string | undefined }[]>([])
  const researchReportsRef = useRef<typeof researchReports>([])
  const [researchRetentionWarnings, setResearchRetentionWarnings] = useState<string[]>([])
  const [isStopping, setIsStopping] = useState(false)
  // Local presentation only: unleased prompts must never enter synced history.
  const [preparingPrompt, setPreparingPrompt] = useState<Extract<UIMessage, { kind: 'user' }> | null>(null)
  // Per-user rolling-window TOKEN usage (5h + weekly) for the in-chat meter.
  const [tokenWindows, setTokenWindows] = useState<{
    fiveHour?: TokenWindowUsage
    weekly?: TokenWindowUsage
  } | null>(null)
  const [chatTokenUsage, setChatTokenUsage] = useState(EMPTY_CHAT_TOKEN_USAGE)
  useEffect(() => {
    setChatTokenUsage(EMPTY_CHAT_TOKEN_USAGE)
    setTokenWindows(null)
  }, [accountScope])
  const [attachments, setAttachments] = useState<AssistantAttachment[]>(
    sharedChat?.history?.composer?.draft?.value?.attachments ?? [],
  )
  const attachmentsRef = useRef<AssistantAttachment[]>(attachments)
  const [attachmentError, setAttachmentError] = useState<AttachmentFailureKey>()
  const [attachmentsBusy, setAttachmentsBusy] = useState(false)
  const attachmentTaskRef = useRef(0)
  const [proxyImagesAllowed, setProxyImagesAllowed] = useState(false)
  const [queue, setQueue] = useState<ConversationPrompt[]>([])
  const [todos, setTodos] = useState<TodoItem[]>([])
  const [noticeStoredDismissed, setNoticeStoredDismissed] = useState(() => readAssistantNoticeDismissed(accountScope))
  const [noticeSessionDismissed, setNoticeSessionDismissed] = useState(false)
  const [noticeDismissalOpen, setNoticeDismissalOpen] = useState(false)
  const noticeDismissed = noticeSessionDismissed || noticeStoredDismissed
  useEffect(() => {
    setNoticeSessionDismissed(false)
    setNoticeDismissalOpen(false)
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      setNoticeStoredDismissed(readAssistantNoticeDismissed(accountScope))
      const remindAt = readAssistantNoticeReminderAt(accountScope)
      if (remindAt && remindAt > Date.now()) {
        timer = setTimeout(refresh, Math.min(remindAt - Date.now(), 2_147_483_647))
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === `${ASSISTANT_DATA_EXPOSURE_NOTICE_KEY}:${encodeURIComponent(accountScope)}`) {
        refresh()
      }
    }
    const onNoticeChange = (event: Event) => {
      if ((event as CustomEvent<{ accountScope: string }>).detail?.accountScope === accountScope) {
        refresh()
      }
    }
    refresh()
    window.addEventListener('storage', onStorage)
    window.addEventListener('assistant-notice-changed', onNoticeChange)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('assistant-notice-changed', onNoticeChange)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [accountScope])
  const [contextSelection, setContextSelectionState] = useState<AssistantContextSelection>(
    () =>
      sharedChat?.history?.composer?.context?.value ?? {
        scope: readAssistantContextScope(accountScope),
      },
  )
  const contextSelectionRef = useRef(contextSelection)
  const setContextSelection = useCallback(
    (next: AssistantContextSelection | ((previous: AssistantContextSelection) => AssistantContextSelection)) => {
      const previous = contextSelectionRef.current
      const value = typeof next === 'function' ? next(previous) : next
      if (value === previous) {
        return
      }
      contextSelectionRef.current = value
      setContextSelectionState(value)
      if (
        value.scope === 'selection' ||
        JSON.stringify({ ...previous, excerpt: undefined }) !== JSON.stringify({ ...value, excerpt: undefined })
      ) {
        composerUpdateRef.current({ context: value })
      }
    },
    [],
  )
  const [chatToolPermissionMode, setChatToolPermissionMode] = useState<AssistantToolPermissionMode | undefined>(
    sharedChat?.history?.composer?.toolPermissionMode?.value,
  )
  const chatToolPermissionModeRef = useRef(chatToolPermissionMode)
  chatToolPermissionModeRef.current = chatToolPermissionMode
  const [contextItemsRevision, setContextItemsRevision] = useState(0)
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    request: AssistantToolConfirmation
    reviewReason?: AssistantActionReviewReason | 'assistantApprovalTelegramRequired' | 'assistantApprovalPolicyChanged'
  } | null>(null)
  const [safetyReview, setSafetyReview] = useState<AssistantActionReviewReason | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runLeaseRef = useRef<AssistantChatRunGuard | null>(null)
  const sharedChatRef = useRef(sharedChat)
  sharedChatRef.current = sharedChat
  const sharedDirtyRef = useRef(false)
  const sharedDirtyIdsRef = useRef(new Map<string, number>())
  const sharedLocalRevisionRef = useRef(0)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  // Mirror of `messages` kept in sync synchronously so a queued run started from
  // the previous run's finally block builds history from the latest transcript.
  const messagesRef = useRef<UIMessage[]>(messages)
  const composerField = useRef<HTMLTextAreaElement>(null)
  const [repairingTool, setRepairingTool] = useState(false)
  const [recovery, setRecovery] = useState<RunRecovery>()
  // Steering messages awaiting injection into the in-flight run.
  const steerQueueRef = useRef<string[]>([])
  // Pending follow-up prompts to run after the current run finishes.
  const queueRef = useRef<ConversationPrompt[]>([])
  // Stable handle so a run can recursively start the next queued prompt.
  const runPromptRef = useRef<((request: ConversationPrompt) => Promise<void>) | null>(null)
  // Whether the user has sent at least one message in this conversation.
  const hasSentRef = useRef(messages.some((message) => message.kind === 'user'))
  const confirmationResolverRef = useRef<((approved: boolean) => void) | null>(null)
  const [initialToolDecisions] = useState(
    () =>
      new Map<string, boolean>([
        ...(initialHistoryRead.status === 'found'
          ? initialHistoryRead.deniedToolNames
              .filter((name) => KNOWN_ASSISTANT_TOOL_NAMES.has(name))
              .map((name): [string, boolean] => [name, false])
          : []),
        ...messages.flatMap((message) => {
          return message.kind === 'assistant'
            ? message.tools
                .filter((tool) => tool.authorization?.decision === 'deny' && tool.authorization.source === 'user-chat')
                .map((tool): [string, boolean] => [tool.name, false])
            : []
        }),
      ]),
  )
  const sessionToolDecisionsRef = useRef(initialToolDecisions)
  const activeToolActivityIdsRef = useRef(new Map<string, string>())
  const preflightProviderRef = useRef<Provider | null>(null)
  const runIntentRef = useRef('')
  const toolPermissionModeRef = useRef<AssistantToolPermissionMode>(
    application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read'),
  )
  const [permissionError, setPermissionError] = useState(false)
  const [pendingToolPermissionMode, setPendingToolPermissionMode] = useState<AssistantToolPermissionMode | null>(null)
  const permissionWriteRevision = useRef(0)
  const pendingPermissionWrite = useRef(false)
  const historyCheckpointRef = useRef<AssistantChatHistoryCheckpoint | null>(null)
  const historyWriterRef = useRef<() => Promise<void>>(async () => undefined)
  const mountedRef = useRef(true)
  const persistableHistoryRef = useRef<{
    accountScope: string
    tabId: string
  } | null>(null)
  const persistenceAllowedRef = useRef(effectivePersistenceAllowed)
  persistenceAllowedRef.current = effectivePersistenceAllowed
  const runPersistenceRef = useRef(runPersistence)
  runPersistenceRef.current = runPersistence
  const conversationIdentityRef = useRef({ accountScope, tabId })
  conversationIdentityRef.current = { accountScope, tabId }
  const consumedDirectiveIdsRef = useRef(new Set<string>())
  const sessionEpochRef = useRef(0)
  const userQuestion = useAssistantUserQuestion(JSON.stringify([accountScope, tabId, sessionEpochRef.current]))
  const requestUserAnswer = userQuestion.request
  const observedPrincipalRef = useRef(captureAssistantSessionPrincipal(application.sessions))
  const composerSessionValidRef = useRef(true)
  const composerSync = useAssistantComposerSync({
    identity: JSON.stringify([accountScope, tabId, sessionEpochRef.current]),
    binding: composerSessionValidRef.current ? sharedChat : undefined,
    onRemote: (patch) => {
      if (!composerSessionValidRef.current) {
        return
      }
      if ('draft' in patch) {
        const draft = patch.draft
        inputRef.current = draft?.text ?? ''
        setInputState(inputRef.current)
        attachmentsRef.current = draft?.attachments ?? []
        setAttachments(attachmentsRef.current)
      }
      if (patch.context) {
        contextSelectionRef.current =
          patch.context.scope === 'selection'
            ? patch.context
            : {
                ...patch.context,
                excerpt: contextSelectionRef.current.excerpt,
              }
        setContextSelectionState(contextSelectionRef.current)
      }
      if (patch.toolPermissionMode) {
        chatToolPermissionModeRef.current = patch.toolPermissionMode
        setChatToolPermissionMode(patch.toolPermissionMode)
      }
    },
  })
  composerUpdateRef.current = (patch) => {
    if (!composerSessionValidRef.current) {
      return
    }
    // A fresh chat carries its current defaults as well as its first draft.
    // Existing remote fields must never be reset by typing in another tab.
    if ('draft' in patch) {
      const stored = sharedChatRef.current?.history?.composer
      composerSync.update({
        ...(!stored?.context ? { context: contextSelectionRef.current } : {}),
        ...(!stored?.toolPermissionMode
          ? {
              toolPermissionMode:
                chatToolPermissionModeRef.current ??
                application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read'),
            }
          : {}),
        ...patch,
      })
    } else {
      composerSync.update(patch)
    }
  }
  const flushComposer = composerSync.flush

  useEffect(() => {
    const incoming = sharedChat?.history
    if (!incoming) {
      return
    }
    const restored = hydrateAssistantHistory(incoming.messages)
    const local = messagesRef.current
    const merged = reconcileAssistantSharedMessages(
      restored,
      local,
      new Set([
        ...sharedDirtyIdsRef.current.keys(),
        ...local.filter((message) => message.kind === 'assistant' && message.streaming).map((message) => message.id),
      ]),
    )
    if (JSON.stringify(local) !== JSON.stringify(merged)) {
      messagesRef.current = merged
      setMessages(merged)
    }
    for (const name of incoming.deniedToolNames) {
      if (KNOWN_ASSISTANT_TOOL_NAMES.has(name)) {
        sessionToolDecisionsRef.current.set(name, false)
      }
    }
  }, [sharedChat?.history])

  const markHistoryPersistenceFailed = useCallback(
    (error: unknown, scope = getAssistantAccountScope(application)) => {
      const failure = reportAssistantHistoryFailure(application, scope, error, historyDiagnosticSource)
      if (mountedRef.current && scope === getAssistantAccountScope(application)) {
        historyFailureDetailRef.current = failure
        setHistoryFailureDetail(failure)
        setHistoryFailure((previous) => (previous === 'read' ? 'read' : 'write'))
      }
    },
    [application, historyDiagnosticSource],
  )

  const setMessagesSynced = useCallback((updater: (prev: UIMessage[]) => UIMessage[]) => {
    const previous = messagesRef.current
    const next = updater(previous)
    const revision = ++sharedLocalRevisionRef.current
    for (const id of changedAssistantMessageIds(previous, next)) {
      sharedDirtyIdsRef.current.set(id, revision)
    }
    sharedDirtyRef.current = sharedDirtyIdsRef.current.size > 0
    messagesRef.current = next
    setMessages(next)
  }, [])

  const recordToolAuthorization = useCallback(
    (callId: string | undefined, authorization: NonNullable<ToolEntry['authorization']>) => {
      if (!callId) {
        return
      }
      const activityId = activeToolActivityIdsRef.current.get(callId) ?? callId
      setMessagesSynced((current) =>
        current.map((message) => {
          return message.kind === 'assistant' && message.tools.some((tool) => tool.id === activityId)
            ? {
                ...message,
                tools: message.tools.map((tool) => (tool.id === activityId ? { ...tool, authorization } : tool)),
              }
            : message
        }),
      )
    },
    [setMessagesSynced],
  )

  const applyNoteChangeHistory = useCallback(
    async (toolId: string, direction: AssistantNoteChangeDirection) => {
      const currentScope = application.sessions.getUser()?.uuid ?? `anonymous:${application.identifier}`
      if (currentScope !== accountScope) {
        return
      }
      const tool = messagesRef.current
        .flatMap((message) => (message.kind === 'assistant' ? message.tools : []))
        .find((entry) => entry.id === toolId)
      if (!tool?.noteChange || tool.noteChangePending) {
        return
      }
      setMessagesSynced((current) =>
        current.map((message) => {
          if (message.kind !== 'assistant') {
            return message
          }
          return {
            ...message,
            tools: message.tools.map((entry) => {
              return entry.id === toolId ? { ...entry, noteChangePending: true, noteChangeError: undefined } : entry
            }),
          }
        }),
      )
      try {
        const result = await applyAssistantChangeHistory(application, tool.noteChange, direction)
        setMessagesSynced((current) =>
          current.map((message) => {
            if (message.kind !== 'assistant') {
              return message
            }
            return {
              ...message,
              tools: message.tools.map((entry) => {
                return entry.id === toolId
                  ? { ...entry, noteChangePending: false, noteChangePosition: result.position }
                  : entry
              }),
            }
          }),
        )
      } catch (error) {
        setMessagesSynced((current) =>
          current.map((message) => {
            if (message.kind !== 'assistant') {
              return message
            }
            return {
              ...message,
              tools: message.tools.map((entry) => {
                return entry.id === toolId
                  ? {
                      ...entry,
                      noteChangePending: false,
                      noteChangeError: assistantChangeActionErrorKey(error),
                    }
                  : entry
              }),
            }
          }),
        )
      }
    },
    [accountScope, application, setMessagesSynced],
  )

  const writeChatHistory = useCallback(async () => {
    const persistenceScope = getAssistantAccountScope(application)
    const history = persistableHistoryRef.current
    const persist = runPersistenceRef.current
    const shared = sharedChatRef.current
    if (!shared && (!history || !persistenceAllowedRef.current || !persist)) {
      return
    }
    // Incoming sync updates schedule the same checkpoint effect as local edits.
    // Skip clean shared histories before mapping and sanitizing the
    // entire transcript, especially for inactive mounted chat tabs.
    if (shared && !sharedDirtyRef.current) {
      return
    }
    if (shared && !shared.ready) {
      throw new AssistantChatStorageError('HISTORY_NOT_READY', 'checkpoint')
    }
    const checkpointSource = messagesRef.current
    const dirtyVersions = new Map(sharedDirtyIdsRef.current)
    const latestMessages: PersistedAssistantMessage[] = checkpointSource.map((message) => {
      if (message.kind === 'assistant') {
        return {
          kind: message.kind,
          id: message.id,
          text: message.text,
          progressTextLength: message.progressTextLength,
          activityOmittedCounts: message.activityOmittedCounts,
          activities: message.tools.map((tool) => ({
            id: tool.id,
            name: tool.name,
            // Persist only the static mapping, never argument-derived details.
            label: tool.persistedLabel ?? describeAssistantTool(tool.name, {}, englishAssistantCopy).label,
            ...(tool.authorization ? { authorization: tool.authorization } : {}),
            outcome: tool.outcome ?? 'interrupted',
            ...(tool.noteChange
              ? {
                  noteChange: {
                    ...tool.noteChange,
                    position: tool.noteChangePosition ?? 'after',
                  },
                }
              : {}),
          })),
        }
      }
      return message
    })
    const normalizedMessages = sanitizeAssistantChatMessages(latestMessages)
    const shortenedReports: string[] = []
    for (const reportToRetain of researchReportsRef.current.filter(
      (report) => report.scope === accountScope && latestMessages.some((message) => message.id === report.id),
    )) {
      const fullMessage = latestMessages.find((message) => message.id === reportToRetain.id)
      const savedMessage = normalizedMessages.find((message) => message.id === reportToRetain.id)
      const shortened = fullMessage?.text !== savedMessage?.text
      if (shortened) {
        shortenedReports.push(reportToRetain.id)
      }
    }
    setResearchRetentionWarnings(shortenedReports)
    if (shortenedReports.length) {
      throw new AssistantChatStorageError('RECORD_SIZE_LIMIT', 'validate')
    }
    for (const message of latestMessages) {
      if (
        message.attachments?.length &&
        JSON.stringify(normalizedMessages.find((item) => item.id === message.id)?.attachments) !==
          JSON.stringify(message.attachments)
      ) {
        throw new AssistantChatStorageError('ATTACHMENT_LIMIT', 'validate')
      }
    }
    if (shared) {
      if (runLeaseRef.current && !runLeaseRef.current.canCheckpoint()) {
        throw new AssistantChatStorageError('OWNERSHIP_LOST', 'checkpoint')
      }
      const acknowledged = await shared.checkpoint(
        latestMessages,
        [...sessionToolDecisionsRef.current.entries()]
          .filter(([, decision]) => decision === false)
          .map(([name]) => name),
      )
      reportAssistantHistoryRecovery(application, persistenceScope, historyDiagnosticSource)
      if (mountedRef.current && persistenceScope === getAssistantAccountScope(application)) {
        historyFailureDetailRef.current = undefined
        setHistoryFailureDetail(undefined)
        setHistoryFailure(null)
      }
      acknowledgeAssistantSharedVersions(sharedDirtyIdsRef.current, dirtyVersions)
      sharedDirtyRef.current = sharedDirtyIdsRef.current.size > 0
      if (acknowledged && mountedRef.current && sharedChatRef.current) {
        const current = messagesRef.current
        const merged = reconcileAssistantSharedMessages(
          hydrateAssistantHistory(acknowledged.messages),
          current,
          new Set([
            ...sharedDirtyIdsRef.current.keys(),
            ...current
              .filter((message) => message.kind === 'assistant' && message.streaming)
              .map((message) => message.id),
          ]),
        )
        if (JSON.stringify(current) !== JSON.stringify(merged)) {
          messagesRef.current = merged
          setMessages(merged)
        }
      }
      return
    }
    {
      const persisted = await persist!(() =>
        persistAssistantChatHistoryStrict(
          application.storage,
          history!.accountScope,
          history!.tabId,
          latestMessages,
          [...sessionToolDecisionsRef.current.entries()]
            .filter(([, decision]) => decision === false)
            .map(([name]) => name),
        ),
      )
      if (!persisted) {
        throw new AssistantChatStorageError('OWNERSHIP_LOST', 'write')
      }
      reportAssistantHistoryRecovery(application, persistenceScope, historyDiagnosticSource)
      if (mountedRef.current && persistenceScope === getAssistantAccountScope(application)) {
        historyFailureDetailRef.current = undefined
        setHistoryFailureDetail(undefined)
        setHistoryFailure((previous) => (previous === 'write' ? null : previous))
      }
    }
  }, [application, historyDiagnosticSource, accountScope])
  historyWriterRef.current = async () => {
    const scope = getAssistantAccountScope(application)
    try {
      await writeChatHistory()
    } catch (error) {
      markHistoryPersistenceFailed(error, scope)
      throw error
    }
  }
  if (!historyCheckpointRef.current) {
    historyCheckpointRef.current = createAssistantChatHistoryCheckpoint(() => historyWriterRef.current())
  }

  const flushChatHistory = useCallback(async (): Promise<boolean> => {
    try {
      await historyCheckpointRef.current!.flush()
      return true
    } catch {
      // The writer records both explicit flush failures and scheduled checkpoints.
      return false
    }
  }, [])

  useEffect(() => {
    if (!effectivePersistenceAllowed || !registerPersistenceFinalizer) {
      return
    }
    return registerPersistenceFinalizer(async () => {
      await flushChatHistory()
    })
  }, [effectivePersistenceAllowed, flushChatHistory, registerPersistenceFinalizer])

  const removeMessage = useCallback(
    async (messageId: string) => {
      const message = messagesRef.current.find((candidate) => candidate.id === messageId)
      if (!message || (message.kind === 'assistant' && message.streaming)) {
        return
      }
      const removalIdentity = conversationIdentityRef.current
      const removalSessionEpoch = sessionEpochRef.current
      const removalPrincipal = captureAssistantSessionPrincipal(application.sessions)

      if (message.kind === 'assistant' && message.tools.length > 0) {
        const includesNoteChanges = message.tools.some((tool) => tool.noteChange)
        let confirmed: boolean
        try {
          confirmed = await confirmDialog({
            title: () => getAssistantCopy('assistantRemoveMessageTitle'),
            text: () =>
              getAssistantCopy(
                includesNoteChanges ? 'assistantRemoveMessageChanges' : 'assistantRemoveMessageActivity',
              ),
            confirmButtonText: () => (i18n.isInitialized ? i18n.t('common:remove') : 'Remove'),
            confirmButtonStyle: 'danger',
          })
        } catch {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: getAssistantCopy('assistantRemoveMessageConfirmationFailed'),
          }))
          return
        }
        if (!confirmed) {
          return
        }
      }

      const currentIdentity = conversationIdentityRef.current
      const currentMessage = messagesRef.current.find((candidate) => candidate.id === messageId)
      if (
        !mountedRef.current ||
        currentIdentity.accountScope !== removalIdentity.accountScope ||
        currentIdentity.tabId !== removalIdentity.tabId ||
        sessionEpochRef.current !== removalSessionEpoch ||
        !assistantSessionPrincipalMatches(removalPrincipal, captureAssistantSessionPrincipal(application.sessions)) ||
        currentMessage !== message ||
        (currentMessage.kind === 'assistant' && currentMessage.streaming)
      ) {
        return
      }

      const expectedDurableWrite = Boolean(
        persistenceAllowedRef.current && persistableHistoryRef.current && runPersistenceRef.current,
      )
      if (sharedChatRef.current?.removeMessage) {
        try {
          await sharedChatRef.current.removeMessage(messageId)
        } catch {
          await alertDialog({ text: () => getAssistantCopy('assistantRemoveMessageSyncFailed') })
          return
        }
      }
      setMessagesSynced((current) => current.filter((candidate) => candidate.id !== messageId))
      const persisted = await flushChatHistory()
      if (expectedDurableWrite && !persisted) {
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: getAssistantCopy('assistantRemoveMessagePersistenceFailed'),
        }))
      }
    },
    [application, flushChatHistory, setMessagesSynced],
  )

  useEffect(() => {
    persistableHistoryRef.current = effectivePersistenceAllowed ? { accountScope, tabId } : null
    if (effectivePersistenceAllowed || sharedChatRef.current) {
      historyCheckpointRef.current!.schedule()
    }
  }, [accountScope, effectivePersistenceAllowed, messages, tabId])

  useEffect(
    () => () => {
      void flushChatHistory()
    },
    [flushChatHistory],
  )

  useEffect(() => {
    const flushBeforeSuspension = () => void flushChatHistory()
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        flushBeforeSuspension()
      }
    }
    window.addEventListener('pagehide', flushBeforeSuspension)
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.removeEventListener('pagehide', flushBeforeSuspension)
      document.removeEventListener('visibilitychange', flushWhenHidden)
    }
  }, [flushChatHistory])

  // Mirror the context selection so an in-flight run reads the latest scope
  // without re-creating runPrompt on every selection change.
  contextSelectionRef.current = contextSelection
  const conversationModeRef = useRef(conversationMode)
  conversationModeRef.current = conversationMode
  const activeRunModeRef = useRef(conversationMode)

  const handleContextChange = useCallback(
    (next: AssistantContextSelection) => {
      setContextSelection((previous) => ({ ...next, excerpt: previous.excerpt }))
      persistAssistantContextScope(accountScope, next.scope)
    },
    [accountScope, setContextSelection],
  )

  const resolveConfirmation = useCallback(
    (approved: boolean, rememberForThisChat = false) => {
      const request = pendingConfirmation?.request
      if (request) {
        recordToolAuthorization(request.callId, {
          decision: approved ? 'allow' : 'deny',
          source: rememberForThisChat ? 'user-chat' : 'user-once',
        })
      }
      if (rememberForThisChat && request) {
        if (!approved) {
          sessionToolDecisionsRef.current.set(request.name, false)
          historyCheckpointRef.current?.schedule()
        } else if (canPreflightAutoAllow(request)) {
          // "Allow all" selects the synced, safety-reviewed permission mode; it
          // never caches an approval that could bypass review for later args.
          sessionToolDecisionsRef.current.clear()
          historyCheckpointRef.current?.schedule()
          toolPermissionModeRef.current = 'allow-all'
          chatToolPermissionModeRef.current = 'allow-all'
          setChatToolPermissionMode('allow-all')
          composerUpdateRef.current({ toolPermissionMode: 'allow-all' })
          void Promise.all([
            application.setPreference(PrefKey.AssistantToolPermissionMode, 'allow-all'),
            // Older clients know only this boolean and cannot run the new
            // independent safety review, so they must continue asking.
            application.setPreference(
              PrefKey.AssistantConfirmBeforeWrite,
              legacyConfirmBeforeWriteForMode('allow-all'),
            ),
          ])
        }
      }
      const resolve = confirmationResolverRef.current
      confirmationResolverRef.current = null
      setPendingConfirmation(null)
      resolve?.(approved)
    },
    [application, pendingConfirmation, recordToolAuthorization],
  )

  const requestConfirmation = useCallback(
    (request: AssistantToolConfirmation, toolSignal?: AbortSignal) => {
      // The agent installs its combined user/deadline signal into AssistantTools.
      // Use it here so an expired run also cancels an in-flight safety review and
      // removes a stale approval card.
      const runSignal = toolSignal ?? abortRef.current?.signal
      const permissionMode = toolPermissionModeRef.current
      if (permissionMode === 'bypass' && request.name !== 'telegram.reply') {
        if (!mountedRef.current || runSignal?.aborted) {
          return Promise.resolve(false)
        }
        recordToolAuthorization(request.callId, { decision: 'allow', source: 'policy' })
        return Promise.resolve(true)
      }
      const remembered = sessionToolDecisionsRef.current.get(request.name)
      if (remembered === false) {
        recordToolAuthorization(request.callId, { decision: 'deny', source: 'user-chat' })
        return Promise.resolve(false)
      }
      const ask = (reviewReason?: NonNullable<typeof pendingConfirmation>['reviewReason']) => {
        if (!mountedRef.current || runSignal?.aborted) {
          return Promise.resolve(false)
        }
        // Only one tool can be awaiting approval in a single agent run. Should a
        // provider violate that invariant, fail the older pending request closed.
        confirmationResolverRef.current?.(false)
        return new Promise<boolean>((resolve) => {
          let settled = false
          const finish = (approved: boolean) => {
            if (settled) {
              return
            }
            settled = true
            runSignal?.removeEventListener('abort', handleAbort)
            resolve(approved)
          }
          const handleAbort = () => {
            if (confirmationResolverRef.current === finish) {
              confirmationResolverRef.current = null
              if (mountedRef.current) {
                setPendingConfirmation(null)
              }
            }
            finish(false)
          }
          confirmationResolverRef.current = finish
          setPendingConfirmation({ request, reviewReason })
          runSignal?.addEventListener('abort', handleAbort, { once: true })
          if (runSignal?.aborted) {
            handleAbort()
          }
        })
      }

      if (request.name === 'telegram.reply') {
        return ask('assistantApprovalTelegramRequired')
      }

      if (permissionMode === 'allow-all' && canPreflightAutoAllow(request) && preflightProviderRef.current) {
        return reviewAssistantAction(preflightProviderRef.current, request, {
          signal: runSignal,
          userIntent: runIntentRef.current,
        }).then((review) => {
          if (!mountedRef.current || runSignal?.aborted) {
            return false
          }
          if (toolPermissionModeRef.current !== 'allow-all') {
            if (toolPermissionModeRef.current === 'bypass') {
              recordToolAuthorization(request.callId, { decision: 'allow', source: 'policy' })
              return true
            }
            return ask('assistantApprovalPolicyChanged')
          }
          if (review.decision === 'allow') {
            recordToolAuthorization(request.callId, { decision: 'allow', source: 'safety-review' })
            setSafetyReview(review.reason)
            return true
          }
          return ask(review.reason)
        })
      }
      return ask()
    },
    [recordToolAuthorization],
  )

  const shouldRequestConfirmation = useCallback((request: AssistantToolConfirmation, mutating: boolean) => {
    return shouldConfirmAssistantTool(toolPermissionModeRef.current, request, mutating)
  }, [])

  // A pane can be closed while its tool call is awaiting approval. Resolve the
  // outstanding promise so the agent run cannot remain suspended after unmount.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      confirmationResolverRef.current?.(false)
      confirmationResolverRef.current = null
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!isActive) {
      return
    }
    return application.items.addObserver(ContentType.TYPES.Note, () => {
      setContextItemsRevision((revision) => revision + 1)
    })
  }, [application, isActive])

  // Keep the disclosure preview live when notes or the active editor change,
  // without rescanning/extracting a large vault for every 40ms stream delta.
  // runPrompt separately builds a fresh context exactly once at send time.
  const contextOwnerKey = assistantContextOwnerKey(application, contextSelection.scope)
  useEffect(() => {
    if (!isActive) {
      return
    }
    const capture = () => {
      const excerpt = captureAssistantTextSelection(application)
      const anchor = document.getSelection()?.anchorNode
      const element = anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor?.parentElement
      const insideEditor = Boolean(element?.closest('[data-assistant-note-uuid]'))
      if (excerpt || insideEditor) {
        setContextSelection((previous) => {
          if (previous.excerpt?.noteUuid === excerpt?.noteUuid && previous.excerpt?.text === excerpt?.text) {
            return previous
          }
          return { ...previous, excerpt }
        })
      }
    }
    capture()
    document.addEventListener('selectionchange', capture)
    return () => document.removeEventListener('selectionchange', capture)
  }, [application, isActive, contextOwnerKey, setContextSelection])

  useEffect(() => {
    if (!isActive || !['current-note', 'open-notes', 'selection'].includes(contextSelection.scope)) {
      return
    }
    let previous = contextOwnerKey
    return application.itemControllerGroup.addActiveControllerChangeObserver(() => {
      const next = assistantContextOwnerKey(application, contextSelection.scope)
      if (next !== previous) {
        previous = next
        setContextItemsRevision((revision) => revision + 1)
      }
    })
  }, [application, contextOwnerKey, contextSelection.scope, isActive])
  const contextPreview = useMemo(() => {
    // These lightweight revision keys intentionally invalidate the expensive
    // preview without becoming part of the returned disclosure payload.
    void contextItemsRevision
    void contextOwnerKey
    return isActive
      ? buildContextForSelection(application, contextSelection)
      : { scope: contextSelection.scope, noteCount: 0, characters: 0, truncated: false, noteTitles: [], noteUuids: [] }
  }, [application, contextItemsRevision, contextOwnerKey, contextSelection, isActive])
  useEffect(() => {
    if (isActive) {
      onContextSnapshot?.({
        noteUuids: contextPreview.noteUuids ?? [],
        ...(contextSelection.scope === 'selection' ? { selectedText: contextSelection.excerpt?.text ?? '' } : {}),
      })
    }
  }, [contextPreview, contextSelection, isActive, onContextSnapshot])

  // Assistant preferences are synced items rather than MobX observables. Keep
  // this mounted panel live when Preferences changes the endpoint/mode/model;
  // otherwise it keeps displaying the old "not configured" state and can send
  // one request with stale connection details.
  const [, setPreferenceRevision] = useState(0)
  useEffect(
    () =>
      application.addEventObserver(async (event) => {
        if (
          event === ApplicationEvent.PreferencesChanged ||
          event === ApplicationEvent.SignedIn ||
          event === ApplicationEvent.SignedOut ||
          event === ApplicationEvent.KeyStatusChanged
        ) {
          if (!pendingPermissionWrite.current && !abortRef.current) {
            toolPermissionModeRef.current =
              chatToolPermissionModeRef.current ??
              application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read')
          }
          const nextPrincipal = captureAssistantSessionPrincipal(application.sessions)
          const accountChanged = !assistantSessionPrincipalMatches(observedPrincipalRef.current, nextPrincipal)
          observedPrincipalRef.current = nextPrincipal
          if (event === ApplicationEvent.KeyStatusChanged || accountChanged) {
            permissionWriteRevision.current += 1
            pendingPermissionWrite.current = false
            setPendingToolPermissionMode(null)
            setPermissionError(false)
            toolPermissionModeRef.current = application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read')
            setChatTokenUsage(EMPTY_CHAT_TOKEN_USAGE)
            setTokenWindows(null)
            // Account changes and root-key changes are hard privacy boundaries.
            sessionEpochRef.current += 1
            setRecovery(undefined)
            composerSessionValidRef.current = false
            composerUpdateRef.current = () => undefined
            inputRef.current = ''
            setInputState('')
            contextSelectionRef.current = { scope: 'current-note' }
            setContextSelectionState(contextSelectionRef.current)
            chatToolPermissionModeRef.current = undefined
            setChatToolPermissionMode(undefined)
            setPreparingPrompt(null)
            queueRef.current = []
            steerQueueRef.current = []
            setQueue([])
            attachmentTaskRef.current += 1
            attachmentsRef.current = []
            setAttachments([])
            setAttachmentError(undefined)
            setAttachmentsBusy(false)
            setProxyImagesAllowed(false)
            sessionToolDecisionsRef.current.clear()
            historyCheckpointRef.current?.schedule()
            confirmationResolverRef.current?.(false)
            confirmationResolverRef.current = null
            setPendingConfirmation(null)
            abortRef.current?.abort()
          }
          setPreferenceRevision((revision) => revision + 1)
          setAttachmentPreferenceRevision((revision) => revision + 1)
        }
      }),
    [application],
  )

  const [preferenceRevision, setAttachmentPreferenceRevision] = useState(0)
  const connectionMode = application.getPreference(PrefKey.AssistantConnectionMode, 'direct')
  const personal = personalPreferences(application)
  const personalActive = connectionMode === 'proxy' && personal.enabled
  const personalModels = usePersonalModels(application, personalActive)
  const [chatChoice, setChatChoice] = useState<{ accountScope: string; tabId: string; selection: PersonalModel }>()
  const chatSelection =
    personalActive && chatChoice?.accountScope === accountScope && chatChoice.tabId === tabId
      ? chatChoice.selection
      : personal
  const { model: requestedModel, effort: requestedEffort } = chatSelection
  const chatModel = useMemo(
    () => resolvePersonalModel({ model: requestedModel, effort: requestedEffort }, personalModels.models),
    [requestedModel, requestedEffort, personalModels.models],
  )
  const modelReady = !personalActive || !!chatModel
  const directAttachmentProfile = resolveActiveProfileOverrides(application)
  const imagesAllowed =
    connectionMode === 'proxy'
      ? personalActive || proxyImagesAllowed
      : declaredDirectImageSupport(application, directAttachmentProfile.baseURL, directAttachmentProfile.model)
  useEffect(() => {
    let current = true
    setProxyImagesAllowed(false)
    if (connectionMode === 'proxy' && !personalActive) {
      const principal = captureAssistantSessionPrincipal(application.sessions)
      void application
        .assistantConfigRequest<{
          supportsImageInputs?: boolean
          effectiveProfile?: { supportsImageInputs?: boolean }
        }>('/v1/assistant/config')
        .then((config) => {
          if (
            current &&
            assistantSessionPrincipalMatches(principal, captureAssistantSessionPrincipal(application.sessions))
          ) {
            setProxyImagesAllowed(
              config?.supportsImageInputs === true || config?.effectiveProfile?.supportsImageInputs === true,
            )
          }
        })
        .catch(() => undefined)
    }
    return () => {
      current = false
    }
  }, [application, connectionMode, preferenceRevision, personalActive])
  const handleFiles = async (files: File[]) => {
    if (attachmentsBusy) {
      return
    }
    const task = ++attachmentTaskRef.current
    const principal = captureAssistantSessionPrincipal(application.sessions)
    setAttachmentsBusy(true)
    setAttachmentError(undefined)
    try {
      if (files.length + attachmentsRef.current.length > MAX_ASSISTANT_ATTACHMENTS) {
        throw new AssistantAttachmentError('assistantAttachmentErrorCount')
      }
      const prepared = await Promise.all(files.map((file) => prepareAssistantAttachment(file, imagesAllowed)))
      if (
        !mountedRef.current ||
        task !== attachmentTaskRef.current ||
        !assistantSessionPrincipalMatches(principal, captureAssistantSessionPrincipal(application.sessions))
      ) {
        return
      }
      const next = [...attachmentsRef.current, ...prepared]
      assertAttachmentBudget([
        next,
        ...messagesRef.current.map((message) => (message.kind === 'user' ? message.attachments : undefined)),
        ...queueRef.current.map((request) => request.attachments),
      ])
      attachmentsRef.current = next
      setAttachments(next)
      composerUpdateRef.current({ draft: { text: inputRef.current, attachments: next } })
    } catch (error) {
      if (mountedRef.current && task === attachmentTaskRef.current) {
        setAttachmentError(error instanceof AssistantAttachmentError ? error.key : 'assistantAttachmentErrorUnreadable')
      }
    } finally {
      if (mountedRef.current && task === attachmentTaskRef.current) {
        setAttachmentsBusy(false)
      }
    }
  }
  const toolPermissionMode =
    pendingToolPermissionMode ??
    chatToolPermissionMode ??
    application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read')
  if (!abortRef.current) {
    toolPermissionModeRef.current =
      chatToolPermissionMode ?? application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read')
  }
  const previousToolPermissionModeRef = useRef(toolPermissionMode)
  const assistantAvailability = getSelectionAIAvailability(application)

  useEffect(() => {
    // Remembered per-chat decisions are valid only under the policy in which
    // they were made. Tightening or otherwise changing modes revokes them.
    if (previousToolPermissionModeRef.current !== toolPermissionMode) {
      sessionToolDecisionsRef.current.clear()
      historyCheckpointRef.current?.schedule()
      previousToolPermissionModeRef.current = toolPermissionMode
    }
  }, [toolPermissionMode])

  const refreshUsage = useCallback(async () => {
    if (connectionMode !== 'proxy') {
      setTokenWindows(null)
      return
    }
    const requestEpoch = sessionEpochRef.current
    const requestPrincipal = captureAssistantSessionPrincipal(application.sessions)
    try {
      const result = await application.assistantConfigRequest<AssistantUsageResponse>('/v1/assistant/usage')
      if (
        !mountedRef.current ||
        requestEpoch !== sessionEpochRef.current ||
        !assistantSessionPrincipalMatches(requestPrincipal, captureAssistantSessionPrincipal(application.sessions)) ||
        application.getPreference(PrefKey.AssistantConnectionMode, 'direct') !== 'proxy'
      ) {
        return
      }
      // Token windows are only present on servers that ship token metering; older
      // servers omit them and the meter simply hides.
      if (result?.tokens && (result.tokens.fiveHour || result.tokens.weekly)) {
        setTokenWindows({ fiveHour: result.tokens.fiveHour, weekly: result.tokens.weekly })
      } else {
        setTokenWindows(null)
      }
    } catch {
      // Usage display is best-effort; ignore failures.
    }
  }, [application, connectionMode])

  useEffect(() => {
    void refreshUsage()
  }, [refreshUsage])

  const onMessageScroll = useAssistantAutoScroll(scrollRef, isActive, messages, preparingPrompt)

  const newId = () => Math.random().toString(36).slice(2)

  const runPrompt = useCallback(
    async (request: ConversationPrompt) => {
      const draftEpoch = sessionEpochRef.current
      const draftPrincipal = captureAssistantSessionPrincipal(application.sessions)
      const restoreSubmission = (turnIds: string[] = []) => {
        if (
          request.directive ||
          !mountedRef.current ||
          draftEpoch !== sessionEpochRef.current ||
          !assistantSessionPrincipalMatches(draftPrincipal, captureAssistantSessionPrincipal(application.sessions)) ||
          inputRef.current ||
          attachmentsRef.current.length
        ) {
          return false
        }
        attachmentsRef.current = request.attachments ?? []
        setAttachments(attachmentsRef.current)
        setInput(request.providerPrompt)
        // A retry must not include an unsent turn twice in the model history.
        if (turnIds.length) {
          setMessagesSynced((current) => current.filter((message) => !turnIds.includes(message.id)))
        }
        return true
      }
      if (!modelReady) {
        restoreSubmission()
        return
      }
      if (request.attachments?.length) {
        try {
          const currentProfile = resolveActiveProfileOverrides(application)
          const capability =
            application.getPreference(PrefKey.AssistantConnectionMode, 'direct') === 'proxy'
              ? personalPreferences(application).enabled || proxyImagesAllowed
              : declaredDirectImageSupport(application, currentProfile.baseURL, currentProfile.model)
          if (attachmentImages(request.attachments).length && !capability) {
            throw new AssistantAttachmentError('assistantAttachmentErrorImageDisabled')
          }
          assertAttachmentBudget([
            request.attachments,
            ...messagesRef.current.map((message) => (message.kind === 'user' ? message.attachments : undefined)),
          ])
        } catch (error) {
          setMessagesSynced((previous) => [
            ...previous,
            localizedChatError(
              newId(),
              error instanceof AssistantAttachmentError ? error.key : 'assistantAttachmentErrorUnreadable',
            ),
          ])
          restoreSubmission()
          return
        }
      }
      const runMode = request.mode ?? conversationModeRef.current
      request = { ...request, mode: runMode }
      // React state is not a mutex. Two same-tick callers can both observe
      // `isRunning=false`; the live controller is the synchronous owner token.
      if (abortRef.current) {
        if (!abortRef.current.signal.aborted) {
          queueRef.current = [...queueRef.current, request]
          setQueue(queueRef.current)
        }
        return
      }
      setRecovery(undefined)
      activeRunModeRef.current = runMode
      const promptText = request.providerPrompt
      const controller = new AbortController()
      const runPrincipal = captureAssistantSessionPrincipal(application.sessions)
      const runSessionEpoch = sessionEpochRef.current
      const canFinalizeSession = () =>
        runSessionEpoch === sessionEpochRef.current &&
        assistantSessionPrincipalMatches(runPrincipal, captureAssistantSessionPrincipal(application.sessions)) &&
        (!runLeaseRef.current || runLeaseRef.current.canCheckpoint())
      const isSessionCurrent = () =>
        !controller.signal.aborted && canFinalizeSession() && (!runLeaseRef.current || runLeaseRef.current.isCurrent())
      if (!runPrincipal.valid || !isSessionCurrent()) {
        setMessagesSynced((prev) => [...prev, localizedChatError(newId(), 'assistantSendAccountUnverified')])
        restoreSubmission()
        return
      }
      const assistantSettingsScope = getAssistantAccountScope(application)
      if (!assistantSettingsScope) {
        setMessagesSynced((prev) => [...prev, localizedChatError(newId(), 'assistantSendAccountSettingsUnavailable')])
        restoreSubmission()
        return
      }
      const runPersona = getPersona(assistantSettingsScope)
      const runSampling = loadSamplingSettings(assistantSettingsScope)
      const availability = getSelectionAIAvailability(application, (key) => `settings:${key}`)
      if (!availability.available) {
        const key = isAssistantChatErrorKey(availability.reason) ? availability.reason : 'assistantNotConfigured'
        setMessagesSynced((prev) => [...prev, localizedChatError(newId(), key)])
        restoreSubmission()
        return
      }

      const currentAccountScope = application.sessions.getUser()?.uuid ?? `anonymous:${application.identifier}`
      if (request.directive && request.directive.accountScope !== currentAccountScope) {
        setMessagesSynced((prev) => [...prev, localizedChatError(newId(), 'assistantSendEditorRequestExpired')])
        return
      }

      let confirmBeforeWrite = application.getPreference(PrefKey.AssistantConfirmBeforeWrite, true)
      const activeContextSelection: AssistantContextSelection = request.directive
        ? {
            scope: 'collection',
            collection: { type: 'notes', uuids: request.directive.noteUuid ? [request.directive.noteUuid] : [] },
          }
        : (request.context ?? contextSelectionRef.current)
      const resolvedNoteUuids = new Set(resolveContextNoteUuids(application, activeContextSelection))
      if (request.directive?.noteUuid && !resolvedNoteUuids.has(request.directive.noteUuid)) {
        setMessagesSynced((prev) => [...prev, localizedChatError(newId(), 'assistantSendSourceNoteUnavailable')])
        return
      }
      abortRef.current = controller
      setIsStopping(false)
      setIsRunning(true)
      const pendingUserMessage: Extract<UIMessage, { kind: 'user' }> = {
        kind: 'user',
        id: newId(),
        text: promptText,
        ...(request.attachments?.length ? { attachments: request.attachments } : {}),
      }
      setPreparingPrompt(pendingUserMessage)
      const expectedNoteSnapshots = new Map<string, ReturnType<typeof captureAssistantNoteSnapshot>>()
      const excerptOnlyDirective = request.directive && request.directive.contextKind !== 'note'
      const selectedNoteUuids =
        excerptOnlyDirective || activeContextSelection.scope === 'selection' ? new Set<string>() : resolvedNoteUuids
      let builtContext: ReturnType<typeof buildContextForSelection>
      const shared = sharedChatRef.current
      let prepared = false
      try {
        if (!(await flushComposer())) {
          throw new AssistantChatSendError('assistantSendDraftSyncFailed')
        }
        try {
          if (!shared) {
            for (const noteUuid of resolvedNoteUuids) {
              await flushAssistantNoteEditors(application, noteUuid)
            }
          }
        } catch {
          if (!isSessionCurrent() || controller.signal.aborted) {
            return
          }
          setMessagesSynced((prev) => [...prev, localizedChatError(newId(), 'assistantSendNoteFlushFailed')])
          return
        }
        if (!isSessionCurrent() || controller.signal.aborted) {
          return
        }
        for (const noteUuid of resolvedNoteUuids) {
          const selected = application.items.findItem<SNNote>(noteUuid)
          if (selected && isNote(selected) && application.isAuthorizedToRenderItem(selected)) {
            expectedNoteSnapshots.set(noteUuid, captureAssistantNoteSnapshot(selected))
          }
        }
        // Whole-note ribbon actions scope tools to their captured originating note.
        // Selected-excerpt actions keep their narrower disclosure boundary.
        // The captured text is already in providerPrompt; avoid attaching it twice.
        builtContext = request.directive
          ? buildContextForSelection(application, {
              scope: 'collection',
              collection: { type: 'notes', uuids: [] },
            })
          : buildContextForSelection(application, activeContextSelection)

        // Achievements: one validated user message sent to the AI assistant (web-local).
        achievements.increment(METRICS.aiAssistantMessages)
        runIntentRef.current = promptText

        if (shared) {
          try {
            if (!shared.ready) {
              throw new AssistantChatSendError('assistantSendHistoryLoading')
            }
            const guard = await acquireAssistantChatRun(application, tabId, controller)
            runLeaseRef.current = {
              ...guard,
              // Stop retains terminal-write authority, but auth/key boundaries do not.
              canCheckpoint: () => runSessionEpoch === sessionEpochRef.current && guard.canCheckpoint(),
            }
            if (!isSessionCurrent() || controller.signal.aborted) {
              return
            }
            const canonical = await shared.refresh()
            if (!isSessionCurrent() || controller.signal.aborted) {
              return
            }
            if (shared.history && !canonical) {
              throw new AssistantChatSendError('assistantSendChatDeleted')
            }
            for (const noteUuid of resolvedNoteUuids) {
              await flushAssistantNoteEditors(application, noteUuid)
            }
            const freshScope = new Set(resolveContextNoteUuids(application, activeContextSelection))
            if (
              !isSessionCurrent() ||
              freshScope.size !== resolvedNoteUuids.size ||
              [...freshScope].some((uuid) => !resolvedNoteUuids.has(uuid))
            ) {
              throw new AssistantChatSendError('assistantSendContextChanged')
            }
            expectedNoteSnapshots.clear()
            for (const noteUuid of freshScope) {
              const selected = application.items.findItem<SNNote>(noteUuid)
              if (selected && isNote(selected) && application.isAuthorizedToRenderItem(selected)) {
                expectedNoteSnapshots.set(noteUuid, captureAssistantNoteSnapshot(selected))
              }
            }
            builtContext = request.directive
              ? buildContextForSelection(application, { scope: 'collection', collection: { type: 'notes', uuids: [] } })
              : buildContextForSelection(application, activeContextSelection)
            confirmBeforeWrite = application.getPreference(PrefKey.AssistantConfirmBeforeWrite, true)
            if (canonical && isSessionCurrent()) {
              const restored = hydrateAssistantHistory(canonical.messages)
              messagesRef.current = restored
              setMessages(restored)
              for (const name of canonical.deniedToolNames) {
                sessionToolDecisionsRef.current.set(name, false)
              }
            }
            if (!isSessionCurrent() || controller.signal.aborted) {
              return
            }
          } catch (error) {
            if (isSessionCurrent() && !controller.signal.aborted) {
              setMessagesSynced((previous) => [
                ...previous,
                localizedChatError(
                  newId(),
                  error instanceof AssistantChatSendError ? error.key : 'assistantSendReserveFailed',
                ),
              ])
            }
            return
          }
        }
        prepared = true
      } catch (error) {
        if (isSessionCurrent() && !controller.signal.aborted) {
          setMessagesSynced((previous) => [
            ...previous,
            localizedChatError(
              newId(),
              error instanceof AssistantChatSendError ? error.key : 'assistantSendPrepareFailed',
            ),
          ])
        }
        return
      } finally {
        if (!prepared) {
          await runLeaseRef.current?.release()
          runLeaseRef.current = null
          if (abortRef.current === controller) {
            abortRef.current = null
            if (mountedRef.current) {
              setIsRunning(false)
              if (isSessionCurrent() && !request.directive) {
                restoreSubmission()
              }
            }
          }
        }
        if (mountedRef.current) {
          setPreparingPrompt((pending) => (pending?.id === pendingUserMessage.id ? null : pending))
        }
      }
      const assistantId = newId()

      // History is the transcript BEFORE this prompt (read from the synced ref so
      // a queued run sees the previous run's messages).
      const priorHistory = boundProviderHistory(
        messagesRef.current.flatMap((message): AgentChatMessage[] => {
          if (message.kind === 'user') {
            return [
              {
                role: 'user',
                content: attachmentUserText(message.text, message.attachments),
                ...(attachmentImages(message.attachments).length
                  ? { images: attachmentImages(message.attachments) }
                  : {}),
              },
            ]
          }
          if (message.kind === 'assistant' && message.text) {
            return [{ role: 'assistant', content: message.text }]
          }
          return []
        }),
        Math.max(4_000, DEFAULT_PROVIDER_HISTORY_CHARACTER_BUDGET - builtContext.characters),
      )

      const messagesWithTurn: UIMessage[] = [
        ...messagesRef.current,
        pendingUserMessage,
        { kind: 'assistant', id: assistantId, text: '', tools: [], streaming: true },
      ]
      setMessagesSynced(() => messagesWithTurn)
      setTodos([])
      setSafetyReview(null)
      setIsRunning(true)
      // Make the user's turn durable before the provider request begins; later
      // streaming changes are checkpointed on a bounded throttle.
      let initiallyPersisted = await flushChatHistory()
      // Retrying storage before the provider starts cannot replay a model request.
      if (!initiallyPersisted && shared && isSessionCurrent() && !controller.signal.aborted) {
        initiallyPersisted = await flushChatHistory()
      }
      if (
        ((shared || messagesWithTurn.some((message) => message.kind === 'user' && message.attachments?.length)) &&
          !initiallyPersisted) ||
        !isSessionCurrent() ||
        controller.signal.aborted ||
        abortRef.current !== controller
      ) {
        if (!initiallyPersisted && isSessionCurrent() && !controller.signal.aborted) {
          restoreSubmission([pendingUserMessage.id, assistantId])
          const error = localizedChatError(newId(), 'assistantSendHistoryWriteFailed', historyFailureDetailRef.current)
          setMessagesSynced((current) => [
            ...current.map((message) => {
              return message.id === assistantId && message.kind === 'assistant'
                ? { ...message, streaming: false }
                : message
            }),
            error,
          ])
        }
        await runLeaseRef.current?.release()
        runLeaseRef.current = null
        if (abortRef.current === controller) {
          abortRef.current = null
        }
        if (mountedRef.current) {
          setIsRunning(false)
        }
        return
      }

      let activeAssistantId = assistantId
      let hasActiveText = false
      let hasRunText = false
      let hasRunTool = false
      let textAfterTools = false
      let actionDenied = false
      const reportRunFailure = (failure: Extract<UIMessage, { kind: 'error' }>) => {
        const progress = hasRunText || hasRunTool
        const restored = !progress && restoreSubmission([pendingUserMessage.id, assistantId]) === true
        if (!actionDenied && failure.errorKey !== 'assistantRunRepeatedFailures') {
          setRecovery({
            errorId: failure.id,
            userId: pendingUserMessage.id,
            request: { ...request, context: activeContextSelection },
            noteUuids: resolvedNoteUuids,
            restored,
            progress,
          })
        }
        setMessagesSynced((prev) => [...prev, failure])
      }
      let waitingForSteeredResponse = false
      const updateAssistant = (updater: (message: Extract<UIMessage, { kind: 'assistant' }>) => void) => {
        setMessagesSynced((prev) => {
          const existingIndex = prev.findIndex(
            (message) => message.id === activeAssistantId && message.kind === 'assistant',
          )
          if (existingIndex < 0) {
            const next: Extract<UIMessage, { kind: 'assistant' }> = {
              kind: 'assistant',
              id: activeAssistantId,
              text: '',
              tools: [],
              streaming: true,
            }
            updater(next)
            return [...prev, next]
          }
          return prev.map((message, index) => {
            if (index === existingIndex && message.kind === 'assistant') {
              const next = { ...message, tools: [...message.tools] }
              updater(next)
              return next
            }
            return message
          })
        })
      }
      const textDeltas = createAssistantTextDeltaBatcher((text) => {
        // Flush text received before Stop without accepting late provider callbacks.
        if (!canFinalizeSession()) {
          return
        }
        updateAssistant((message) => {
          message.text += text
        })
      })
      const beginSteeredResponse = () => {
        textDeltas.flush()
        updateAssistant((message) => {
          message.streaming = false
        })
        activeAssistantId = newId()
        hasActiveText = false
        textAfterTools = false
      }
      const finishRunActivities = () => {
        const activityIds = new Set(activeToolActivityIdsRef.current.values())
        setMessagesSynced((current) =>
          current.map((message) => {
            if (message.kind !== 'assistant') {
              return message
            }
            if (message.id !== activeAssistantId && !message.tools.some((tool) => activityIds.has(tool.id))) {
              return message
            }
            return {
              ...message,
              streaming: false,
              tools: message.tools.map((tool) => {
                return activityIds.has(tool.id) && tool.outcome === undefined
                  ? { ...tool, outcome: 'interrupted' as const }
                  : tool
              }),
            }
          }),
        )
      }

      const baseProvider = buildAssistantProvider(application, controller.signal, runLeaseRef.current?.proof, chatModel)
      const agentProvider: Provider = observeProviderTokenUsage(
        runLeaseRef.current ? serializeAssistantProvider(baseProvider) : baseProvider,
        (usage) => {
          if (mountedRef.current && isSessionCurrent()) {
            setChatTokenUsage((current) => accumulateChatTokenUsage(current, usage))
          }
        },
      )
      preflightProviderRef.current = agentProvider

      // Sub-agent runner backing the "delegate" tool: a focused nested run that
      // shares the provider and tools but cannot itself delegate (recursion guard).
      const runSubAgent = async (task: string, contextText?: string): Promise<string> => {
        const childPresence = trackToolPresence(false, selectedNoteUuids)
        // Sub-agents share the tools but report neither todos nor delegation to the
        // UI (the top-level run owns the visible plan).
        const subContext: AssistantToolContext = {
          ...toolContext,
          allowMutatingTools: false,
          requestConfirmation: childPresence.confirm,
          onAuthorization: (id, authorization) => childPresence.authorize(id, authorization.decision === 'allow'),
          onTodosChanged: undefined,
          requestUserAnswer: undefined,
          onNoteChange: undefined,
        }
        const subTools = new AssistantTools(application, subContext, false)
        const subPrompt = contextText ? `${task}\n\nContext:\n${contextText}` : task
        const sub = await run([{ role: 'user', content: subPrompt }], {
          provider: agentProvider,
          session: subTools,
          onToolCall: childPresence.prepare,
          onToolResult: childPresence.finish,
          systemPrompt: composeSystemPromptWithPersona(SUB_AGENT_SYSTEM_PROMPT, runPersona),
          maxSteps: 6,
          signal: controller.signal,
        }).finally(childPresence.reset)
        if (sub.errorCode === 'ACTION_NOT_ALLOWED') {
          throw new AssistantActionNotAllowedError(sub.finalText, sub.describeError)
        }
        return sub.finalText || '(sub-agent finished with no summary)'
      }

      let assistantPresence: ReturnType<typeof AssistantPresence.start> | undefined
      const hasExplicitNoteContext =
        !!request.directive?.noteUuid ||
        activeContextSelection.scope === 'current-note' ||
        activeContextSelection.scope === 'selection' ||
        (activeContextSelection.scope === 'collection' && activeContextSelection.collection?.type === 'notes')
      const presenceNoteUuid =
        hasExplicitNoteContext && resolvedNoteUuids.size === 1 ? [...resolvedNoteUuids][0] : undefined
      const allowMutatingTools = runMode !== 'plan' && runMode !== 'chat'
      let presenceClosed = false
      // The agent dispatches serially. Each delegate has its own call-id namespace.
      const trackToolPresence = (canWrite: boolean, scope: ReadonlySet<string>) => {
        let pending: AssistantToolCall | undefined
        let activeId: string | undefined
        const reset = () => {
          pending = undefined
          if (!activeId) {
            return
          }
          activeId = undefined
          if (presenceNoteUuid && !presenceClosed && isSessionCurrent()) {
            assistantPresence?.update(presenceNoteUuid, 'working')
          } else {
            assistantPresence?.dispose()
            assistantPresence = undefined
          }
        }
        const authorize = (id: string | undefined, approved: boolean) => {
          if (!id || pending?.id !== id) {
            return
          }
          const call = pending
          pending = undefined
          if (!approved || presenceClosed || !isSessionCurrent()) {
            return
          }
          try {
            const activity = toolPresenceTarget(application, call, scope, expectedNoteSnapshots)
            if (!activity || (!canWrite && activity.status === 'editing')) {
              return
            }
            activeId = id
            if (!assistantPresence) {
              assistantPresence = AssistantPresence.start({
                runId: newId(),
                userUuid: runPrincipal.userUuid,
                ...activity,
              })
            } else {
              assistantPresence.update(activity.noteUuid, activity.status)
            }
          } catch {
            // Presence is optional. A failed lookup must never interrupt the tool.
          }
        }
        return {
          prepare(call: AssistantToolCall) {
            reset()
            pending = call
          },
          authorize,
          async confirm(confirmation: AssistantToolConfirmation, signal?: AbortSignal) {
            const call = pending
            const approved = await requestConfirmation(confirmation, signal)
            if (call && pending === call && call.name === confirmation.name) {
              const args = call.args as Record<string, unknown> | null
              const sameTarget =
                args?.uuid === confirmation.args.uuid &&
                args?.noteUuid === confirmation.args.noteUuid &&
                args?.title === confirmation.args.title
              authorize(confirmation.callId, approved && !signal?.aborted && sameTarget)
            }
            return approved
          },
          finish(id: string) {
            if (pending?.id === id || activeId === id) {
              reset()
            }
          },
          reset,
        }
      }
      const presenceScope = new Set(selectedNoteUuids)
      let snapshotCount = expectedNoteSnapshots.size
      const toolPresence = trackToolPresence(allowMutatingTools, presenceScope)
      const disposeAssistantPresence = () => {
        presenceClosed = true
        assistantPresence?.dispose()
        assistantPresence = undefined
        toolPresence.reset()
      }
      const toolContext: AssistantToolContext = {
        allowMutatingTools,
        selectedNoteUuids,
        expectedNoteSnapshots,
        getAssistantMessageId: () => activeAssistantId,
        assistantRunId: assistantId,
        isSessionCurrent,
        confirmBeforeWrite,
        requestConfirmation: toolPresence.confirm,
        requestUserAnswer: async (question, signal) => {
          if (!isSessionCurrent()) {
            return null
          }
          const answer = await requestUserAnswer(question, signal ?? controller.signal)
          if (!isSessionCurrent() || !answer) {
            return null
          }
          // Keep the explicit clarification in encrypted chat history and future
          // context, rather than losing it with transient tool protocol results.
          setMessagesSynced((current) => [
            ...current,
            {
              kind: 'user',
              id: newId(),
              text: `Question: ${question.question}\n\nAnswer: ${answer.answer}`,
            },
          ])
          beginSteeredResponse()
          return answer
        },
        isWebToolDenied: (action) =>
          sessionToolDecisionsRef.current.get(`web.${action}`) === false || !isSessionCurrent(),
        requestWebConfirmation: async (action, value) => {
          if (sessionToolDecisionsRef.current.get(`web.${action}`) === false || !isSessionCurrent()) {
            return false
          }
          const approved = await confirmAssistantWebRequest(action, value)
          return approved && isSessionCurrent() && !controller.signal.aborted
        },
        shouldRequestConfirmation,
        onAuthorization: (callId, authorization) => {
          recordToolAuthorization(callId, authorization)
          toolPresence.authorize(callId, authorization.decision === 'allow')
        },
        presentPane: (paneId: AppPaneId) => presentPane(paneId),
        runSubAgent,
        onTodosChanged: (next) => setTodos(next),
        onNoteChange: (callId, change) => {
          if (!callId || !isSessionCurrent()) {
            return
          }
          const activityId = activeToolActivityIdsRef.current.get(callId)
          if (!activityId) {
            return
          }
          setMessagesSynced((current) =>
            retainNewestAssistantNoteChanges(
              current.map((message) => {
                if (message.kind !== 'assistant' || !message.tools.some((entry) => entry.id === activityId)) {
                  return message
                }
                return {
                  ...message,
                  tools: message.tools.map((entry) => {
                    return entry.id === activityId
                      ? {
                          ...entry,
                          noteChange: change,
                          noteChangePosition: 'after',
                          noteChangeError: undefined,
                        }
                      : entry
                  }),
                }
              }),
            ),
          )
        },
      }

      const tools = new AssistantTools(application, toolContext)
      activeToolActivityIdsRef.current.clear()

      // Assemble the user-chosen context (current note / all notes / collection)
      // and append it to the system prompt so the model can answer about the
      // selected notes without first calling tools. Bounded by a character budget
      // inside buildAssistantContext so broad scopes can't blow the token budget.
      // Layer the user's persona (style only) onto the immutable safety base prompt
      // FIRST, then append the note context. The persona can never override the
      // safety/anti-injection rules baked into ASSISTANT_SYSTEM_PROMPT (enforced by
      // composeSystemPromptWithPersona).
      const basePrompt = composeSystemPromptWithPersona(ASSISTANT_SYSTEM_PROMPT, runPersona)
      const targetPrompt = request.directive ? assistantDirectiveTargetInstructions(request.directive) : ''
      const destinationPrompt =
        activeContextSelection.scope === 'new-note'
          ? 'The user selected New note as the destination. No existing notes are in scope. When the user requests writing a note, create a new note rather than asking for an existing UUID. Selecting this context alone does not request a write. Research findings still require a confirmed save.'
          : activeContextSelection.scope === 'no-note'
            ? 'The user selected No note. No existing notes are in scope. Answer in the chat; do not create a note unless the user explicitly asks for one.'
            : ''
      const scopedPrompt = [basePrompt, targetPrompt, destinationPrompt].filter(Boolean).join('\n\n')
      const systemPrompt = builtContext.text
        ? `${scopedPrompt}\n\n${wrapUntrustedNoteContext(builtContext.text)}`
        : scopedPrompt

      if (presenceNoteUuid) {
        assistantPresence = AssistantPresence.start({
          runId: newId(),
          noteUuid: presenceNoteUuid,
          userUuid: runPrincipal.userUuid,
          status: 'working',
        })
      }
      controller.signal.addEventListener('abort', disposeAssistantPresence, { once: true })
      try {
        const result = await runConversationMode(
          runMode,
          [
            ...priorHistory,
            {
              role: 'user',
              content: attachmentUserText(promptText, request.attachments),
              ...(attachmentImages(request.attachments).length
                ? { images: attachmentImages(request.attachments) }
                : {}),
            },
          ],
          {
            provider: agentProvider,
            session: tools,
            systemPrompt,
            maxSteps: runSampling.maxSteps,
            maxRunTimeMs: getMaxRunTimeMs(runSampling),
            signal: controller.signal,
            control: {
              // Drain and inject any steering messages queued during this run.
              drainSteers: () => {
                const pending = steerQueueRef.current
                steerQueueRef.current = []
                return pending
              },
            },
            resumeInterruptedText: true,
            onToolRecovery: () => {
              if (!isSessionCurrent()) {
                return
              }
              textAfterTools = true
              setRepairingTool(true)
            },
            onTextDelta: (delta) => {
              if (!isSessionCurrent() || !delta) {
                return
              }
              setRepairingTool(false)
              if (textAfterTools && hasActiveText) {
                textDeltas.push('\n\n')
              }
              textAfterTools = false
              hasActiveText = true
              hasRunText = true
              waitingForSteeredResponse = false
              textDeltas.push(delta)
            },
            onSteer: () => {
              if (!isSessionCurrent()) {
                return
              }
              // The steer bubble is inserted immediately when the user submits it.
              // Start the model's revised response in a fresh assistant bubble so
              // it cannot be concatenated ahead of that user guidance. Multiple
              // steers drained at one boundary still share one response bubble.
              if (!waitingForSteeredResponse) {
                beginSteeredResponse()
                waitingForSteeredResponse = true
              }
            },
            onToolCall: (call) => {
              if (!isSessionCurrent()) {
                return
              }
              setRepairingTool(false)
              toolPresence.prepare(call)
              hasRunTool = true
              waitingForSteeredResponse = false
              textDeltas.flush()
              textAfterTools = true
              const activityId = newId()
              activeToolActivityIdsRef.current.set(call.id, activityId)
              updateAssistant((message) => {
                // This is ordinary visible model narration, not private reasoning.
                // Keep the backing transcript intact; collapse only the prefix before tools.
                message.progressTextLength = message.text.length
                message.tools.push({ id: activityId, providerCallId: call.id, name: call.name, args: call.args })
              })
            },
            onToolResult: (callId, _toolResult, outcome, describeFailure) => {
              toolPresence.finish(callId)
              if (!isSessionCurrent()) {
                return
              }
              // The tool session records application-issued IDs on successful
              // creation. Never expand actual tool permissions or excerpt scope.
              if (outcome === 'succeeded' && expectedNoteSnapshots.size > snapshotCount) {
                snapshotCount = expectedNoteSnapshots.size
                for (const uuid of expectedNoteSnapshots.keys()) {
                  if (!resolvedNoteUuids.has(uuid)) {
                    presenceScope.add(uuid)
                  }
                }
              }
              const activityId = activeToolActivityIdsRef.current.get(callId)
              if (activityId) {
                setMessagesSynced((current) =>
                  current.map((message) => {
                    if (message.kind !== 'assistant' || !message.tools.some((tool) => tool.id === activityId)) {
                      return message
                    }
                    return {
                      ...message,
                      tools: message.tools.map((tool) => {
                        return tool.id === activityId ? { ...tool, outcome, describeFailure } : tool
                      }),
                    }
                  }),
                )
              }
            },
          },
          {
            application,
            prompt: request.directive?.instruction ?? request.providerPrompt,
            contextText: attachmentUserText(
              request.directive?.selectedText ?? builtContext.text ?? '',
              request.attachments,
            ),
            images: attachmentImages(request.attachments),
            isCurrent: isSessionCurrent,
            onResearchProgress: (progress) => {
              if (isSessionCurrent() && !controller.signal.aborted) {
                setResearchProgress(progress)
              }
            },
            isWebToolDenied: (action) => sessionToolDecisionsRef.current.get(`web.${action}`) === false,
            requestWebConfirmation: async (action, value) => {
              const name = action === 'search' ? 'web.search' : 'web.fetch'
              if (sessionToolDecisionsRef.current.get(name) === false || !isSessionCurrent()) {
                return false
              }
              const approved = await confirmAssistantWebRequest(action, value, 'research')
              return approved && isSessionCurrent() && !controller.signal.aborted
            },
          },
        )

        if (!canFinalizeSession()) {
          const expired = new Error('Assistant operation expired when the signed-in account changed.')
          expired.name = 'AbortError'
          throw expired
        }

        textDeltas.flush()
        actionDenied = result.errorCode === 'ACTION_NOT_ALLOWED'
        if (
          (runMode === 'research' || runMode === 'deep-research') &&
          result.stopReason === 'end_turn' &&
          result.finalText.trim()
        ) {
          const report = { id: assistantId, text: result.finalText, scope: accountScope }
          researchReportsRef.current = [
            ...researchReportsRef.current.filter((entry) => entry.id !== report.id && entry.scope === accountScope),
            report,
          ]
          setResearchReports(researchReportsRef.current)
        }
        updateAssistant((message) => {
          message.streaming = false
          // An abort just after steering can return the previous response's
          // text. Keep that text in its original bubble instead of repeating it.
          if (
            !controller.signal.aborted &&
            result.stopReason !== 'error' &&
            !message.text &&
            (!hasRunText || hasActiveText)
          ) {
            message.text = result.finalText
            message.progressTextLength = undefined
          }
        })
        finishRunActivities()

        if (!controller.signal.aborted && result.stopReason === 'error') {
          reportRunFailure(
            result.errorKey || !result.finalText
              ? {
                  ...localizedChatError(newId(), result.errorKey ?? 'assistantSendRunFailed'),
                  ...(request.directive ? { recoveryDirective: request.directive } : {}),
                }
              : { kind: 'error', id: newId(), text: result.finalText, describeError: result.describeError },
          )
        }
      } catch (error) {
        textDeltas.flush()
        if (canFinalizeSession()) {
          finishRunActivities()
          if (!controller.signal.aborted) {
            reportRunFailure(
              error instanceof AssistantCompletionError
                ? {
                    kind: 'error',
                    id: newId(),
                    text: error.describe() ?? getAssistantCopy('assistantSendRunFailed'),
                    describeError: () => error.describe() ?? getAssistantCopy('assistantSendRunFailed'),
                  }
                : localizedChatError(
                    newId(),
                    error instanceof AssistantChatSendError ? error.key : 'assistantSendRunFailed',
                  ),
            )
          }
        }
      } finally {
        setRepairingTool(false)
        setResearchProgress(null)
        controller.signal.removeEventListener('abort', disposeAssistantPresence)
        disposeAssistantPresence()
        textDeltas.dispose()
        // This run retains ownership through the durable terminal checkpoint.
        // Otherwise the UI can start another run while this finally block is
        // awaiting storage, and the older block can clear/consume the new run's
        // refs or queue.
        await flushChatHistory()
        await runLeaseRef.current?.release()
        runLeaseRef.current = null
        if (abortRef.current === controller) {
          abortRef.current = null
          preflightProviderRef.current = null
          runIntentRef.current = ''
          activeToolActivityIdsRef.current.clear()
          if (isSessionCurrent()) {
            void refreshUsage()
          }
          // Chain into the next queued prompt unless the user interrupted.
          if (isSessionCurrent() && !controller.signal.aborted && !actionDenied && queueRef.current.length > 0) {
            const [next, ...rest] = queueRef.current
            queueRef.current = rest
            setQueue(rest)
            // The handoff is synchronous: React batches this with the next run's
            // `true`, while an early validation failure still leaves the UI idle.
            setIsRunning(false)
            void runPromptRef.current?.(next)
          } else if (mountedRef.current) {
            setIsRunning(false)
          }
        }
      }
    },
    [
      application,
      tabId,
      flushChatHistory,
      accountScope,
      presentPane,
      refreshUsage,
      proxyImagesAllowed,
      chatModel,
      modelReady,
      requestConfirmation,
      requestUserAnswer,
      recordToolAuthorization,
      setMessagesSynced,
      setInput,
      flushComposer,
      shouldRequestConfirmation,
    ],
  )

  runPromptRef.current = runPrompt

  const notifyFirstMessage = useCallback(
    (text: string) => {
      if (!hasSentRef.current) {
        hasSentRef.current = true
        onFirstUserMessage?.(text)
      }
    },
    [onFirstUserMessage],
  )

  useEffect(() => {
    if (!modelReady || !directive || consumedDirectiveIdsRef.current.has(directive.id)) {
      return
    }
    consumedDirectiveIdsRef.current.add(directive.id)
    if (consumedDirectiveIdsRef.current.size > 32) {
      consumedDirectiveIdsRef.current.delete(consumedDirectiveIdsRef.current.values().next().value!)
    }

    const activeAccountScope = application.sessions.getUser()?.uuid ?? `anonymous:${application.identifier}`
    if (directive.accountScope !== activeAccountScope) {
      onDirectiveConsumed?.(directive.id)
      return
    }

    setContextSelection(
      directive.contextKind === 'note'
        ? { scope: 'collection', collection: { type: 'notes', uuids: directive.noteUuid ? [directive.noteUuid] : [] } }
        : {
            scope: 'selection',
            excerpt: directive.noteUuid ? { noteUuid: directive.noteUuid, text: directive.selectedText } : undefined,
          },
    )
    notifyFirstMessage(directive.instruction)
    if (isRunning) {
      queueRef.current = [
        ...queueRef.current,
        { providerPrompt: directive.providerPrompt, directive, mode: conversationModeRef.current },
      ]
      setQueue(queueRef.current)
    } else {
      void runPromptRef.current?.({ providerPrompt: directive.providerPrompt, directive })
    }
    onDirectiveConsumed?.(directive.id)
  }, [application, directive, isRunning, modelReady, notifyFirstMessage, onDirectiveConsumed, setContextSelection])

  const handleSend = useCallback(() => {
    const trimmed = input.trim()
    if ((!trimmed && !attachments.length) || isRunning || abortRef.current || attachmentsBusy) {
      return
    }
    notifyFirstMessage(trimmed)
    const sent = attachmentsRef.current
    attachmentsRef.current = []
    setAttachments([])
    setInput('')
    void runPrompt({ providerPrompt: trimmed, attachments: sent, context: contextSelectionRef.current })
  }, [input, attachments, attachmentsBusy, isRunning, notifyFirstMessage, runPrompt, setInput])

  const retryRun = () => {
    if (!recovery || abortRef.current || attachmentsBusy || messagesRef.current.at(-1)?.id !== recovery.errorId) {
      return
    }
    const { request, noteUuids, restored, progress, userId } = recovery
    const scope = resolveContextNoteUuids(application, request.context)
    if (scope.length !== noteUuids.size || scope.some((id) => !noteUuids.has(id))) {
      setMessagesSynced((previous) => [...previous, localizedChatError(newId(), 'assistantSendContextChanged')])
      return
    }
    if (restored) {
      // The failed turn was removed from history. Send the original once, and
      // never overwrite a new draft or attach a different file.
      if (inputRef.current !== request.providerPrompt || !sameRetryFiles(attachmentsRef.current, request.attachments)) {
        return
      }
      attachmentsRef.current = []
      setAttachments([])
      setInput('')
      void runPrompt(request)
    } else if (messagesRef.current.some((entry) => entry.kind === 'user' && entry.id === userId)) {
      // The original turn is already in history. Resume from there without
      // replaying tool calls, attachments or the original selected text.
      const providerPrompt = copy(progress ? 'assistantContinuePrompt' : 'assistantTryAgain')
      const directive = request.directive
      void runPrompt({
        providerPrompt,
        mode: request.mode,
        context: request.context,
        ...(directive && { directive: { ...directive, instruction: providerPrompt, providerPrompt } }),
      })
    }
  }

  // Steer: inject guidance into the in-flight run without restarting it.
  const handleSteer = useCallback(() => {
    const trimmed = input.trim()
    if (!trimmed || !isRunning || attachmentsRef.current.length) {
      return
    }
    steerQueueRef.current = [...steerQueueRef.current, trimmed]
    runIntentRef.current = trimmed
    setMessagesSynced((prev) => [...prev, { kind: 'user', id: newId(), text: trimmed, steered: true }])
    setInput('')
  }, [input, isRunning, setMessagesSynced, setInput])

  // Queue: line up a follow-up prompt to run after the current one finishes.
  const handleQueue = useCallback(() => {
    const trimmed = input.trim()
    if ((!trimmed && !attachments.length) || attachmentsBusy) {
      return
    }
    notifyFirstMessage(trimmed)
    const sent = attachmentsRef.current
    attachmentsRef.current = []
    setAttachments([])
    queueRef.current = [
      ...queueRef.current,
      {
        providerPrompt: trimmed,
        mode: conversationModeRef.current,
        attachments: sent,
        context: contextSelectionRef.current,
      },
    ]
    setQueue(queueRef.current)
    setInput('')
  }, [input, attachments, attachmentsBusy, notifyFirstMessage, setInput])

  const dismissNotice = useCallback(
    (choice: NoticeDismissalChoice) => {
      persistAssistantNoticeDismissed(accountScope, choice)
      const remembered = readAssistantNoticeDismissed(accountScope)
      // Storage-disabled/full browsers can still dismiss this mounted chat.
      setNoticeSessionDismissed(choice === 'once' || !remembered)
      setNoticeStoredDismissed(remembered)
      window.dispatchEvent(new CustomEvent('assistant-notice-changed', { detail: { accountScope } }))
      setNoticeDismissalOpen(false)
    },
    [accountScope],
  )

  const removeQueued = useCallback((index: number) => {
    queueRef.current = queueRef.current.filter((_, i) => i !== index)
    setQueue(queueRef.current)
  }, [])

  // Interrupt: abort the current run and drop any pending steers/queue.
  const handleStop = useCallback(() => {
    if (abortRef.current && !abortRef.current.signal.aborted) {
      setIsStopping(true)
    }
    queueRef.current = []
    setQueue([])
    steerQueueRef.current = []
    resolveConfirmation(false)
    abortRef.current?.abort()
  }, [resolveConfirmation])

  const isConfigured = assistantAvailability.available

  // A short, human-readable summary of what the active scope would send, shared
  // by the inline warning and the data-exposure notice so the user always knows
  // how much note content reaches the AI provider.
  const contextSummary = useMemo(() => describeContextPreview(contextPreview, copy), [contextPreview, copy])
  let researchWebStatus: string | undefined
  if (researchProgress?.kind === 'researching-web') {
    const locale = i18n.resolvedLanguage
    const duration = new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
    const phase =
      researchProgress.phase === 'searching'
        ? 'assistantSearchingReading'
        : researchProgress.phase === 'summarizing'
          ? 'assistantSummarizingEvidence'
          : 'assistantPlanningSearch'
    researchWebStatus = [
      copy('assistantResearchSourceProgress', {
        phase: copy(phase),
        sources: researchProgress.sourceCount,
        limit: researchProgress.maxSources,
      }),
      duration.format(Math.floor(researchProgress.elapsedMs / 60_000)),
    ].join(' · ')
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {isRunning && (
        <div className="border-border bg-default flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5">
          <span className="text-passive-1 text-xs" role="status">
            {isStopping
              ? copy('assistantStopping')
              : preparingPrompt
                ? copy('assistantPreparingRequest')
                : copy('assistantCurrentRequest')}
          </span>
          <button
            type="button"
            aria-label={copy('assistantStopCurrentRequest')}
            title={copy('assistantStopHelp')}
            data-localize-tooltip=""
            disabled={isStopping}
            onClick={handleStop}
            className="text-text hover:bg-contrast focus-visible:ring-info inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs outline-none focus-visible:ring-2 disabled:cursor-wait disabled:opacity-50"
          >
            <span aria-hidden className="h-2 w-2 rounded-sm bg-current" />
            {isStopping ? copy('assistantStopping') : copy('assistantStop')}
          </button>
        </div>
      )}
      {historyFailure && (
        <div role="alert" className="border-warning bg-warning-faded text-text border-b px-3 py-2 text-xs">
          {historyFailure === 'read'
            ? copy('assistantChatReadFailed')
            : copy('assistantChatWriteFailed', {
                detail: historyFailureDetail
                  ? assistantChatStorageMessage(historyFailureDetail.code, copy)
                  : copy('assistantRetryStorage'),
              })}
          {historyFailureDetail && <span> {formatChatStorageDiagnostic(historyFailureDetail, copy)}</span>}
          {historyFailure === 'write' && effectivePersistenceAllowed && (
            <button type="button" className="ms-2 font-semibold underline" onClick={() => void flushChatHistory()}>
              {copy('assistantRetryChatStorage')}
            </button>
          )}
        </div>
      )}
      {todos.length > 0 && (
        <div className="border-border bg-default border-b px-4 py-2">
          <div className="text-passive-1 mb-1 text-xs font-semibold tracking-wide uppercase">
            {copy('assistantPlan')}
          </div>
          <ul className="flex flex-col gap-1">
            {todos.map((todo, index) => (
              <li key={index} className="flex items-start gap-2 text-sm">
                <span
                  className={classNames(
                    'mt-0.5 w-4 flex-shrink-0 text-center',
                    todo.status === 'completed' && 'text-success',
                    todo.status === 'in_progress' && 'text-info',
                    todo.status === 'pending' && 'text-passive-1',
                  )}
                  aria-hidden
                >
                  {todo.status === 'completed' ? '✓' : todo.status === 'in_progress' ? '◐' : '○'}
                </span>
                <span
                  className={classNames(
                    todo.status === 'completed' && 'text-passive-1 line-through',
                    todo.status === 'in_progress' && 'text-text font-medium',
                    todo.status === 'pending' && 'text-neutral',
                  )}
                >
                  {todo.content}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div ref={scrollRef} onScroll={onMessageScroll} className="min-h-0 flex-grow overflow-y-auto px-3 py-3">
        {messages.length === 0 && !preparingPrompt && recentChats}
        {permissionError && (
          <div role="alert" className="text-danger mb-2 text-xs">
            {copy('assistantToolPermissionsSaveFailed')}
          </div>
        )}
        {!noticeDismissed && (
          <div className="border-warning bg-warning-faded mb-4 rounded border border-solid p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="text-warning text-sm font-semibold">{copy('assistantPrivacyNoticeTitle')}</div>
              <button
                className="text-warning hover:bg-warning-faded -mt-1 -mr-1 flex-shrink-0 rounded p-1"
                onClick={() => setNoticeDismissalOpen(true)}
                aria-label={copy('assistantDismissNotice')}
                title={copy('assistantDismiss')}
                data-localize-tooltip=""
              >
                <Icon type="close" size="small" />
              </button>
            </div>
            <div className="text-warning mt-1 text-sm">{copy('assistantPrivacyNoticeExplanation')}</div>
            <div className="text-warning mt-2 text-sm font-semibold">{contextSummary}</div>
          </div>
        )}
        {!isConfigured && (
          <div className="border-border bg-contrast text-neutral mb-4 rounded border p-3 text-sm">
            {assistantAvailability.reason || copy('assistantNotConfigured')}
            <div className="mt-2">
              <Button small onClick={() => application.preferencesController.openPreferences('assistant')}>
                {copy('assistantOpenSettings')}
              </Button>
            </div>
          </div>
        )}
        {messages.length === 0 && !preparingPrompt && isConfigured && (
          <div className="text-passive-0 text-sm">{copy('assistantEmptyChat')}</div>
        )}
        <div className="flex flex-col gap-2.5">
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              onApplyNoteChange={applyNoteChangeHistory}
              onRemoveMessage={removeMessage}
              onEditRequest={
                message.kind === 'error' && message === messages.at(-1) && !isRunning && !preparingPrompt
                  ? () => composerField.current?.focus()
                  : undefined
              }
              onSettings={
                message.kind === 'error'
                  ? () => application.preferencesController.openPreferences('assistant')
                  : undefined
              }
              retryLabel={
                recovery?.progress && message.kind === 'error' && message.errorKey
                  ? copy('assistantContinueResponse')
                  : copy('assistantTryAgain')
              }
              onRetryRun={
                recovery?.errorId === message.id &&
                message === messages.at(-1) &&
                isConfigured &&
                modelReady &&
                !isRunning &&
                !preparingPrompt &&
                !attachmentsBusy &&
                (!recovery.restored ||
                  (input === recovery.request.providerPrompt &&
                    sameRetryFiles(attachments, recovery.request.attachments)))
                  ? retryRun
                  : undefined
              }
              onRecover={
                recovery?.errorId !== message.id &&
                message.kind === 'error' &&
                message === messages.at(-1) &&
                messages.some((entry) => entry.kind === 'user') &&
                isConfigured &&
                modelReady &&
                !isRunning &&
                !preparingPrompt
                  ? (providerPrompt) => {
                      if (abortRef.current || messagesRef.current.at(-1)?.id !== message.id) {
                        return
                      }
                      const directive = message.recoveryDirective
                      void runPrompt({
                        providerPrompt,
                        context: contextSelectionRef.current,
                        ...(directive && { directive: { ...directive, instruction: providerPrompt, providerPrompt } }),
                      })
                    }
                  : undefined
              }
            />
          ))}
          {isRunning && repairingTool && (
            <div role="status" className="text-passive-1 text-xs">
              {copy('assistantRepairingTool')}
            </div>
          )}
          {isRunning && researchProgress && (
            <div role="status" className="text-passive-1 text-xs">
              {researchWebStatus ??
                copy(researchProgress.kind === 'synthesizing' ? 'assistantWritingResearch' : 'assistantResearching')}
            </div>
          )}
          {!isRunning &&
            researchReports
              .filter((report) => report.scope === accountScope && messages.some((message) => message.id === report.id))
              .map((researchReport) => (
                <div key={`${accountScope}:${researchReport.id}`}>
                  {researchRetentionWarnings.includes(researchReport.id) && (
                    <p role="alert" className="text-warning text-xs">
                      {copy('assistantResearchRetentionWarning')}
                    </p>
                  )}
                  <SaveResearchReport
                    application={application}
                    report={researchReport.text}
                    reportId={researchReport.id}
                  />
                </div>
              ))}
          {preparingPrompt && (
            <div className="max-w-[85%] min-w-0 self-end" aria-label={copy('assistantPreparingMessage')}>
              <div className="bg-info text-info-contrast rounded-lg px-2.5 py-1.5 text-sm leading-5">
                {preparingPrompt.attachments?.length ? (
                  <AttachmentPreview attachments={preparingPrompt.attachments} />
                ) : null}
                <div className="whitespace-pre-wrap">
                  {parseAssistantDirectivePrompt(preparingPrompt.text)?.instruction ?? preparingPrompt.text}
                </div>
              </div>
              <div className="text-passive-1 mt-0.5 flex items-center justify-end gap-1 text-xs" role="status">
                <Spinner className="h-3 w-3" />
                {isStopping ? copy('assistantStopping') : copy('assistantPreparing')}
              </div>
            </div>
          )}
          {pendingConfirmation && (
            <InlineAssistantConfirmation
              request={pendingConfirmation.request}
              reviewReason={pendingConfirmation.reviewReason}
              irreversible={isIrreversibleAssistantTool(pendingConfirmation.request)}
              canAllowAll={canPreflightAutoAllow(pendingConfirmation.request)}
              onResolve={resolveConfirmation}
            />
          )}
          {userQuestion.pending && (
            <AssistantQuestionCard
              key={userQuestion.pending.token}
              question={userQuestion.pending.question}
              onAnswer={userQuestion.answer}
            />
          )}
          {safetyReview && (
            <div className="border-info bg-info-faded text-info max-w-[85%] self-start rounded border px-3 py-2 text-xs">
              {copy(safetyReview)}
            </div>
          )}
        </div>
      </div>

      <div className="border-border bg-contrast shrink-0 border-t px-3 py-2">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <ContextSelector
            application={application}
            selection={contextSelection}
            onChange={handleContextChange}
            disabled={isRunning}
          />
          <AssistantToolPermissionSelector
            value={toolPermissionMode}
            disabled={pendingToolPermissionMode !== null}
            onChange={(next) => {
              sessionToolDecisionsRef.current.clear()
              historyCheckpointRef.current?.schedule()
              setPermissionError(false)
              setPendingToolPermissionMode(next)
              pendingPermissionWrite.current = true
              const revision = ++permissionWriteRevision.current
              void Promise.all([
                application.setPreference(PrefKey.AssistantToolPermissionMode, next),
                // Every richer mode fails safe on older clients, which understand
                // only the legacy ask-before-write boolean.
                application.setPreference(PrefKey.AssistantConfirmBeforeWrite, legacyConfirmBeforeWriteForMode(next)),
              ])
                .then(() => {
                  if (
                    mountedRef.current &&
                    permissionWriteRevision.current === revision &&
                    application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read') !== next
                  ) {
                    throw new Error('Tool permission preference was not applied')
                  }
                  if (mountedRef.current && permissionWriteRevision.current === revision) {
                    chatToolPermissionModeRef.current = next
                    setChatToolPermissionMode(next)
                    composerUpdateRef.current({ toolPermissionMode: next })
                  }
                })
                .catch(() => {
                  if (mountedRef.current && permissionWriteRevision.current === revision) {
                    setPermissionError(true)
                  }
                })
                .finally(() => {
                  if (mountedRef.current && permissionWriteRevision.current === revision) {
                    pendingPermissionWrite.current = false
                    setPendingToolPermissionMode(null)
                    toolPermissionModeRef.current =
                      chatToolPermissionModeRef.current ??
                      application.getPreference(PrefKey.AssistantToolPermissionMode, 'allow-read')
                  }
                })
            }}
          />
          <AssistantModeSelector
            value={isRunning ? activeRunModeRef.current : conversationMode}
            onChange={(mode) => {
              if (!abortRef.current) {
                onModeChange?.(mode)
              }
            }}
            disabled={isRunning}
          />
          <div className="ml-auto">
            <AssistantTranscriptCopyButton messages={messages} />
          </div>
        </div>
        {personalActive && !chatModel && (
          <PersonalModelControls
            discovery={personalModels}
            disabled={isRunning}
            value={chatSelection}
            onChange={(selection) => setChatChoice({ accountScope, tabId, selection })}
          />
        )}
        {personalActive && chatModel && (
          <details className="mb-2 text-sm">
            <summary className="text-info cursor-pointer truncate">
              ChatGPT · {personalModels.models.find((item) => item.model === chatModel.model)?.label} {chatModel.effort}
            </summary>
            <PersonalModelControls
              discovery={personalModels}
              disabled={isRunning}
              value={chatSelection}
              onChange={(selection) => setChatChoice({ accountScope, tabId, selection })}
              reset={() => setChatChoice(undefined)}
            />
          </details>
        )}
        {Boolean(composerSync.error) && (
          <div role="alert" className="text-warning mb-2 text-xs">
            {copy('assistantDraftSyncError')}
            <button type="button" className="ml-1 underline" onClick={() => void composerSync.flush()}>
              {copy('assistantRetry')}
            </button>
          </div>
        )}
        {!noticeDismissed && (
          <div className="text-warning mb-2 flex items-start gap-2 text-xs">
            <div className="min-w-0 flex-1">
              {copy('assistantPrivacyReminder')} {contextSummary}
            </div>
            <button
              type="button"
              className="hover:bg-warning-faded shrink-0 rounded p-0.5 focus-visible:outline focus-visible:outline-2"
              aria-label={copy('assistantHidePrivacyReminder')}
              onClick={() => setNoticeDismissalOpen(true)}
            >
              <Icon type="close" size="small" />
            </button>
          </div>
        )}
        {queue.length > 0 && (
          <div className="mb-2 flex flex-col gap-1">
            {queue.map((item, index) => (
              <div
                key={index}
                className="border-border bg-default text-passive-0 flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs"
              >
                <span className="truncate">
                  <span className="text-neutral mr-1 font-semibold">{copy('assistantQueued')}</span>
                  {parseAssistantDirectivePrompt(item.providerPrompt)?.instruction ?? item.providerPrompt}
                </span>
                <button
                  className="hover:bg-contrast rounded p-0.5"
                  onClick={() => removeQueued(index)}
                  aria-label={copy('assistantRemoveFromQueue')}
                  title={copy('assistantRemoveFromQueue')}
                  data-localize-tooltip=""
                >
                  <Icon type="close" size="small" />
                </button>
              </div>
            ))}
          </div>
        )}
        <AssistantComposer
          editorRef={composerField}
          attachments={attachments}
          attachmentError={attachmentError ? copy(attachmentError) : undefined}
          attachmentsBusy={attachmentsBusy}
          imagesAllowed={imagesAllowed}
          onFiles={(files) => void handleFiles(files)}
          onRemoveAttachment={(index) => {
            const next = attachmentsRef.current.filter((_, item) => item !== index)
            attachmentsRef.current = next
            setAttachments(next)
            composerUpdateRef.current({
              draft: inputRef.current || next.length ? { text: inputRef.current, attachments: next } : null,
            })
            setAttachmentError(undefined)
          }}
          input={input}
          running={isRunning}
          stopping={isRunning && isStopping}
          configured={isConfigured && modelReady}
          allowSteering={
            (isRunning ? activeRunModeRef.current : conversationMode) !== 'research' &&
            (isRunning ? activeRunModeRef.current : conversationMode) !== 'deep-research'
          }
          onInput={setInput}
          onSend={handleSend}
          onSteer={handleSteer}
          onQueue={handleQueue}
          onStop={handleStop}
        />
        <AssistantUsageMeter
          fiveHour={tokenWindows?.fiveHour}
          weekly={tokenWindows?.weekly}
          chat={chatTokenUsage}
          className="border-border mt-2 border-t pt-2"
        />
      </div>
      {noticeDismissalOpen && (
        <AssistantNoticeDismissal onSelect={dismissNotice} onClose={() => setNoticeDismissalOpen(false)} />
      )}
    </div>
  )
}

export const MessageBubble = memo(function MessageBubble({
  message,
  onApplyNoteChange,
  onRemoveMessage,
  onRecover,
  onRetryRun,
  onEditRequest,
  onSettings,
  retryLabel,
}: {
  onEditRequest?: () => void
  onSettings?: () => void
  retryLabel?: string
  onRetryRun?: () => void
  onRecover?: (prompt: string) => void
  message: UIMessage
  onApplyNoteChange: (toolId: string, direction: AssistantNoteChangeDirection) => void
  onRemoveMessage: (messageId: string) => void | Promise<void>
}) {
  const copy = useAssistantCopy()
  if (message.kind === 'user') {
    const directive = parseAssistantDirectivePrompt(message.text)
    return (
      <AssistantMessageActions message={message} onRemoveMessage={onRemoveMessage}>
        {(messageTextRef) => (
          <div className="bg-info text-info-contrast min-w-0 rounded-lg px-2.5 py-1.5 text-sm leading-5">
            {message.attachments?.length ? <AttachmentPreview attachments={message.attachments} /> : null}
            {message.steered && (
              <div className="mb-0.5 text-xs font-semibold opacity-80">{copy('assistantSteeredMessage')}</div>
            )}
            {directive ? (
              <div ref={messageTextRef} className="flex flex-col gap-2">
                <div className="font-medium whitespace-pre-wrap">{directive.instruction}</div>
                <div className="border-info-contrast/30 bg-info-contrast/10 max-h-48 overflow-y-auto rounded border px-2 py-1.5 text-xs whitespace-pre-wrap">
                  <div className="mb-1 font-semibold opacity-80">{copy('assistantSelectedText')}</div>
                  {directive.selectedText}
                  {directive.selectionTruncated && (
                    <div className="mt-1 italic opacity-80">{copy('assistantSelectionTruncated')}</div>
                  )}
                </div>
              </div>
            ) : (
              <div ref={messageTextRef} className="whitespace-pre-wrap">
                {message.text}
              </div>
            )}
          </div>
        )}
      </AssistantMessageActions>
    )
  }

  if (message.kind === 'error') {
    const interrupted =
      message.errorKey === 'assistantTransportProxyInterrupted' ||
      message.errorKey === 'assistantTransportProxyIncomplete' ||
      message.errorKey === 'assistantTransportDirectInterrupted'
    const retry = message.errorKey === 'assistantRunRepeatedFailures'
    const text = message.errorKey
      ? renderAssistantChatError(message.errorKey, copy, message.storageFailure)
      : (message.describeError?.() ?? message.text)
    return (
      <AssistantMessageActions message={{ ...message, text }} onRemoveMessage={onRemoveMessage}>
        {(messageTextRef) => (
          <div className="border-danger bg-default text-danger rounded-lg border px-2.5 py-1.5 text-sm leading-5">
            <div ref={messageTextRef}>{text}</div>
            <div className="text-text mt-1 flex flex-wrap gap-2 text-xs">
              {onEditRequest && (
                <button type="button" className="hover:underline" onClick={onEditRequest}>
                  {copy('assistantReviseRequest')}
                </button>
              )}
              {onSettings && (
                <button type="button" className="hover:underline" onClick={onSettings}>
                  {copy('assistantOpenSettings')}
                </button>
              )}
            </div>
            {onRetryRun && (
              <div className="mt-2">
                <Button small label={retryLabel ?? copy('assistantTryAgain')} onClick={onRetryRun} />
              </div>
            )}
            {!onRetryRun && onRecover && (interrupted || retry) && (
              <div className="mt-2">
                <Button
                  small
                  label={copy(interrupted ? 'assistantContinueResponse' : 'assistantTryAgain')}
                  onClick={() =>
                    onRecover(copy(interrupted ? 'assistantContinuePrompt' : 'assistantRetryChangesPrompt'))
                  }
                />
              </div>
            )}
          </div>
        )}
      </AssistantMessageActions>
    )
  }

  const progressTextLength =
    message.tools.length > 0 ? Math.min(message.progressTextLength ?? 0, message.text.length) : 0
  const progressText = message.text.slice(0, progressTextLength)
  const answerText = progressTextLength > 0 ? message.text.slice(progressTextLength).replace(/^\n\n/, '') : message.text
  return (
    <AssistantMessageActions message={message} onRemoveMessage={onRemoveMessage}>
      {(messageTextRef) => (
        <div className="min-w-0">
          {(message.tools.length > 0 ||
            Object.values(message.activityOmittedCounts ?? {}).some((count) => count > 0)) && (
            <AssistantActivityGroup
              omittedCounts={message.activityOmittedCounts}
              streaming={message.streaming}
              tools={message.tools.map((tool) => ({
                label: describeAssistantTool(tool.name, tool.persistedLabel ? {} : tool.args, copy).label,
                outcome: tool.outcome,
                changed: Boolean(tool.noteChange),
              }))}
              selectableText={
                progressText && (
                  <div
                    ref={!answerText ? messageTextRef : undefined}
                    aria-label={copy('assistantActivityUpdates')}
                    className="text-passive-1 whitespace-pre-wrap"
                  >
                    {progressText}
                  </div>
                )
              }
            >
              {message.tools.map((tool) => (
                <ToolActivity key={tool.id} tool={tool} onApplyNoteChange={onApplyNoteChange} />
              ))}
            </AssistantActivityGroup>
          )}
          {(answerText || (message.streaming && message.tools.length === 0)) && (
            <AssistantMessageContent text={answerText} streaming={message.streaming} messageTextRef={messageTextRef} />
          )}
        </div>
      )}
    </AssistantMessageActions>
  )
})

export const ToolActivity = memo(function ToolActivity({
  tool,
  onApplyNoteChange,
}: {
  tool: ToolEntry
  onApplyNoteChange: (toolId: string, direction: AssistantNoteChangeDirection) => void
}) {
  const copy = useAssistantCopy()
  const language = i18n.resolvedLanguage ?? 'en-US'
  const number = useMemo(() => new Intl.NumberFormat(language), [language])
  const { label, detail } = describeAssistantTool(tool.name, tool.persistedLabel ? {} : tool.args, copy)
  const state =
    tool.outcome === undefined
      ? copy('assistantWorking')
      : tool.outcome === 'succeeded'
        ? copy('assistantCompleted')
        : tool.outcome === 'denied'
          ? copy('assistantDenied')
          : tool.outcome === 'interrupted'
            ? copy('assistantInterrupted')
            : copy('assistantNeedsAttention')
  const authorization = tool.authorization
    ? tool.authorization.decision === 'deny'
      ? tool.authorization.source === 'user-chat'
        ? copy('assistantDeniedForChat')
        : copy('assistantDeniedOnce')
      : tool.authorization.source === 'safety-review'
        ? copy('assistantSafetyReviewAllowed')
        : tool.authorization.source === 'user-chat'
          ? copy('assistantAllowedSafetyReviewEnabled')
          : tool.authorization.source === 'user-once'
            ? copy('assistantAllowedOnce')
            : copy('assistantAllowedByPermissions')
    : undefined
  return (
    <details
      open={tool.outcome === 'failed' && tool.describeFailure ? true : undefined}
      className="border-border bg-contrast text-neutral group rounded border px-2 py-1 text-[11px] leading-4"
    >
      <summary className="flex min-w-0 cursor-pointer items-center gap-1.5 select-none">
        <Icon type="chevron-right" size="small" className="shrink-0 transition-transform group-open:rotate-90" />
        <span className="min-w-0 flex-1 truncate font-medium" title={label}>
          {label}
        </span>
        {tool.noteChange && tool.outcome === 'succeeded' && (
          <span className="shrink-0 tabular-nums">
            <bdi className="text-success">+{number.format(tool.noteChange.addedLines)}</bdi>{' '}
            <bdi className="text-danger">−{number.format(tool.noteChange.removedLines)}</bdi>
          </span>
        )}
        <span
          className={classNames(
            'shrink-0 whitespace-nowrap',
            tool.outcome === 'failed' || tool.outcome === 'denied' ? 'text-danger' : 'text-passive-1',
          )}
        >
          {state}
        </span>
      </summary>
      {!tool.persistedLabel && detail && <div className="text-passive-0 mt-1 whitespace-pre-wrap">{detail}</div>}
      {tool.describeFailure && (
        <div className="text-danger mt-1 whitespace-pre-wrap">{tool.describeFailure().slice(0, 1000)}</div>
      )}
      {authorization && tool.outcome !== 'failed' && <div className="text-passive-1 mt-1">{authorization}</div>}
      {tool.noteChange && tool.outcome === 'succeeded' && (
        <div className="border-border mt-2 border-t pt-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {copy('assistantReviewChanges')} ·{' '}
              <bdi className="text-success">+{number.format(tool.noteChange.addedLines)}</bdi>{' '}
              <bdi className="text-danger">−{number.format(tool.noteChange.removedLines)}</bdi>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="border-border hover:bg-default rounded border px-2 py-1 font-medium disabled:cursor-not-allowed disabled:opacity-40"
                disabled={tool.noteChangePending || tool.noteChangePosition === 'before'}
                onClick={() => onApplyNoteChange(tool.id, 'undo')}
              >
                {copy('assistantUndo')}
              </button>
              <button
                type="button"
                className="border-border hover:bg-default rounded border px-2 py-1 font-medium disabled:cursor-not-allowed disabled:opacity-40"
                disabled={tool.noteChangePending || tool.noteChangePosition !== 'before'}
                onClick={() => onApplyNoteChange(tool.id, 'redo')}
              >
                {copy('assistantRedo')}
              </button>
            </div>
          </div>
          <AssistantChangeDiff
            patch={tool.noteChange.patch}
            noteTitle={tool.noteChange.after.title || tool.noteChange.before.title}
            truncated={tool.noteChange.truncated}
          />
          {tool.noteChangePending && <div className="text-passive-1 mt-1">{copy('assistantApplying')}</div>}
          {tool.noteChangeError && (
            <div className="text-danger mt-1" role="alert">
              {copy(tool.noteChangeError)}
            </div>
          )}
        </div>
      )}
    </details>
  )
})

const InlineAssistantConfirmation = ({
  request,
  reviewReason,
  irreversible,
  canAllowAll,
  onResolve,
}: {
  request: AssistantToolConfirmation
  reviewReason?: AssistantActionReviewReason | 'assistantApprovalTelegramRequired' | 'assistantApprovalPolicyChanged'
  irreversible: boolean
  canAllowAll: boolean
  onResolve: (approved: boolean, rememberForThisChat?: boolean) => void
}) => {
  const copy = useAssistantCopy()
  const confirmation = describeAssistantToolConfirmation(request, copy)
  const allowAll = copy('assistantAllowAll')
  const denyAll = copy('assistantDenyAll')
  return (
    <section
      className="border-warning bg-warning-faded max-w-[85%] self-start rounded border p-3 text-sm"
      aria-label={copy('assistantActionApproval')}
    >
      <div className="text-warning font-semibold">{confirmation.label}</div>
      {(confirmation.detail || !reviewReason) && (
        <p className="text-text mt-1">{confirmation.detail || copy('assistantReadyForChange')}</p>
      )}
      {reviewReason && <p className="text-text mt-1">{copy(reviewReason)}</p>}
      {confirmation.fields.length > 0 && (
        <dl className="border-warning/30 bg-default/40 mt-3 space-y-1.5 rounded border p-2 text-xs">
          {confirmation.fields.map((field) => (
            <div key={field.label} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
              <dt className="text-passive-1 font-semibold">{field.label}</dt>
              <dd className="text-text break-words whitespace-pre-wrap">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {confirmation.reviewIncomplete && (
        <p className="text-warning mt-2 text-xs font-semibold">{copy('assistantReviewIncomplete')}</p>
      )}
      <p className="text-passive-0 mt-3 text-xs">
        {irreversible
          ? copy('assistantIrreversible', { denyAll })
          : canAllowAll
            ? copy('assistantSafetyReviewedModeHelp', { allowAll, denyAll })
            : copy('assistantExplicitDecisionHelp', { denyAll })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button primary small label={copy('assistantAllowOnce')} onClick={() => onResolve(true)} />
        {canAllowAll && <Button primary small label={allowAll} onClick={() => onResolve(true, true)} />}
        <Button small label={copy('assistantDenyOnce')} onClick={() => onResolve(false)} />
        <Button small colorStyle="danger" label={denyAll} onClick={() => onResolve(false, true)} />
      </div>
    </section>
  )
}

const ConversationPanelObserved = observer(ConversationPanelImpl)

export default ConversationPanelObserved
