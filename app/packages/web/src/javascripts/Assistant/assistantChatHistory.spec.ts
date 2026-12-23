/** @jest-environment jsdom */
import { TextDecoder, TextEncoder } from 'node:util'
import {
  AssistantChatHistoryStorage,
  assistantChatRetainsFullText,
  ASSISTANT_CHAT_HISTORY_CHECKPOINT_DELAY_MS,
  ASSISTANT_CHAT_HISTORY_LEGACY_KEY_PREFIX,
  ASSISTANT_CHAT_HISTORY_STORAGE_KEY_PREFIX,
  PersistedAssistantMessage,
  createAssistantChatHistoryCheckpoint,
  deleteAssistantChatHistory,
  persistAssistantChatHistory,
  persistAssistantChatHistoryStrict,
  readAssistantChatHistory,
  readAssistantChatHistoryResult,
  sanitizeAssistantChatMessages,
} from './assistantChatHistory'

beforeAll(() => {
  Object.assign(globalThis, { TextEncoder, TextDecoder })
})

const createStorage = () => {
  const values = new Map<string, unknown>()
  const storage: AssistantChatHistoryStorage = {
    getValue: <T>(key: string) => values.get(key) as T,
    setValue: (key, value) => void values.set(key, value),
    removeValue: async (key) => void values.delete(key),
  }
  return { storage, values }
}

const keyFor = (accountScope: string, tabId: string) =>
  `${ASSISTANT_CHAT_HISTORY_STORAGE_KEY_PREFIX}:${encodeURIComponent(accountScope)}:${encodeURIComponent(tabId)}`

