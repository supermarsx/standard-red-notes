/**
 * Human-facing labels for assistant tool activity and approvals. Tool names and
 * arguments are an implementation protocol; they should not leak straight into
 * the chat UI or a decision the user has to make.
 */

import { getAssistantCopy, type AssistantCopy } from './assistantCopy'

export type AssistantToolConfirmation = {
  name: string
  args: Record<string, unknown>
  /** Opaque local correlation id; never displayed or sent to the provider. */
  callId?: string
}

export type AssistantToolPresentation = {
  label: string
  detail?: string
}

export type AssistantConfirmationPresentation = AssistantToolPresentation & {
  title: string
  confirmButtonText: string
  confirmButtonStyle?: 'danger' | 'info'
  fields: AssistantConfirmationField[]
  /** True when the bounded card omits or truncates material action input. */
  reviewIncomplete: boolean
}

export type AssistantConfirmationField = {
  label: string
  value: string
}

const MAX_VALUE_LENGTH = 280
const MAX_FIELDS = 6
const SENSITIVE_FIELD = /(password|secret|token|api[_-]?key|authorization|credential|cookie)/i
const TARGET_FIELDS = ['targetTitle', 'targetShortId', 'targetTagTitle', 'targetTagShortId'] as const
const FIELD_LABELS = {
  achievement: 'assistantFieldAchievement',
  action: 'assistantFieldAction',
  base: 'assistantFieldBase',
  commentId: 'assistantFieldCommentId',
  datetime: 'assistantFieldDatetime',
  doi: 'assistantFieldDoi',
  editorIdentifier: 'assistantFieldEditorIdentifier',
  email: 'assistantFieldEmail',
  enabled: 'assistantFieldEnabled',
  endPage: 'assistantFieldEndPage',
  find: 'assistantFieldFind',
  format: 'assistantFieldFormat',
  fullReplacement: 'assistantFieldFullReplacement',
  includeArchived: 'assistantFieldIncludeArchived',
  includeTrashed: 'assistantFieldIncludeTrashed',
  key: 'assistantFieldKey',
  kind: 'assistantFieldKind',
  limit: 'assistantFieldLimit',
  markdown: 'assistantFieldMarkdown',
  message: 'assistantFieldMessage',
  notifyOthers: 'assistantFieldNotifyOthers',
  number: 'assistantFieldNumber',
  offset: 'assistantFieldOffset',
  operations: 'assistantFieldOperations',
  options: 'assistantFieldOptions',
  page: 'assistantFieldPage',
  path: 'assistantFieldPath',
  perNote: 'assistantFieldPerNote',
  provider: 'assistantFieldProvider',
  query: 'assistantFieldQuery',
  question: 'assistantFieldQuestion',
  recurrence: 'assistantFieldRecurrence',
  ref: 'assistantFieldRef',
  repository: 'assistantFieldRepository',
  section: 'assistantFieldSection',
  setting: 'assistantFieldSetting',
  site: 'assistantFieldSite',
  startPage: 'assistantFieldStartPage',
  tag: 'assistantFieldTag',
  target: 'assistantFieldTarget',
  text: 'assistantFieldText',
  theme: 'assistantFieldTheme',
  title: 'assistantFieldTitle',
  todoId: 'assistantFieldTodoId',
  todos: 'assistantFieldTodos',
  updateId: 'assistantFieldUpdateId',
  url: 'assistantFieldUrl',
  value: 'assistantFieldValue',
  view: 'assistantFieldView',
  visibility: 'assistantFieldVisibility',
  targetTitle: 'assistantFieldTargetTitle',
  targetShortId: 'assistantFieldTargetShortId',
  targetTagTitle: 'assistantFieldTargetTagTitle',
  targetTagShortId: 'assistantFieldTargetTagShortId',
  existingComment: 'assistantFieldExistingComment',
  apiKey: 'assistantFieldApiKey',
} as const
const NOTE_ACTION_LABELS = {
  pin: 'assistantToolPinNote',
  unpin: 'assistantToolUnpinNote',
  archive: 'assistantToolArchiveNote',
  unarchive: 'assistantToolUnarchiveNote',
  star: 'assistantToolStarNote',
  unstar: 'assistantToolUnstarNote',
  trash: 'assistantToolTrashNote',
  untrash: 'assistantToolRestoreNote',
} as const
const COMMENT_ACTION_LABELS = {
  add: 'assistantToolDetailCommentAdd',
  reply: 'assistantToolDetailCommentReply',
  edit: 'assistantToolDetailCommentEdit',
  resolve: 'assistantToolDetailCommentResolve',
  reopen: 'assistantToolDetailCommentReopen',
  delete: 'assistantToolDetailCommentDelete',
  'purge-mine': 'assistantToolDetailCommentPurgeMine',
  'purge-all': 'assistantToolDetailCommentPurgeAll',
} as const

