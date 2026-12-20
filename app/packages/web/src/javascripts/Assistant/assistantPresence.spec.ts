import {
  AssistantPresence,
  beginAssistantEdit,
  beginMcpPresence,
  bridgeAssistantPresence,
  AssistantActivityAwareness,
} from './assistantPresence'
import { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'

it('does not notify on unchanged remote activity and isolates sibling bridge cleanup', () => {
  const one = Symbol()
  const two = Symbol()
  const listener = jest.fn()
  const stop = AssistantPresence.subscribe('remote', listener)
  const entries = [{ noteUuid: 'remote', userUuid: 'user', runId: 'run', status: 'working' as const, clientId: 1 }]
  AssistantPresence.setRemote('remote', one, entries)
  listener.mockClear()
  AssistantPresence.setRemote(
    'remote',
    one,
    entries.map((entry) => ({ ...entry })),
  )
  expect(listener).not.toHaveBeenCalled()
  AssistantPresence.setRemote('remote', two, entries)
  AssistantPresence.clearRemote('remote', one)
  expect(AssistantPresence.getRemote('remote')).toHaveLength(1)
  AssistantPresence.clearRemote('remote', two)
  stop()
})

it('isolates concurrent runs and removes each activity on completion without clearing siblings', () => {
  const first = AssistantPresence.start({ noteUuid: 'note', runId: 'one', userUuid: 'user', status: 'working' })
  const second = AssistantPresence.start({ noteUuid: 'note', runId: 'two', userUuid: 'user', status: 'reading' })
  expect(AssistantPresence.getLocal('note')).toHaveLength(2)
  first.update('other', 'editing')
  expect(AssistantPresence.getLocal('note')).toHaveLength(1)
  expect(AssistantPresence.getLocal('other')[0].status).toBe('editing')
  first.dispose()
  first.update('note', 'working')
  expect(AssistantPresence.getLocal('note')).toHaveLength(1)
  second.dispose()
  expect(AssistantPresence.getLocal('note')).toEqual([])
  expect(AssistantPresence.getLocal('other')).toEqual([])
})

it('never manufactures human awareness and only publishes matching account bounded activity', () => {
  let state: Record<string, unknown> | null = null
  const callbacks = new Set<() => void>()
  const awareness: AssistantActivityAwareness = {
    clientID: 1,
    getLocalState: () => state,
    getStates: () => new Map(),
    setLocalStateField: jest.fn((field, value) => {
      state = { ...state, [field]: value }
      callbacks.forEach((cb) => cb())
    }),
    on: (_, cb) => {
      callbacks.add(cb)
    },
    off: (_, cb) => {
      callbacks.delete(cb)
    },
  }
  const own = AssistantPresence.start({ noteUuid: 'wire', runId: 'one', userUuid: 'user', status: 'reading' })
  const other = AssistantPresence.start({ noteUuid: 'wire', runId: 'two', userUuid: 'other', status: 'editing' })
  const stop = bridgeAssistantPresence(awareness, 'wire', 'user')
  expect(awareness.setLocalStateField).not.toHaveBeenCalled()
  state = { name: 'Human', anchorPos: 'caret', awarenessData: { userUuid: 'user', deviceId: 'device' } }
  callbacks.forEach((cb) => cb())
  expect(state).toMatchObject({
    name: 'Human',
    anchorPos: 'caret',
    awarenessData: { userUuid: 'user', deviceId: 'device', assistantActivity: [{ runId: 'one', status: 'reading' }] },
  })
  stop()
  own.dispose()
  other.dispose()
  expect(state?.awarenessData).toEqual({ userUuid: 'user', deviceId: 'device' })
})

describe('MCP agent activity', () => {
  const application = { sessions: { getUser: () => ({ uuid: 'owner' }) } } as Parameters<typeof beginMcpPresence>[0]
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('bounds local expiry timers and ignores missing or invalid identities', () => {
    const signedOut = { sessions: { getUser: () => undefined } } as unknown as typeof application
    beginMcpPresence(signedOut, 'note', 'run')()
    beginMcpPresence(application, 'note', '')()
    beginMcpPresence(application, 'invalid note', 'run')()
    expect(jest.getTimerCount()).toBe(0)
    const runs = Array.from({ length: 100 }, (_, i) => beginMcpPresence(application, 'burst', 'run-' + i))
    expect(jest.getTimerCount()).toBeLessThanOrEqual(64)
    expect(AssistantPresence.getLocal('burst')).toHaveLength(1)
    runs.forEach((finish) => finish())
    jest.advanceTimersByTime(2000)
    expect(jest.getTimerCount()).toBe(0)
    expect(AssistantPresence.getLocal('burst')).toEqual([])
  })

  it('keeps quick edits visible briefly, isolates concurrent leases and expires abandoned edits', () => {
    const first = beginMcpPresence(application, 'quick', 'first')
    first()
    first()
    jest.advanceTimersByTime(1999)
    expect(AssistantPresence.getLocal('quick')).toHaveLength(1)
    jest.advanceTimersByTime(1)
    expect(AssistantPresence.getLocal('quick')).toEqual([])
    const next = beginMcpPresence(application, 'quick', 'second')
    const last = beginMcpPresence(application, 'quick', 'third')
    expect(AssistantPresence.getLocal('quick')).toHaveLength(1)
    jest.advanceTimersByTime(2500)
    next()
    expect(AssistantPresence.getLocal('quick')).toHaveLength(1)
    last()
    expect(AssistantPresence.getLocal('quick')).toEqual([])
    beginMcpPresence(application, 'abandoned', 'run')
    jest.advanceTimersByTime(30000)
    expect(AssistantPresence.getLocal('abandoned')).toEqual([])
    expect(jest.getTimerCount()).toBe(0)
  })

  it('publishes only MCP status and expiry on the existing account and cleans up without clearing AI', () => {
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    awareness.setLocalState({ name: 'Human', awarenessData: { userUuid: 'owner', deviceId: 'device' } })
    const stop = bridgeAssistantPresence(awareness, 'private-note', 'owner')
    const ai = AssistantPresence.start({ noteUuid: 'private-note', runId: 'a', status: 'working', userUuid: 'owner' })
    const finish = beginMcpPresence(application, 'private-note', 'private-key')
    try {
      expect(awareness.getLocalState()?.awarenessData.assistantActivity).toEqual([
        { runId: 'a', status: 'working' },
        { agent: 'mcp', status: 'editing', expiresAt: Date.now() + 30000 },
      ])
      expect(awareness.getStates().size).toBe(1)
      finish()
      jest.advanceTimersByTime(2000)
      expect(awareness.getLocalState()?.awarenessData.assistantActivity).toEqual([{ runId: 'a', status: 'working' }])
    } finally {
      stop()
      ai.dispose()
      doc.destroy()
    }
  })

  it('expires remote metadata even when the human stays online, cancels deadlines on teardown', () => {
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    const remote = doc.clientID + 1
    const entries = [{ agent: 'mcp', status: 'editing', expiresAt: Date.now() + 3000 }]
    awareness.getStates().set(remote, { name: 'Ada', awarenessData: { userUuid: 'peer', assistantActivity: entries } })
    const stop = bridgeAssistantPresence(awareness, 'remote-note', 'owner')
    try {
      expect(AssistantPresence.getRemote('remote-note')).toMatchObject([{ agent: 'mcp', ownerName: 'Ada' }])
      jest.advanceTimersByTime(3000)
      expect(AssistantPresence.getRemote('remote-note')).toEqual([])
      expect(awareness.getStates().has(remote)).toBe(true)
      entries[0].expiresAt = Date.now() + 10000
      awareness.setLocalStateField('name', 'Human')
      expect(AssistantPresence.getRemote('remote-note')).toHaveLength(1)
    } finally {
      stop()
      doc.destroy()
    }
    expect(AssistantPresence.getRemote('remote-note')).toEqual([])
    expect(jest.getTimerCount()).toBe(0)
  })
})

describe('authorized assistant mutation presence', () => {
  type App = Parameters<typeof beginAssistantEdit>[0]
  const app = { sessions: { getUser: () => ({ uuid: 'owner' }) } } as App
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('skips missing sessions, missing users and invalid note identities without allocating timers', () => {
    for (const application of [
      {},
      { sessions: {} },
      { sessions: { getUser: () => null } },
      { sessions: { getUser: () => ({}) } },
    ]) {
      beginAssistantEdit(application as App, 'target')()
    }
    beginAssistantEdit(app, 'bad note')()
    expect(AssistantPresence.getLocal('target')).toEqual([])
    expect(jest.getTimerCount()).toBe(0)
  })

  it('retains the chat identity, restores the latest status and keeps other accounts and MCP independent', () => {
    const chat = AssistantPresence.start({ noteUuid: 'target', userUuid: 'owner', runId: 'chat', status: 'working' })
    const other = AssistantPresence.start({ noteUuid: 'target', userUuid: 'peer', runId: 'another', status: 'reading' })
    const mcp = beginMcpPresence(app, 'target', 'relay')
    try {
      const first = beginAssistantEdit(app, 'target')
      const second = beginAssistantEdit(app, 'target')
      chat.update('target', 'reading')
      first()
      first()
      expect(AssistantPresence.getLocal('target', 'owner')).toMatchObject([
        { runId: 'chat', status: 'editing' },
        { agent: 'mcp', status: 'editing' },
      ])
      expect(AssistantPresence.getLocal('target', 'peer')).toMatchObject([{ status: 'reading' }])
      second()
      expect(AssistantPresence.getLocal('target', 'owner')[0].status).toBe('reading')
    } finally {
      chat.dispose()
      other.dispose()
      mcp()
      jest.advanceTimersByTime(30000)
    }
  })

  it('keeps ongoing edits after chat movement or disposal and clears the encrypted field on the final release', () => {
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    awareness.setLocalState({ name: 'Human', awarenessData: { userUuid: 'owner' } })
    const stop = bridgeAssistantPresence(awareness, 'target', 'owner')
    const edits = () => awareness.getLocalState()?.awarenessData.assistantActivity
    const release = beginAssistantEdit(app, 'target')
    const chat = AssistantPresence.start({ noteUuid: 'target', userUuid: 'owner', runId: 'chat', status: 'editing' })
    try {
      expect(edits()).toEqual([{ runId: 'chat', status: 'editing' }])
      chat.update('different', 'working')
      expect(edits()).toEqual([{ runId: 'direct-edit', status: 'editing' }])
      chat.update('target', 'editing')
      chat.dispose()
      expect(edits()).toHaveLength(1)
      release()
      expect(edits()).toEqual([])
    } finally {
      release()
      chat.dispose()
      stop()
      doc.destroy()
    }
  })

  it('bounds resources and expires only the old edit when direct runs overlap', () => {
    const old = beginAssistantEdit(app, 'target')
    jest.advanceTimersByTime(10000)
    const releases = Array.from({ length: 100 }, () => beginAssistantEdit(app, 'target'))
    expect(jest.getTimerCount()).toBeLessThanOrEqual(64)
    jest.advanceTimersByTime(20000)
    old()
    expect(AssistantPresence.getLocal('target')).toHaveLength(1)
    jest.advanceTimersByTime(10000)
    expect(AssistantPresence.getLocal('target')).toEqual([])
    releases.forEach((release) => release())
    expect(jest.getTimerCount()).toBe(0)
  })
})