describe('assistant chat history checkpoints', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('preserves known error copy keys without applying them to authored messages or accepting arbitrary keys', () => {
    const text = 'Saved message text'
    const [error, provider, oldError, unknownKey, unknownSettingsKey, authored] = sanitizeAssistantChatMessages([
      { kind: 'error', id: 'known', text, errorKey: 'assistantSendChatBusy' },
      { kind: 'error', id: 'provider', text, errorKey: 'settings:assistantProviderConfigure' },
      { kind: 'error', id: 'older', text },
      { kind: 'error', id: 'unknown', text, errorKey: 'assistantDeleteMessageConfirm' },
      { kind: 'error', id: 'unknown-settings', text, errorKey: 'settings:assistantSettingsTitle' },
      { kind: 'user', id: 'authored', text, errorKey: 'assistantSendChatBusy' },
    ])
    expect(error).toEqual({ kind: 'error', id: 'known', text, errorKey: 'assistantSendChatBusy' })
    expect(provider).toEqual({ kind: 'error', id: 'provider', text, errorKey: 'settings:assistantProviderConfigure' })
    expect(oldError).toEqual({ kind: 'error', id: 'older', text })
    expect(unknownKey).toEqual({ kind: 'error', id: 'unknown', text })
    expect(unknownSettingsKey).toEqual({ kind: 'error', id: 'unknown-settings', text })
    expect(authored).toEqual({ kind: 'user', id: 'authored', text })
  })

  it('retains only allowlisted storage diagnostics on matching error messages', () => {
    const text = 'Saved fallback text'
    const storageFailure = { code: 'SYNC_FAILED', stage: 'checkpoint', cause: 'TypeError', detail: 'private text' }
    const error = { kind: 'error', text, errorKey: 'assistantSendHistoryWriteFailed' }
    const [valid, invalidCause, invalidCode, otherError, authored] = sanitizeAssistantChatMessages([
      { ...error, id: 'valid', storageFailure },
      { ...error, id: 'invalid-cause', storageFailure: { ...storageFailure, cause: 'private text' } },
      { ...error, id: 'invalid-code', storageFailure: { ...storageFailure, code: { toString: null } } },
      { ...error, id: 'wrong-key', errorKey: 'assistantSendChatBusy', storageFailure },
      { ...error, id: 'authored', kind: 'user', storageFailure },
    ])
    expect(valid.storageFailure).toEqual({ code: 'SYNC_FAILED', stage: 'checkpoint', cause: 'TypeError' })
    expect(invalidCause.storageFailure).toEqual({ code: 'SYNC_FAILED', stage: 'checkpoint' })
    expect(invalidCode.storageFailure).toBeUndefined()
    expect(otherError.storageFailure).toBeUndefined()
    expect(authored.storageFailure).toBeUndefined()
  })

  it('preserves a bounded activity text prefix without accepting invalid hiding offsets', () => {
    const message = {
      id: 'assistant-progress',
      kind: 'assistant',
      text: 'Checking.\n\nAnswer.',
      progressTextLength: 9,
      activities: [{ id: 'read', name: 'notes.read', label: 'Read note', outcome: 'succeeded' }],
    }
    expect(sanitizeAssistantChatMessages([message])[0].progressTextLength).toBe(9)
    for (const offset of [-1, 999, 1.5, '9']) {
      expect(
        sanitizeAssistantChatMessages([{ ...message, progressTextLength: offset }])[0].progressTextLength,
      ).toBeUndefined()
    }
    expect(sanitizeAssistantChatMessages([{ ...message, activities: [] }])[0].progressTextLength).toBeUndefined()
    expect(sanitizeAssistantChatMessages([{ ...message, kind: 'user' }])[0].progressTextLength).toBeUndefined()
  })

  it('coalesces a streaming burst into at most one encrypted-store write per interval', async () => {
    const write = jest.fn(async () => undefined)
    const checkpoint = createAssistantChatHistoryCheckpoint(write)

    for (let elapsed = 0; elapsed < ASSISTANT_CHAT_HISTORY_CHECKPOINT_DELAY_MS; elapsed += 50) {
      checkpoint.schedule()
      jest.advanceTimersByTime(50)
    }
    await Promise.resolve()

    expect(write).toHaveBeenCalledTimes(1)
  })

  it('flushes immediately at explicit durability points and cancels the timer', async () => {
    const write = jest.fn(async () => undefined)
    const checkpoint = createAssistantChatHistoryCheckpoint(write)

    checkpoint.schedule()
    await checkpoint.flush()
    jest.advanceTimersByTime(ASSISTANT_CHAT_HISTORY_CHECKPOINT_DELAY_MS)
    await Promise.resolve()

    expect(write).toHaveBeenCalledTimes(1)
  })

  it('coalesces repeated intervals during a slow checkpoint into one trailing write', async () => {
    let release!: () => void
    const write = jest
      .fn<Promise<void>, []>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve
          }),
      )
      .mockResolvedValue(undefined)
    const checkpoint = createAssistantChatHistoryCheckpoint(write)
    const first = checkpoint.flush()
    await Promise.resolve()
    for (let i = 0; i < 20; i++) {
      checkpoint.schedule()
      await jest.advanceTimersByTimeAsync(ASSISTANT_CHAT_HISTORY_CHECKPOINT_DELAY_MS)
    }
    expect(write).toHaveBeenCalledTimes(1)
    let terminalComplete = false
    const terminal = checkpoint.flush().then(() => {
      terminalComplete = true
    })
    expect(terminalComplete).toBe(false)
    release()
    await Promise.all([first, terminal])
    expect(write).toHaveBeenCalledTimes(2)
    expect(terminalComplete).toBe(true)
  })

  it('keeps later terminal checkpoints usable after one durable write rejection', async () => {
    const write = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('disk unavailable'))
      .mockResolvedValue(undefined)
    const checkpoint = createAssistantChatHistoryCheckpoint(write)

    await expect(checkpoint.flush()).rejects.toThrow('disk unavailable')
    await expect(checkpoint.flush()).resolves.toBeUndefined()
    expect(write).toHaveBeenCalledTimes(2)
  })
})