const NAVIGATION_DETAILS = {
  navigation: 'assistantToolDetailOpenTags',
  tags: 'assistantToolDetailOpenTags',
  items: 'assistantToolDetailOpenNotes',
  notes: 'assistantToolDetailOpenNotes',
  editor: 'assistantToolDetailOpenEditor',
  note: 'assistantToolDetailOpenEditor',
} as const

const humanize = (value: string) =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())

const truncate = (value: string, max = MAX_VALUE_LENGTH) => {
  return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value
}

function presentValueWithCompleteness(
  key: string,
  value: unknown,
  copy: AssistantCopy,
): { value: string; complete: boolean } {
  if (SENSITIVE_FIELD.test(key)) {
    return { value: copy('assistantFieldHiddenValue'), complete: false }
  }
  if (typeof value === 'string') {
    const normalized = value.replace(/\s+/g, ' ').trim()
    const emptyValue =
      key === 'targetTitle'
        ? 'assistantUntitledNote'
        : key === 'targetTagTitle'
          ? 'assistantFieldUntitledTag'
          : 'assistantFieldEmptyValue'
    return { value: truncate(normalized) || copy(emptyValue), complete: normalized.length <= MAX_VALUE_LENGTH }
  }
  if (value === null) {
    return { value: copy('assistantFieldNoneValue'), complete: true }
  }
  if (typeof value === 'undefined') {
    return { value: copy('assistantFieldUnsetValue'), complete: true }
  }
  if (typeof value === 'object') {
    try {
      const serialized = JSON.stringify(value)
      return { value: truncate(serialized), complete: serialized.length <= MAX_VALUE_LENGTH }
    } catch {
      return { value: copy('assistantFieldUnavailableValue'), complete: false }
    }
  }
  const serialized = String(value)
  return { value: truncate(serialized), complete: serialized.length <= MAX_VALUE_LENGTH }
}

function presentValue(key: string, value: unknown, copy: AssistantCopy): string {
  return presentValueWithCompleteness(key, value, copy).value
}

function fieldLabel(key: string, copy: AssistantCopy): string {
  return Object.hasOwn(FIELD_LABELS, key) ? copy(FIELD_LABELS[key as keyof typeof FIELD_LABELS]) : humanize(key)
}

function visibleFields(args: Record<string, unknown>): [string, unknown][] {
  return Object.entries(args).filter(([key]) => key !== 'uuid' && key !== 'noteUuid' && key !== 'tagUuid')
}

function confirmationFields(
  args: Record<string, unknown>,
  copy: AssistantCopy,
): {
  fields: AssistantConfirmationField[]
  reviewIncomplete: boolean
} {
  const visible = visibleFields(args)
  const priorities = TARGET_FIELDS.flatMap((targetKey) => {
    const match = visible.find(([key]) => key === targetKey)
    return match ? [match] : []
  })
  const remaining = visible.filter(([key]) => !TARGET_FIELDS.includes(key as (typeof TARGET_FIELDS)[number]))
  const ordered = [...priorities, ...remaining]
  const shown = ordered.slice(0, MAX_FIELDS).map(([key, value]) => {
    const presented = presentValueWithCompleteness(key, value, copy)
    return { field: { label: fieldLabel(key, copy), value: presented.value }, complete: presented.complete }
  })
  return {
    fields: shown.map(({ field }) => field),
    reviewIncomplete: ordered.length > MAX_FIELDS || shown.some(({ complete }) => !complete),
  }
}

function fieldsDetail(args: Record<string, unknown>, copy: AssistantCopy): string | undefined {
  const entries = visibleFields(args)
  if (entries.length === 0) {
    return undefined
  }
  const shown = entries
    .slice(0, MAX_FIELDS)
    .map(([key, value]) =>
      copy('assistantFieldWithValue', { label: fieldLabel(key, copy), value: presentValue(key, value, copy) }),
    )
  if (entries.length > MAX_FIELDS) {
    shown.push(copy('assistantFieldMore', { count: entries.length - MAX_FIELDS }))
  }
  return shown.join(' • ')
}

/** A concise, friendly status card for an in-flight or completed tool call. */
export function describeAssistantTool(
  name: string,
  rawArgs: unknown,
  copy: AssistantCopy = getAssistantCopy,
): AssistantToolPresentation {
  const args = isRecord(rawArgs) ? rawArgs : {}
  const title =
    typeof args.title === 'string' && args.title.trim() ? `“${truncate(args.title.trim(), 100)}”` : undefined

  switch (name) {
    case 'assistant.askUser':
      return { label: copy('assistantToolClarify'), detail: copy('assistantToolDetailClarify') }
    case 'notes.create':
    case 'notes.createSuper':
      return {
        label: copy('assistantToolCreateNote'),
        detail: title ? copy('assistantToolDetailNewNote', { title }) : copy('assistantToolDetailPrepareNote'),
      }
    case 'notes.update':
    case 'notes.updateSuper':
      return {
        label: copy('assistantToolUpdateNote'),
        detail: title ? copy('assistantToolDetailUpdateTitle', { title }) : copy('assistantToolDetailUpdateNote'),
      }
    case 'workbook.format':
    case 'format.apply':
    case 'format.insert':
    case 'format.move':
    case 'format.delete':
    case 'spreadsheet.create':
    case 'spreadsheet.setFormula':
    case 'spreadsheet.updateRange':
    case 'charts.create':
    case 'charts.linkData':
    case 'charts.update':
    case 'charts.unlink':
      return {
        label: copy('assistantToolPatchBlocks'),
        detail:
          typeof args.changeTitle === 'string'
            ? truncate(args.changeTitle, 120)
            : copy('assistantToolDetailPatchBlocks'),
      }
    case 'notes.patchBlocks':
      if (
        Array.isArray(args.operations) &&
        args.operations.length > 0 &&
        args.operations.every((operation) => isRecord(operation) && operation.type === 'update-mermaid')
      ) {
        return {
          label: copy('assistantToolUpdateMermaid'),
          detail: copy('assistantToolDetailMermaid'),
        }
      }
      return {
        label: copy('assistantToolPatchBlocks'),
        detail: copy('assistantToolDetailPatchBlocks'),
      }
    case 'notes.delete':
      return { label: copy('assistantToolDeleteNote'), detail: copy('assistantToolDetailDeleteNote') }
    case 'tags.create':
      return {
        label: copy('assistantToolCreateTag'),
        detail: title ? copy('assistantToolDetailNewTag', { title }) : undefined,
      }
    case 'tags.assign':
      return { label: copy('assistantToolAddTag'), detail: copy('assistantToolDetailAddTag') }
    case 'tags.unassign':
      return { label: copy('assistantToolRemoveTag'), detail: copy('assistantToolDetailRemoveTag') }
    case 'app.setPreference':
      return { label: copy('assistantToolPreference'), detail: fieldsDetail(args, copy) }
    case 'app.setTheme':
      return {
        label: copy('assistantToolTheme'),
        detail:
          typeof args.theme === 'string'
            ? copy('assistantToolDetailTheme', { theme: presentValue('theme', args.theme, copy) })
            : undefined,
      }
    case 'app.noteAction': {
      const action = args.action
      const key =
        typeof action === 'string' && Object.hasOwn(NOTE_ACTION_LABELS, action)
          ? NOTE_ACTION_LABELS[action as keyof typeof NOTE_ACTION_LABELS]
          : 'assistantToolNoteStatus'
      return { label: copy(key), detail: copy('assistantToolDetailNoteStatus') }
    }
    case 'reminders.set':
      return { label: copy('assistantToolSetReminder'), detail: fieldsDetail(args, copy) }
    case 'reminders.list':
      return { label: copy('assistantToolListReminders') }
    case 'reminders.clear':
      return { label: copy('assistantToolClearReminders'), detail: copy('assistantToolDetailClearReminders') }
    case 'configure_achievements':
      return { label: copy('assistantToolAchievementSettings'), detail: fieldsDetail(args, copy) }
    case 'get_achievements':
      return { label: copy('assistantToolReadAchievements') }
    case 'notes.search':
    case 'notes.retrieve':
      return {
        label: copy('assistantToolSearchNotes'),
        detail:
          typeof args.query === 'string'
            ? copy('assistantToolDetailSearch', { query: presentValue('query', args.query, copy) })
            : undefined,
      }
    case 'notes.read':
    case 'notes.readSuper':
    case 'workbook.inspect':
    case 'format.inspect':
    case 'charts.inspect':
    case 'charts.validate':
    case 'spreadsheet.inspect':
    case 'spreadsheet.evaluate':
    case 'spreadsheet.readRange':
    case 'notes.readBlocks':
      return { label: copy('assistantToolReadNote'), detail: copy('assistantToolDetailReadNote') }
    case 'comments.list':
      return {
        label: copy('assistantToolReadComments'),
        detail: copy(
          args.visibility === 'private'
            ? 'assistantToolDetailReadPrivateComments'
            : 'assistantToolDetailReadSharedComments',
        ),
      }
    case 'comments.manage': {
      const action = args.action
      const key =
        typeof action === 'string' && Object.hasOwn(COMMENT_ACTION_LABELS, action)
          ? COMMENT_ACTION_LABELS[action as keyof typeof COMMENT_ACTION_LABELS]
          : 'assistantToolUpdateComments'
      return {
        label: copy('assistantToolUpdateComments'),
        detail: copy(
          args.visibility === 'private'
            ? 'assistantToolDetailPrivateCommentAction'
            : 'assistantToolDetailSharedCommentAction',
          { action: copy(key) },
        ),
      }
    }
    case 'notes.list':
      return { label: copy('assistantToolListNotes') }
    case 'tags.list':
      return { label: copy('assistantToolListTags') }
    case 'app.openNote':
      return { label: copy('assistantToolOpenNote') }
    case 'app.navigate': {
      const target = args.target
      return {
        label: copy('assistantToolNavigate'),
        detail:
          typeof target === 'string' && Object.hasOwn(NAVIGATION_DETAILS, target)
            ? copy(NAVIGATION_DETAILS[target as keyof typeof NAVIGATION_DETAILS])
            : undefined,
      }
    }
    case 'todo.write':
      return { label: copy('assistantToolPlan') }
    case 'web.search':
      return {
        label: copy('assistantToolWebSearch'),
        detail:
          typeof args.query === 'string'
            ? copy('assistantToolDetailSearch', { query: presentValue('query', args.query, copy) })
            : undefined,
      }
    case 'telegram.inbox':
      return { label: copy('assistantToolTelegramInbox') }
    case 'telegram.reply':
      return { label: copy('assistantToolTelegramReply') }
    case 'web.repository':
      return { label: copy('assistantToolRepository') }
    case 'web.academic':
      return { label: copy('assistantToolAcademic') }
    case 'web.pdf':
      return { label: copy('assistantToolPdf') }
    case 'web.fetch':
      return { label: copy('assistantToolWebFetch') }
    case 'delegate':
      return {
        label: copy('assistantToolDelegate'),
        detail: typeof args.task === 'string' ? presentValue('task', args.task, copy) : undefined,
      }
    default:
      return { label: copy('assistantToolUnknown') }
  }
}