describe('assistant chat history', () => {
  beforeEach(() => localStorage.clear())

  it('is scoped by account and tab', async () => {
    const { storage } = createStorage()
    await persistAssistantChatHistory(storage, 'account-a', 'tab-a', [{ kind: 'user', id: '1', text: 'Hello' }])
    expect(readAssistantChatHistory(storage, 'account-a', 'tab-a')).toEqual([{ kind: 'user', id: '1', text: 'Hello' }])
    expect(readAssistantChatHistory(storage, 'account-b', 'tab-a')).toEqual([])
  })

  it('bounds retained text and deletes only the requested transcript', async () => {
    const { storage } = createStorage()
    await persistAssistantChatHistory(storage, 'account', 'one', [
      { kind: 'assistant', id: '1', text: 'x'.repeat(250_000) },
    ])
    await persistAssistantChatHistory(storage, 'account', 'two', [{ kind: 'error', id: '2', text: 'Keep this' }])
    expect(readAssistantChatHistory(storage, 'account', 'one')[0].text).toHaveLength(240_000)
    await deleteAssistantChatHistory(storage, 'account', 'one')
    expect(readAssistantChatHistory(storage, 'account', 'one')).toEqual([])
    expect(readAssistantChatHistory(storage, 'account', 'two')).toEqual([{ kind: 'error', id: '2', text: 'Keep this' }])
  })

  it('reads v1 application history and emits v3 on the next persistence', async () => {
    const { storage, values } = createStorage()
    const key = keyFor('account', 'existing')
    values.set(key, {
      version: 1,
      messages: [
        {
          kind: 'assistant',
          id: 'old',
          text: 'Still readable',
          activities: [{ id: 'not-v1', name: 'ignored', label: 'Ignored', outcome: 'succeeded' }],
        },
      ],
    })

    const messages = readAssistantChatHistory(storage, 'account', 'existing')
    expect(messages).toEqual([{ kind: 'assistant', id: 'old', text: 'Still readable' }])

    await persistAssistantChatHistory(storage, 'account', 'existing', messages)
    expect(values.get(key)).toEqual({ version: 3, messages })
  })

  it('migrates a valid v1 plaintext transcript into v3 application storage', () => {
    const { storage, values } = createStorage()
    const legacyKey = `${ASSISTANT_CHAT_HISTORY_LEGACY_KEY_PREFIX}:account:legacy`
    localStorage.setItem(
      legacyKey,
      JSON.stringify({ version: 1, messages: [{ kind: 'user', id: '1', text: 'Move me' }] }),
    )

    expect(readAssistantChatHistory(storage, 'account', 'legacy')).toEqual([{ kind: 'user', id: '1', text: 'Move me' }])
    expect(localStorage.getItem(legacyKey)).toBeNull()
    expect(values.get(keyFor('account', 'legacy'))).toEqual({
      version: 3,
      messages: [{ kind: 'user', id: '1', text: 'Move me' }],
    })
  })

  it('reads v2 audit history without accepting v3-only note changes', () => {
    const { storage, values } = createStorage()
    values.set(keyFor('account', 'v2'), {
      version: 2,
      messages: [
        {
          kind: 'assistant',
          id: 'message-1',
          text: 'Done',
          activities: [
            {
              id: 'call-1',
              name: 'notes.update',
              label: 'Updated note',
              outcome: 'succeeded',
              noteChange: { noteUuid: 'must-not-be-read-from-v2' },
            },
          ],
        },
      ],
    })

    expect(readAssistantChatHistory(storage, 'account', 'v2')).toEqual([
      {
        kind: 'assistant',
        id: 'message-1',
        text: 'Done',
        activities: [{ id: 'call-1', name: 'notes.update', label: 'Updated note', outcome: 'succeeded' }],
      },
    ])
  })

  it('round trips only the v3 display, audit, and bounded first-party note-change schema', async () => {
    const { storage, values } = createStorage()
    const before = {
      title: 'Original',
      text: 'Before',
      previewPlain: 'Before',
      noteType: 'plain-text',
      futureSnapshotField: 'snapshot-secret',
    }
    const after = {
      title: 'Updated',
      text: 'After',
      previewPlain: 'After',
      previewHtml: '<p>After</p>',
      noteType: 'plain-text',
      editorIdentifier: 'org.standardnotes.plain-editor',
    }
    const unsafeActivity = {
      id: 'call-1',
      name: 'notes.update',
      label: 'Update the selected note',
      authorization: { decision: 'allow', source: 'user-once', token: 'authorization-secret' },
      outcome: 'succeeded',
      arguments: { notePassword: 'argument-secret' },
      result: 'result-secret',
      secret: 'top-secret',
      futureField: 'future-secret',
      noteChange: {
        noteUuid: 'note-uuid',
        noteTitle: 'Updated',
        before,
        after,
        patch: 'diff --git a/note.md b/note.md\n--- a/note.md\n+++ b/note.md\n@@ -1,1 +1,1 @@\n-Before\n+After',
        addedLines: 1,
        removedLines: 1,
        truncated: false,
        position: 'after',
        futureChangeField: 'change-secret',
      },
    }
    const messages = [
      {
        kind: 'assistant',
        id: 'message-1',
        text: 'Done',
        activities: [unsafeActivity],
        futureMessageField: 'also-not-persisted',
      },
    ] as unknown as PersistedAssistantMessage[]

    await persistAssistantChatHistory(storage, 'account', 'v3', messages)

    const expected = [
      {
        kind: 'assistant',
        id: 'message-1',
        text: 'Done',
        activities: [
          {
            id: 'call-1',
            name: 'notes.update',
            label: 'Update the selected note',
            authorization: { decision: 'allow', source: 'user-once' },
            outcome: 'succeeded',
            noteChange: {
              noteUuid: 'note-uuid',
              noteTitle: 'Updated',
              before: {
                title: 'Original',
                text: 'Before',
                previewPlain: 'Before',
                noteType: 'plain-text',
              },
              after,
              patch: 'diff --git a/note.md b/note.md\n--- a/note.md\n+++ b/note.md\n@@ -1,1 +1,1 @@\n-Before\n+After',
              addedLines: 1,
              removedLines: 1,
              truncated: false,
              position: 'after',
            },
          },
        ],
      },
    ]
    expect(values.get(keyFor('account', 'v3'))).toEqual({ version: 3, messages: expected })
    expect(readAssistantChatHistory(storage, 'account', 'v3')).toEqual(expected)
    expect(JSON.stringify(values.get(keyFor('account', 'v3')))).not.toMatch(
      /argument-secret|result-secret|authorization-secret|top-secret|future-secret|snapshot-secret|change-secret|also-not-persisted/,
    )
  })

  it('persists and restores a large reversible change without storing duplicate raw snapshots', async () => {
    const { storage, values } = createStorage()
    const before = { title: 'Note', text: '資料'.repeat(90000), previewPlain: 'preview', noteType: 'super' }
    const change = {
      noteUuid: 'one',
      noteTitle: 'Note',
      before,
      after: { ...before, text: before.text + '!' },
      patch: 'diff --git a/note b/note',
      addedLines: 1,
      removedLines: 1,
      truncated: false,
      position: 'after' as const,
    }
    const messages: PersistedAssistantMessage[] = [
      {
        kind: 'assistant',
        id: 'message',
        text: '',
        activities: [{ name: 'notes.update', label: 'Edit', id: 'tool', outcome: 'succeeded', noteChange: change }],
      },
    ]
    await persistAssistantChatHistory(storage, 'account', 'packed', messages)
    const serialized = JSON.stringify(values.get(keyFor('account', 'packed')))
    expect(serialized).toContain('deflate-v1')
    expect(serialized.length).toBeLessThan(96000)
    expect(readAssistantChatHistory(storage, 'account', 'packed')[0].activities?.[0].noteChange).toEqual(change)
  })

  it('omits malformed, oversized, non-first-party, and non-successful note changes without dropping audit activity', async () => {
    const { storage } = createStorage()
    const validShape = {
      noteUuid: 'note-uuid',
      noteTitle: 'Updated',
      before: { title: 'Before', text: 'Before', previewPlain: 'Before', noteType: 'plain-text' },
      after: { title: 'After', text: 'After', previewPlain: 'After', noteType: 'plain-text' },
      patch: 'diff --git a/note.md b/note.md\n-Before\n+After',
      addedLines: 1,
      removedLines: 1,
      truncated: false,
      position: 'after',
    }
    const activities = [
      {
        id: 'malformed',
        name: 'notes.update',
        label: 'Malformed',
        outcome: 'succeeded',
        noteChange: { ...validShape, position: 'sideways' },
      },
      {
        id: 'oversized',
        name: 'notes.update',
        label: 'Oversized',
        outcome: 'succeeded',
        noteChange: {
          ...validShape,
          before: { ...validShape.before, text: '€'.repeat(48_001) },
          after: { ...validShape.after, text: '€'.repeat(48_001) },
        },
      },
      { id: 'not-first-party', name: 'notes.read', label: 'Read', outcome: 'succeeded', noteChange: validShape },
      { id: 'failed', name: 'notes.update', label: 'Failed', outcome: 'failed', noteChange: validShape },
    ]

    await persistAssistantChatHistory(storage, 'account', 'invalid-changes', [
      { kind: 'assistant', id: 'message', text: '', activities } as unknown as PersistedAssistantMessage,
    ])

    const [restored] = readAssistantChatHistory(storage, 'account', 'invalid-changes')
    expect(restored.activities).toEqual(activities.map(({ noteChange: _noteChange, ...activity }) => activity))
  })

  it('retains only the newest bounded set of durable note changes', async () => {
    const { storage } = createStorage()
    const activities = Array.from({ length: 8 }, (_, index) => ({
      id: `change-${index}`,
      name: 'notes.update',
      label: `Change ${index}`,
      outcome: 'succeeded' as const,
      noteChange: {
        noteUuid: `note-${index}`,
        noteTitle: `Note ${index}`,
        before: { title: 'Before', text: 'before', previewPlain: 'before', noteType: 'plain-text' },
        after: { title: 'After', text: 'after', previewPlain: 'after', noteType: 'plain-text' },
        patch: `diff --git a/note.md b/note.md\n-before ${index}\n+after ${index}`,
        addedLines: 1,
        removedLines: 1,
        truncated: false,
        position: 'after' as const,
      },
    }))

    await persistAssistantChatHistory(storage, 'account', 'change-count-cap', [
      { kind: 'assistant', id: 'message', text: '', activities } as unknown as PersistedAssistantMessage,
    ])

    const retained = readAssistantChatHistory(storage, 'account', 'change-count-cap')[0].activities ?? []
    expect(retained).toHaveLength(8)
    expect(retained.flatMap((activity) => (activity.noteChange ? [activity.noteChange.noteUuid] : []))).toEqual([
      'note-2',
      'note-3',
      'note-4',
      'note-5',
      'note-6',
      'note-7',
    ])
  })

  it('keeps an admitted undo record when later read activities exceed audit caps', async () => {
    const { storage } = createStorage()
    const changeActivity = {
      id: 'change-first',
      name: 'notes.update',
      label: 'Update note',
      outcome: 'succeeded' as const,
      noteChange: {
        noteUuid: 'durable-note',
        noteTitle: 'Durable note',
        before: { title: 'Before', text: 'before', previewPlain: 'before', noteType: 'plain-text' },
        after: { title: 'After', text: 'after', previewPlain: 'after', noteType: 'plain-text' },
        patch: 'diff --git a/note.md b/note.md\n-before\n+after',
        addedLines: 1,
        removedLines: 1,
        truncated: false,
        position: 'after' as const,
      },
    }
    const laterReads = Array.from({ length: 9 }, (_, index) => ({
      id: `read-${index}`,
      name: 'notes.read',
      label: `Read ${index}`,
      outcome: 'succeeded' as const,
    }))

    await persistAssistantChatHistory(storage, 'account', 'change-before-reads', [
      {
        kind: 'assistant',
        id: 'message',
        text: '',
        activities: [changeActivity, ...laterReads],
      },
    ])

    const restored = readAssistantChatHistory(storage, 'account', 'change-before-reads')[0].activities ?? []
    expect(restored.find((activity) => activity.id === changeActivity.id)?.noteChange?.noteUuid).toBe('durable-note')
    expect(restored.filter((activity) => activity.name === 'notes.read')).toHaveLength(8)
  })

  it('keeps an admitted undo record when later messages exceed transcript caps', async () => {
    const { storage } = createStorage()
    const changeMessage: PersistedAssistantMessage = {
      kind: 'assistant',
      id: 'old-change-message',
      text: 'Original change',
      activities: [
        {
          id: 'old-change',
          name: 'notes.update',
          label: 'Update note',
          outcome: 'succeeded',
          noteChange: {
            noteUuid: 'old-durable-note',
            noteTitle: 'Old durable note',
            before: { title: 'Before', text: 'before', previewPlain: 'before', noteType: 'plain-text' },
            after: { title: 'After', text: 'after', previewPlain: 'after', noteType: 'plain-text' },
            patch: 'diff --git a/note.md b/note.md\n-before\n+after',
            addedLines: 1,
            removedLines: 1,
            truncated: false,
            position: 'after',
          },
        },
      ],
    }
    const laterMessages: PersistedAssistantMessage[] = Array.from({ length: 100 }, (_, index) => ({
      kind: 'assistant',
      id: `later-${index}`,
      text: 'x'.repeat(8_000),
    }))

    await persistAssistantChatHistory(storage, 'account', 'change-before-messages', [changeMessage, ...laterMessages])

    const restored = readAssistantChatHistory(storage, 'account', 'change-before-messages')
    const carrier = restored.find((message) => message.id === changeMessage.id)
    expect(restored.length).toBeLessThanOrEqual(80)
    expect(carrier?.activities?.[0].noteChange?.noteUuid).toBe('old-durable-note')
  })

  it('enforces a separate transcript byte budget for otherwise valid note changes', async () => {
    const { storage } = createStorage()
    let seed = 12
    const noise = () =>
      Array.from({ length: 35000 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return String.fromCharCode(48 + (seed >>> 26))
      }).join('')
    const activities = Array.from({ length: 6 }, (_, index) => ({
      id: `large-change-${index}`,
      name: 'notes.update',
      label: `Large change ${index}`,
      outcome: 'succeeded' as const,
      noteChange: {
        noteUuid: `large-note-${index}`,
        noteTitle: `Large note ${index}`,
        before: { title: 'Before', text: noise(), previewPlain: '', noteType: 'plain-text' },
        after: { title: 'After', text: noise(), previewPlain: '', noteType: 'plain-text' },
        patch: `diff --git a/note.md b/note.md\n-large ${index}\n+large ${index}`,
        addedLines: 1,
        removedLines: 1,
        truncated: true,
        position: 'after' as const,
      },
    }))

    await persistAssistantChatHistory(storage, 'account', 'change-byte-cap', [
      { kind: 'assistant', id: 'message', text: '', activities } as unknown as PersistedAssistantMessage,
    ])

    const retained = readAssistantChatHistory(storage, 'account', 'change-byte-cap')[0].activities ?? []
    expect(retained.flatMap((activity) => (activity.noteChange ? [activity.noteChange.noteUuid] : []))).toEqual([
      'large-note-1',
      'large-note-2',
      'large-note-3',
      'large-note-4',
      'large-note-5',
    ])
  })

  it('fails closed on malformed activities and terminalizes absent or pending outcomes', async () => {
    const { storage } = createStorage()
    const activities = [
      { id: 'absent', name: 'safe_tool', label: 'Interrupted after reload' },
      { id: 'pending', name: 'safe_tool', label: 'Was still running', outcome: 'pending' },
      { id: 'bad-name', name: 'unsafe tool name', label: 'Drop me', outcome: 'failed' },
      { id: 'x'.repeat(129), name: 'safe_tool', label: 'Drop me', outcome: 'failed' },
      { id: 'bad-label', name: 'safe_tool', label: 'line one\nline two', outcome: 'failed' },
      { id: 'future-outcome', name: 'safe_tool', label: 'Drop me', outcome: 'queued' },
      {
        id: 'bad-auth',
        name: 'safe_tool',
        label: 'Keep without malformed authorization',
        authorization: { decision: 'allow', source: 'future-source' },
        outcome: 'succeeded',
      },
    ]

    await persistAssistantChatHistory(storage, 'account', 'malformed', [
      { kind: 'assistant', id: '1', text: '', activities } as unknown as PersistedAssistantMessage,
    ])

    expect(readAssistantChatHistory(storage, 'account', 'malformed')).toEqual([
      {
        kind: 'assistant',
        id: '1',
        text: '',
        activities: [
          { id: 'absent', name: 'safe_tool', label: 'Interrupted after reload', outcome: 'interrupted' },
          { id: 'pending', name: 'safe_tool', label: 'Was still running', outcome: 'interrupted' },
          {
            id: 'bad-auth',
            name: 'safe_tool',
            label: 'Keep without malformed authorization',
            outcome: 'succeeded',
          },
        ],
      },
    ])
  })

  it('enforces per-message, transcript, and separate audit-size caps while retaining newest activity', async () => {
    const { storage } = createStorage()
    const messages: PersistedAssistantMessage[] = Array.from({ length: 80 }, (_, messageIndex) => ({
      kind: 'assistant',
      id: `message-${messageIndex}`,
      text: 'Visible transcript text',
      activities: Array.from({ length: 10 }, (_, activityIndex) => ({
        id: `${messageIndex}-${activityIndex}-${'i'.repeat(100)}`,
        name: `tool_${activityIndex}`,
        label: `${messageIndex}-${activityIndex}-${'l'.repeat(110)}`.slice(0, 120),
        authorization: { decision: 'allow', source: 'safety-review' },
        outcome: 'succeeded',
      })),
    }))

    await persistAssistantChatHistory(storage, 'account', 'caps', messages)
    const stored = readAssistantChatHistory(storage, 'account', 'caps')
    const retainedActivities = stored.flatMap((message) => message.activities ?? [])

    expect(stored).toHaveLength(80)
    expect(stored.every((message) => (message.activities?.length ?? 0) <= 8)).toBe(true)
    expect(retainedActivities.length).toBeLessThanOrEqual(64)
    expect(retainedActivities.reduce((sum, activity) => sum + JSON.stringify(activity).length, 0)).toBeLessThanOrEqual(
      16 * 1_024,
    )
    expect(retainedActivities.at(-1)?.id).toBe(`79-9-${'i'.repeat(100)}`)
  })

  it('rejects oversized or control-bearing message identifiers instead of retaining hidden data', async () => {
    const { storage } = createStorage()
    await persistAssistantChatHistory(storage, 'account', 'bounded-message-ids', [
      { kind: 'user', id: 'i'.repeat(129), text: 'Oversized id' },
      { kind: 'assistant', id: 'unsafe\u0000id', text: 'Control id' },
      { kind: 'assistant', id: 'safe-id', text: 'Safe message' },
    ])

    expect(readAssistantChatHistory(storage, 'account', 'bounded-message-ids')).toEqual([
      { kind: 'assistant', id: 'safe-id', text: 'Safe message' },
    ])
  })

  it('keeps deletion durable when an older writer finishes after removal', async () => {
    const { storage, values } = createStorage()
    let finishStaleWrite: (() => void) | undefined
    let writeCount = 0
    storage.setValueAndAwaitPersist = (key, value) => {
      writeCount++
      if (writeCount === 1) {
        return new Promise<void>((resolve) => {
          finishStaleWrite = () => {
            values.set(key, value)
            resolve()
          }
        })
      }
      values.set(key, value)
      return Promise.resolve()
    }

    const staleWrite = persistAssistantChatHistory(storage, 'account', 'chat', [
      { kind: 'assistant', id: 'stale', text: 'Secret stale response' },
    ])
    const deletion = deleteAssistantChatHistory(storage, 'account', 'chat')

    // The tombstone is visible in the same turn, before durable storage awaits.
    expect(readAssistantChatHistory(storage, 'account', 'chat')).toEqual([])
    await deletion
    finishStaleWrite?.()
    await staleWrite

    // The resumed writer sees that deletion won and physically removes its
    // stale bytes. Later flushes are refused while the tombstone exists.
    expect(values.has(keyFor('account', 'chat'))).toBe(false)
    await persistAssistantChatHistory(storage, 'account', 'chat', [
      { kind: 'user', id: 'newer-stale', text: 'Do not restore this either' },
    ])
    expect(readAssistantChatHistory(storage, 'account', 'chat')).toEqual([])
    expect(writeCount).toBe(2)
  })

  it('persists per-chat deny policy independently of bounded display history', async () => {
    const { storage } = createStorage()
    const messages: PersistedAssistantMessage[] = Array.from({ length: 100 }, (_, index) => ({
      kind: 'assistant',
      id: `message-${index}`,
      text: `Later activity ${index}`,
      activities: [
        {
          id: `call-${index}`,
          name: 'notes.read',
          label: 'Read a note',
          outcome: 'succeeded',
        },
      ],
    }))

    await persistAssistantChatHistory(storage, 'account', 'policy', messages, ['app.setPreference'])

    const restored = readAssistantChatHistoryResult(storage, 'account', 'policy')
    expect(restored.status).toBe('found')
    if (restored.status === 'found') {
      expect(restored.messages).toHaveLength(80)
      expect(restored.deniedToolNames).toEqual(['app.setPreference'])
    }
  })

  it('fails closed on corrupt policy data or encrypted storage read failure', () => {
    const { storage, values } = createStorage()
    values.set(keyFor('account', 'corrupt'), {
      version: 2,
      messages: [],
      deniedToolNames: ['notes.read', '../invalid'],
    })
    expect(readAssistantChatHistoryResult(storage, 'account', 'corrupt')).toEqual({ status: 'error' })

    storage.getValue = () => {
      throw new Error('storage unavailable')
    }
    expect(readAssistantChatHistoryResult(storage, 'account', 'unreadable')).toEqual({ status: 'error' })
  })

  it('surfaces strict checkpoint failures and retains physical cleanup work', async () => {
    const { storage, values } = createStorage()
    storage.setValueAndAwaitPersist = async () => {
      throw new Error('disk write rejected')
    }
    await expect(
      persistAssistantChatHistoryStrict(storage, 'account', 'strict', [
        { kind: 'user', id: 'one', text: 'Keep this in memory' },
      ]),
    ).rejects.toThrow('disk write rejected')

    storage.setValueAndAwaitPersist = undefined
    storage.removeValue = async () => {
      throw new Error('disk removal rejected')
    }
    expect(await deleteAssistantChatHistory(storage, 'account', 'strict')).toBe(false)
    expect(values.get(keyFor('account', 'strict'))).toEqual({ version: 3, messages: [], deleted: true })
  })
})