/** Format an approval prompt without exposing raw tool protocol or unbounded note text. */
export function describeAssistantToolConfirmation(
  { name, args }: AssistantToolConfirmation,
  copy: AssistantCopy = getAssistantCopy,
): AssistantConfirmationPresentation {
  const presentation = describeAssistantTool(name, args, copy)
  const destructive = isIrreversibleAssistantTool({ name, args })
  const summary = confirmationFields(args, copy)
  const fields =
    name === 'telegram.reply' && typeof args.text === 'string'
      ? [
          { label: copy('assistantDestination'), value: copy('assistantApprovalTelegramDestination') },
          { label: copy('assistantApprovalTelegramReplyTo'), value: String(args.updateId) },
          { label: copy('assistantApprovalMessage'), value: args.text.slice(0, 4096) },
        ]
      : summary.fields
  const reviewIncomplete =
    name === 'telegram.reply' && typeof args.text === 'string' ? args.text.length > 4096 : summary.reviewIncomplete
  return {
    title: copy(destructive ? 'assistantApprovalConfirmTitle' : 'assistantApprovalAllowTitle'),
    confirmButtonText: copy(destructive ? 'assistantApprovalAllowChange' : 'assistantApprovalAllow'),
    confirmButtonStyle: destructive ? 'danger' : 'info',
    ...presentation,
    fields,
    reviewIncomplete,
  }
}

/**
 * Destructive operations retain an explicit approval even if the user has
 * allowed a reversible action for the rest of this chat. This is deliberately
 * deterministic; model output never decides the safety boundary.
 */
export function isIrreversibleAssistantTool({ name, args }: AssistantToolConfirmation): boolean {
  return (
    name === 'notes.delete' ||
    (name === 'comments.manage' && ['delete', 'purge-mine', 'purge-all'].includes(String(args.action))) ||
    name === 'reminders.clear' ||
    args.action === 'trash' ||
    (name === 'configure_achievements' && args.setting === 'reset')
  )
}

export function formatAssistantConfirmationText(
  presentation: AssistantConfirmationPresentation,
  copy: AssistantCopy = getAssistantCopy,
): string {
  return [
    presentation.label,
    presentation.detail,
    ...presentation.fields.map((field) => copy('assistantFieldWithValue', field)),
  ]
    .filter(Boolean)
    .join(' — ')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