describe('long research transcript retention', () => {
  it('round-trips a complete report with 600 ordinary source links', async () => {
    const { storage } = createStorage()
    const text =
      '# Findings\n' +
      'Detailed research. '.repeat(3000) +
      '\n## Sources\n' +
      Array.from({ length: 600 }, (_, index) => `- [Source ${index}](https://example.com/source/${index})`).join('\n')
    const messages = [{ kind: 'assistant' as const, id: 'report', text }]
    expect(text.length).toBeGreaterThan(80_000)
    expect(assistantChatRetainsFullText(messages, 'report', text)).toBe(true)
    await persistAssistantChatHistory(storage, 'research-account', 'research-chat', messages)
    expect(readAssistantChatHistory(storage, 'research-account', 'research-chat')[0].text).toBe(text)
  })
  it('detects per-message truncation and total-text eviction explicitly', () => {
    const oversized = 'x'.repeat(240_001)
    expect(
      assistantChatRetainsFullText([{ kind: 'assistant', id: 'report', text: oversized }], 'report', oversized),
    ).toBe(false)
    const messages = ['old', 'middle', 'latest'].map((id) => ({ kind: 'assistant', id, text: 'x'.repeat(240_000) }))
    expect(assistantChatRetainsFullText(messages, 'old', messages[0].text)).toBe(false)
    expect(assistantChatRetainsFullText(messages, 'latest', messages[2].text)).toBe(true)
    expect(
      sanitizeAssistantChatMessages(messages).reduce((sum, message) => sum + message.text.length, 0),
    ).toBeLessThanOrEqual(512_000)
  })
  it('detects byte-budget loss even below character limits', () => {
    const text = '漢'.repeat(240_000)
    const messages = [
      { kind: 'assistant', id: 'first', text },
      { kind: 'assistant', id: 'report', text },
    ]
    expect(assistantChatRetainsFullText(messages, 'report', text)).toBe(false)
    expect(JSON.stringify(sanitizeAssistantChatMessages(messages)).length).toBeLessThan(768 * 1024)
  })
})

it('retains aggregate outcomes for all 660 calls without retaining 660 detail cards or counting twice', () => {
  const activities = Array.from({ length: 660 }, (_, index) => ({
    id: `call-${index}`,
    name: 'web.fetch',
    label: 'Read page',
    outcome: index % 2 ? 'failed' : 'succeeded',
  }))
  const first = sanitizeAssistantChatMessages([{ kind: 'assistant', id: 'research', text: 'Report', activities }])
  expect(first[0].activities).toHaveLength(8)
  expect(first[0].activityOmittedCounts).toEqual({ succeeded: 326, failed: 326 })
  expect(sanitizeAssistantChatMessages(first)).toEqual(first)
  const continued = sanitizeAssistantChatMessages([
    {
      ...first[0],
      activities: [...first[0].activities!, { id: 'extra', name: 'web.fetch', label: 'Read page', outcome: 'denied' }],
    },
  ])
  const total =
    Object.values(continued[0].activityOmittedCounts ?? {}).reduce((sum, count) => sum + count, 0) +
    (continued[0].activities?.length ?? 0)
  expect(total).toBe(661)
})
it('validates omitted counters and never persists arbitrary metadata or nonassistant counters', () => {
  const input = { succeeded: 100001, failed: -1, denied: 1.5, interrupted: 2, token: 'secret' }
  const messages = sanitizeAssistantChatMessages([
    { kind: 'assistant', id: 'a', text: '', activityOmittedCounts: input },
    { kind: 'user', id: 'b', text: '', activityOmittedCounts: { succeeded: 1 } },
  ])
  expect(messages[0].activityOmittedCounts).toEqual({ interrupted: 2 })
  expect(messages[1].activityOmittedCounts).toBeUndefined()
  expect(JSON.stringify(messages)).not.toContain('secret')
})
