import { run, AgentControl } from './agent'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { AssistantActionNotAllowedError } from './AssistantActionNotAllowedError'
import { AssistantChangeActionError } from './assistantChangeActionError'
import { ChatMessage, Provider, ProviderEvent, ToolDefinition, ToolSession } from './types'
import { webSearch } from './webTools'

/**
 * A provider whose output is scripted per step. Each script entry receives the
 * messages the agent sent for that step (so a test can assert on injected
 * steering) and returns the events to stream back.
 */
class ScriptedProvider implements Provider {
  readonly id = 'scripted'
  step = 0
  readonly systems: string[] = []
  readonly seenMessages: ChatMessage[][] = []

  constructor(private readonly script: Array<(messages: ChatMessage[]) => ProviderEvent[]>) {}

  async *send(req: { messages: ChatMessage[]; system: string }): AsyncIterable<ProviderEvent> {
    this.systems.push(req.system)
    this.seenMessages.push(req.messages.map((m) => ({ ...m })))
    const fn = this.script[this.step] ?? (() => [{ kind: 'finish', stopReason: 'end_turn' } as ProviderEvent])
    this.step++
    for (const ev of fn(req.messages)) {
      yield ev
    }
  }
}

class RecordingSession implements ToolSession {
  readonly calls: Array<{ name: string; args: unknown }> = []
  tools(): ToolDefinition[] {
    return [{ name: 'echo', description: 'echo', mutating: false, inputSchema: { type: 'object' } }]
  }
  async call(name: string, args: unknown): Promise<unknown> {
    this.calls.push({ name, args })
    return { ok: true }
  }
}

describe('partial proxy recovery', () => {
  const interrupted: ProviderEvent = {
    kind: 'error',
    message: 'Interrupted',
    errorKey: 'assistantTransportProxyInterrupted',
  }
  const start: ProviderEvent = { kind: 'text-delta', delta: 'First ' }
  const tool: ProviderEvent = { kind: 'tool-call', name: 'echo', id: 'tool', args: {} }
  const options = { systemPrompt: '', resumeInterruptedText: true, maxSteps: 5 }

  const malformed: ProviderEvent = {
    kind: 'error',
    message: 'The configured assistant provider returned an incomplete function call. No tools were run.',
  }
  it('discards the rejected batch and repairs from the last successful tool result', async () => {
    const provider = new ScriptedProvider([
      () => [tool, { kind: 'finish', stopReason: 'tool_use' }],
      () => [{ kind: 'tool-call', id: 'bad', name: 'echo', args: { discard: true } }, malformed],
      () => [
        { kind: 'tool-call', id: 'fixed', name: 'echo', args: { fixed: true } },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [
        { kind: 'text-delta', delta: 'Done' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const session = new RecordingSession()
    const onToolRecovery = jest.fn()
    expect(await run([], { ...options, provider, session, onToolRecovery })).toMatchObject({
      steps: 4,
      finalText: 'Done',
    })
    expect(session.calls.map((call) => call.args)).toEqual([{}, { fixed: true }])
    expect(provider.systems[0]).toContain('at most one function call')
    expect(provider.systems[0]).toContain('under 1800 characters')
    expect(provider.systems[2]).toContain('under 900 characters')
    expect(provider.systems[3]).toContain('under 900 characters')
    expect(provider.systems[3]).not.toContain('previous function call was incomplete')
    expect(provider.seenMessages[2]).toEqual(provider.seenMessages[1])
    expect(onToolRecovery).toHaveBeenCalledTimes(1)
  })
  it('bounds recovery even for unlimited runs and rejects a reused completed call ID', async () => {
    const session = new RecordingSession()
    const provider = new ScriptedProvider(Array.from({ length: 5 }, () => () => [malformed]))
    expect(await run([], { ...options, provider, session, maxSteps: 0 })).toMatchObject({
      steps: 3,
      stopReason: 'error',
    })
    expect(session.calls).toHaveLength(0)
    expect(provider.systems[2]).toContain('under 450 characters')
    const repeated = new ScriptedProvider([
      () => [tool, { kind: 'finish', stopReason: 'tool_use' }],
      () => [malformed],
      () => [tool, { kind: 'finish', stopReason: 'tool_use' }],
    ])
    expect(await run([], { ...options, provider: repeated, session })).toMatchObject({ stopReason: 'error' })
    expect(session.calls).toHaveLength(1)
  })
  it('honors stop before sending a repair', async () => {
    const controller = new AbortController()
    const provider = new ScriptedProvider([() => [malformed]])
    expect(
      await run([], {
        ...options,
        provider,
        session: new RecordingSession(),
        signal: controller.signal,
        onToolRecovery: () => controller.abort(),
      }),
    ).toMatchObject({ stopReason: 'aborted' })
    expect(provider.step).toBe(1)
  })

  it('continues once from the delivered prefix without replaying prior tools or duplicating text', async () => {
    const provider = new ScriptedProvider([
      () => [tool, { kind: 'finish', stopReason: 'tool_use' }],
      () => [start, interrupted],
      () => [
        { kind: 'text-delta', delta: 'second' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const session = new RecordingSession()
    const chunks: string[] = []
    const result = await run([], { ...options, provider, session, onTextDelta: (delta) => chunks.push(delta) })
    expect(result.finalText).toBe('First second')
    expect(chunks.join('')).toBe(result.finalText)
    expect(provider.seenMessages[2].at(-2)).toEqual({ role: 'assistant', content: 'First ' })
    expect(session.calls).toHaveLength(1)
  })

  it.each([
    { first: [start, interrupted], next: [start, interrupted], steps: 2 },
    { first: [start, interrupted], next: [tool, { kind: 'finish', stopReason: 'tool_use' }], steps: 2 },
    { first: [start, tool, interrupted], next: [], steps: 1 },
    { first: [interrupted], next: [], steps: 1 },
  ] as { first: ProviderEvent[]; next: ProviderEvent[]; steps: number }[])(
    'never executes an incomplete or recovery tool call %#',
    async ({ first, next, steps }) => {
      const session = new RecordingSession()
      const provider = new ScriptedProvider([() => first, () => next])
      const result = await run([], { ...options, provider, session })
      expect(result.stopReason).toBe('error')
      expect(provider.step).toBe(steps)
      expect(session.calls).toEqual([])
    },
  )
})

describe('bounded failed changes and malformed tool text', () => {
  const definition = (name: string, mutating = true): ToolDefinition => ({
    name,
    mutating,
    description: name,
    inputSchema: {},
  })
  const calls = (...names: string[]): ProviderEvent[] => [
    ...names.map((name, index): ProviderEvent => ({ kind: 'tool-call', id: `${name}-${index}`, name, args: {} })),
    { kind: 'finish', stopReason: 'tool_use' },
  ]
  it('stops repeated failed mutations even with unlimited steps and successful reads between', async () => {
    const provider = new ScriptedProvider([
      () => calls('notes.patch'),
      () => calls('notes.read'),
      () => calls('notes.patch', 'notes.delete'),
    ])
    const call = jest.fn(async (name: string) => (name === 'notes.read' ? { ok: true } : { error: 'stale revision' }))
    const onToolResult = jest.fn()
    const result = await run([], {
      provider,
      session: {
        tools: () => [definition('notes.patch'), definition('notes.delete'), definition('notes.read', false)],
        call,
      },
      systemPrompt: '',
      maxSteps: 0,
      onToolResult,
    })
    expect(call.mock.calls.map(([name]) => name)).toEqual(['notes.patch', 'notes.read', 'notes.patch'])
    expect(result.stopReason).toBe('error')
    expect(result.finalText).toContain('repeated failed changes')
    expect(onToolResult).toHaveBeenLastCalledWith('notes.patch-0', expect.any(String), 'failed')
  })
  it('bounds failures across different mutation tools and thrown errors', async () => {
    const provider = new ScriptedProvider([() => calls('one', 'two', 'three', 'destructive')])
    const call = jest.fn(async () => {
      throw new Error('write failed')
    })
    const result = await run([], {
      provider,
      session: { tools: () => ['one', 'two', 'three', 'destructive'].map((name) => definition(name)), call },
      systemPrompt: '',
      maxSteps: 0,
    })
    expect(call).toHaveBeenCalledTimes(3)
    expect(result.stopReason).toBe('error')
  })
  it('allows a corrected mutation after one failure', async () => {
    const provider = new ScriptedProvider([
      () => calls('notes.patch'),
      () => calls('notes.patch'),
      () => [
        { kind: 'text-delta', delta: 'Done' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const call = jest.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true })
    const result = await run([], {
      provider,
      session: { tools: () => [definition('notes.patch')], call },
      systemPrompt: '',
    })
    expect(result.stopReason).toBe('end_turn')
    expect(call).toHaveBeenCalledTimes(2)
  })
  const patch = (id: string, uuid: string, hash: string): ProviderEvent => ({
    kind: 'tool-call',
    name: 'notes.patchBlocks',
    id,
    args: {
      uuid,
      base: { contentHash: hash },
      operations: [{ type: 'toggle-checklist', target: { path: [0, 1] }, checked: true }],
    },
  })
  const finish: ProviderEvent = { kind: 'finish', stopReason: 'tool_use' }
  const noteTools = () => [definition('notes.patchBlocks'), definition('notes.readBlocks', false)]

  it('defers sibling patches on one note, pairs every tool result and allows fresh checklist batches', async () => {
    const provider = new ScriptedProvider([
      () => [
        patch('one', 'a', 'old'),
        patch('two', 'a', 'old'),
        patch('three', 'a', 'old'),
        patch('other', 'b', 'old'),
        finish,
      ],
      () => calls('notes.readBlocks'),
      () => [patch('fresh', 'a', 'new'), finish],
    ])
    const call = jest.fn().mockResolvedValue({ ok: true, revision: { contentHash: 'new' } })
    const onToolResult = jest.fn()
    const result = await run([], { provider, session: { tools: noteTools, call }, systemPrompt: '', onToolResult })
    expect(result.stopReason).toBe('end_turn')
    expect(call.mock.calls.map((args) => args[2])).toEqual(['one', 'other', 'notes.readBlocks-0', 'fresh'])
    expect(provider.seenMessages[1].filter((m) => m.role === 'tool').map((m) => m.toolCallId)).toEqual([
      'one',
      'two',
      'three',
      'other',
    ])
    expect(onToolResult).toHaveBeenCalledWith('two', expect.stringContaining('notes.readBlocks'), 'interrupted')
  })

  it('allows review after a stale batch but stops after two actual failures, even with a read between', async () => {
    const provider = new ScriptedProvider([
      () => [patch('one', 'a', 'old'), patch('two', 'a', 'old'), finish],
      () => calls('notes.readBlocks'),
      () => [patch('fresh', 'a', 'new'), patch('later', 'b', 'old'), finish],
    ])
    const call = jest.fn(async (name: string) => {
      return name === 'notes.readBlocks'
        ? { truncated: true }
        : { ok: false, status: 'conflict', reason: 'private task' }
    })
    const onToolResult = jest.fn()
    const result = await run([], {
      provider,
      session: { tools: noteTools, call },
      systemPrompt: '',
      maxSteps: 0,
      onToolResult,
    })
    expect(call).toHaveBeenCalledTimes(3)
    expect(result.stopReason).toBe('error')
    expect(result.finalText).toContain('repeated failed changes')
    expect(onToolResult.mock.calls[0][3]()).toContain('note changed')
    expect(onToolResult.mock.calls[0][3]()).not.toContain('private task')
    expect(provider.seenMessages[1][1].content).toContain('private task')
  })

  it('stops at the existing note size boundary without trying a smaller patch or another write', async () => {
    const provider = new ScriptedProvider([() => [patch('one', 'a', 'old'), patch('later', 'b', 'old'), finish]])
    const call = jest
      .fn()
      .mockRejectedValue(new Error('This note is too large for a safely reversible assistant edit.'))
    const onToolResult = jest.fn()
    const result = await run([], { provider, session: { tools: noteTools, call }, systemPrompt: '', onToolResult })
    expect(call).toHaveBeenCalledTimes(1)
    expect(result.stopReason).toBe('error')
    expect(result.finalText).toContain('safe storage bounds')
    expect(onToolResult.mock.calls[0][3]()).toBe(result.finalText)
  })

  it.each([
    [new AssistantChangeActionError('storageLimit', 'private task'), 'safe storage bounds'],
    [new Error('private task'), 'could not be completed'],
    [{ ok: false, status: 'ambiguous', reason: 'private task' }, 'block moved'],
    [{ ok: false, status: 'refused', reason: 'private task' }, 'could not be completed'],
  ] as const)('uses closed activity descriptions for note edit failures %#', async (failure, label) => {
    const provider = new ScriptedProvider([() => calls('notes.patchBlocks')])
    const call = failure instanceof Error ? jest.fn().mockRejectedValue(failure) : jest.fn().mockResolvedValue(failure)
    const onToolResult = jest.fn()
    await run([], { provider, session: { tools: noteTools, call }, systemPrompt: '', onToolResult })
    const [id, , outcome, describe] = onToolResult.mock.calls[0]
    expect([id, outcome]).toEqual(['notes.patchBlocks-0', 'failed'])
    expect(describe()).toContain(label)
    expect(describe()).not.toContain('private task')
  })

  it('rejects raw protocol text split across chunks without rendering or executing it', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'text-delta', delta: '<|tool_' },
        { kind: 'text-delta', delta: 'call:start|>notes.delete' },
        ...calls('notes.delete'),
      ],
    ])
    const onTextDelta = jest.fn()
    const call = jest.fn()
    const result = await run([], {
      provider,
      session: { tools: () => [definition('notes.delete')], call },
      systemPrompt: '',
      onTextDelta,
    })
    expect(result.stopReason).toBe('error')
    expect(result.finalText).toContain('tool-call markup')
    expect(onTextDelta).not.toHaveBeenCalled()
    expect(call).not.toHaveBeenCalled()
  })
  it('preserves ordinary discussion containing a quoted protocol marker', async () => {
    const text = 'The string `<|tool_call:start|>` is a protocol marker.'
    const provider = new ScriptedProvider([
      () => [
        { kind: 'text-delta', delta: text },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const result = await run([], { provider, session: new RecordingSession(), systemPrompt: '' })
    expect(result).toMatchObject({ stopReason: 'end_turn', finalText: text })
  })
  it('rejects raw tool markup from the tool-less step-cap summary too', async () => {
    const provider = new ScriptedProvider([
      () => calls('echo'),
      () => [
        { kind: 'text-delta', delta: '<|tool_call:' },
        { kind: 'text-delta', delta: 'start|>echo' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const session = new RecordingSession()
    const onTextDelta = jest.fn()
    const result = await run([], { provider, session, systemPrompt: '', maxSteps: 1, onTextDelta })
    expect(result.stopReason).toBe('error')
    expect(session.calls).toHaveLength(1)
    expect(onTextDelta).not.toHaveBeenCalled()
  })
})

describe('run() steering', () => {
  it('consumes steering that arrives during a terminal stream exactly once', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'text-delta', delta: 'first answer' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
      () => [
        { kind: 'text-delta', delta: 'revised answer' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    let supplied = false
    const injected: string[] = []
    const control: AgentControl = {
      drainSteers: () => {
        if (provider.step === 1 && !supplied) {
          supplied = true
          return ['focus on the current note']
        }
        return []
      },
    }

    const result = await run([{ role: 'user', content: 'summarize' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      control,
      onSteer: (text) => injected.push(text),
    })

    expect(result).toEqual({ finalText: 'revised answer', steps: 2, stopReason: 'end_turn' })
    expect(injected).toEqual(['focus on the current note'])
    expect(provider.seenMessages[1]).toEqual([
      { role: 'user', content: 'summarize' },
      { role: 'assistant', content: 'first answer' },
      { role: 'user', content: 'focus on the current note' },
    ])
    expect(control.drainSteers()).toEqual([])
  })

  it('supersedes a pending tool turn when a steer arrives before execution', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'text-delta', delta: 'I will update the note.' },
        { kind: 'tool-call', id: 't1', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [
        { kind: 'text-delta', delta: 'done' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])

    // The user steers only after the first step has started.
    let drainCount = 0
    const control: AgentControl = {
      drainSteers: () => {
        drainCount += 1
        return drainCount === 2 ? ['use British spelling'] : []
      },
    }

    const injected: string[] = []
    const session = new RecordingSession()
    const result = await run([{ role: 'user', content: 'write a note' }], {
      provider,
      session,
      systemPrompt: 'sys',
      control,
      onSteer: (text) => injected.push(text),
    })

    expect(result.stopReason).toBe('end_turn')
    expect(injected).toEqual(['use British spelling'])
    expect(session.calls).toEqual([])
    // The second model call must have received the steer as a user message.
    const secondCall = provider.seenMessages[1]
    expect(secondCall).toContainEqual({ role: 'assistant', content: 'I will update the note.' })
    expect(secondCall.some((m) => m.role === 'user' && m.content === 'use British spelling')).toBe(true)
    expect(secondCall.some((m) => m.role === 'assistant' && m.toolCalls?.length)).toBe(false)
  })

  it('skips remaining calls when a steer arrives during an earlier tool', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 't1', name: 'first', args: {} },
        { kind: 'tool-call', id: 't2', name: 'stale-second', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [
        { kind: 'text-delta', delta: 'corrected' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    let drains = 0
    const control: AgentControl = {
      drainSteers: () => (++drains === 3 ? ['do not run the second action'] : []),
    }
    const session = new RecordingSession()
    const outcomes: Array<{ id: string; outcome: string }> = []

    const result = await run([{ role: 'user', content: 'do two things' }], {
      provider,
      session,
      systemPrompt: 'sys',
      control,
      onToolResult: (id, _result, outcome) => outcomes.push({ id, outcome }),
    })

    expect(result.finalText).toBe('corrected')
    expect(session.calls.map((call) => call.name)).toEqual(['first'])
    expect(outcomes).toContainEqual({ id: 't2', outcome: 'denied' })
    expect(provider.seenMessages[1]).toContainEqual({
      role: 'user',
      content: 'do not run the second action',
    })
    expect(provider.seenMessages[1]).toContainEqual(
      expect.objectContaining({ role: 'tool', toolCallId: 't2', name: 'stale-second' }),
    )
  })

  it('ignores empty/whitespace steers', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 't1', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [{ kind: 'finish', stopReason: 'end_turn' }],
    ])
    const control: AgentControl = { drainSteers: () => ['   '] }
    const injected: string[] = []
    await run([{ role: 'user', content: 'hi' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      control,
      onSteer: (t) => injected.push(t),
    })
    expect(injected).toEqual([])
  })

  it('carries opaque provider replay only into the next model turn', async () => {
    const providerReplay = {
      protocol: 'openai-responses' as const,
      version: 1 as const,
      encodedOutput: 'b3BhcXVl',
    }
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 't1', name: 'echo', args: { value: 1 } },
        { kind: 'finish', stopReason: 'tool_use', providerReplay },
      ],
      () => [
        { kind: 'text-delta', delta: 'done' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const assistantText: string[] = []
    const toolResults: string[] = []

    await run([{ role: 'user', content: 'use a tool' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      onAssistantMessage: (text) => assistantText.push(text),
      onToolResult: (_id, result) => toolResults.push(result),
    })

    const secondTurn = provider.seenMessages[1]
    expect(secondTurn).toEqual([
      { role: 'user', content: 'use a tool' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 't1', name: 'echo', args: { value: 1 } }],
        providerReplay,
      },
      { role: 'tool', content: '{"ok":true}', toolCallId: 't1', name: 'echo' },
    ])
    expect(assistantText).toEqual(['done'])
    expect(toolResults).toEqual(['{"ok":true}'])
    expect(JSON.stringify({ assistantText, toolResults })).not.toContain(providerReplay.encodedOutput)
  })

  it.each(['returned-denial', 'typed-refusal'] as const)(
    'stops after %s without running another tool or provider step',
    async (mode) => {
      const provider = new ScriptedProvider([
        () => [
          { kind: 'tool-call', id: 'denied', name: 'echo', args: { first: true } },
          { kind: 'tool-call', id: 'must-not-run', name: 'echo', args: { second: true } },
          { kind: 'finish', stopReason: 'tool_use' },
        ],
        () => [
          { kind: 'text-delta', delta: 'must not retry' },
          { kind: 'finish', stopReason: 'end_turn' },
        ],
      ])
      const call = jest.fn(async () => {
        if (mode === 'typed-refusal') {
          throw new AssistantActionNotAllowedError(
            'Action not allowed: This action is outside your allowed note scope.',
          )
        }
        return { ok: false, cancelled: true, message: 'You declined this action.' }
      })
      const session: ToolSession = {
        tools: () => [{ name: 'echo', description: 'echo', mutating: true, inputSchema: { type: 'object' } }],
        call,
      }
      const onToolCall = jest.fn()
      const onToolResult = jest.fn()
      const result = await run([{ role: 'user', content: 'try' }], {
        provider,
        session,
        systemPrompt: 'sys',
        onToolCall,
        onToolResult,
      })
      expect(result.stopReason).toBe('error')
      expect(result.finalText).toContain('Action not allowed:')
      expect(result.finalText.match(/Action not allowed:/g)).toHaveLength(1)
      expect(result.finalText).toContain(mode === 'typed-refusal' ? 'allowed note scope' : 'declined this action')
      expect(call).toHaveBeenCalledTimes(1)
      expect(provider.step).toBe(1)
      expect(onToolCall).toHaveBeenCalledTimes(1)
      expect(onToolResult).toHaveBeenCalledWith('denied', expect.any(String), 'denied')
    },
  )

  it('bounds the displayed denial reason and never serializes its other fields into the user error', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'd', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
    ])
    const session: ToolSession = {
      tools: () => [],
      call: async () => ({ ok: false, cancelled: true, message: 'x'.repeat(5000), privateDetail: 'not-user-facing' }),
    }
    const result = await run([], { provider, session, systemPrompt: 'sys' })
    expect(result.stopReason).toBe('error')
    expect(result.finalText.length).toBeLessThanOrEqual(2020)
    expect(result.finalText).not.toContain('not-user-facing')
  })

  it('localizes a web tool failure in the activity stream and preserves the model result', async () => {
    initializeI18n()
    await changeLanguage('fr')
    try {
      const provider = new ScriptedProvider([
        () => [
          { kind: 'tool-call', id: 'search', name: 'web.search', args: {} },
          { kind: 'finish', stopReason: 'tool_use' },
        ],
        () => [{ kind: 'finish', stopReason: 'end_turn' }],
      ])
      const onToolResult = jest.fn()
      const session: ToolSession = {
        tools: () => [],
        call: () => webSearch({} as WebApplication, ''),
      }

      await run([], { provider, session, systemPrompt: 'sys', onToolResult })

      expect(onToolResult).toHaveBeenCalledWith('search', expect.any(String), 'failed', expect.any(Function))
      const describeFailure = onToolResult.mock.calls[0][3]
      expect(describeFailure()).toBe('La chaîne « query » doit être renseignée.')
      await changeLanguage('en-US')
      expect(describeFailure()).toBe('A non-empty "query" string is required.')
      expect(provider.seenMessages[1]).toContainEqual({
        role: 'tool',
        content: JSON.stringify({ error: 'A non-empty "query" string is required.' }),
        toolCallId: 'search',
        name: 'web.search',
      })
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('reports operational failure results truthfully without treating them as permission refusals', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'f', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [
        { kind: 'text-delta', delta: 'Please fix the invalid input.' },
        { kind: 'finish', stopReason: 'end_turn' },
      ],
    ])
    const session: ToolSession = { tools: () => [], call: async () => ({ ok: false, error: 'Invalid datetime.' }) }
    const onToolResult = jest.fn()
    const result = await run([], { provider, session, systemPrompt: 'sys', onToolResult })
    expect(onToolResult).toHaveBeenCalledWith('f', expect.any(String), 'failed')
    expect(result.stopReason).toBe('end_turn')
    expect(provider.step).toBe(2)
  })

  it('keeps explicit Stop authoritative when a permission-refusing tool settles after cancellation', async () => {
    const controller = new AbortController()
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'd', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
    ])
    const session: ToolSession = {
      tools: () => [],
      call: async () => {
        controller.abort()
        throw new AssistantActionNotAllowedError('Denied')
      },
    }
    const result = await run([], { provider, session, systemPrompt: 'sys', signal: controller.signal })
    expect(result.stopReason).toBe('aborted')
    expect(provider.step).toBe(1)
  })

  it('reports a declined tool as denied rather than completed', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'denied-call', name: 'echo', args: {} },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
      () => [{ kind: 'finish', stopReason: 'end_turn' }],
    ])
    const outcomes: string[] = []
    const session: ToolSession = {
      tools: () => [{ name: 'echo', description: 'echo', mutating: true, inputSchema: { type: 'object' } }],
      call: async (_name, _args, callId) => {
        expect(callId).toBe('denied-call')
        return { ok: false, cancelled: true }
      },
    }

    await run([{ role: 'user', content: 'try it' }], {
      provider,
      session,
      systemPrompt: 'sys',
      onToolResult: (_id, _result, outcome) => outcomes.push(outcome),
    })

    expect(outcomes).toEqual(['denied'])
  })

  it('never executes tool calls from a turn the provider did not complete as tool use', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'partial-call', name: 'echo', args: { destructive: true } },
        { kind: 'finish', stopReason: 'max_tokens' },
      ],
    ])
    const session = new RecordingSession()
    const observedToolCalls: string[] = []

    const result = await run([{ role: 'user', content: 'use a tool' }], {
      provider,
      session,
      systemPrompt: 'sys',
      onToolCall: (call) => observedToolCalls.push(call.id),
    })

    expect(result).toEqual({
      finalText: 'The assistant provider returned tool calls without completing a tool-use turn. No tools were run.',
      steps: 1,
      stopReason: 'error',
    })
    expect(session.calls).toEqual([])
    expect(observedToolCalls).toEqual([])
    expect(provider.step).toBe(1)
  })
})

describe('run() interrupt', () => {
  it('returns stopReason "aborted" when the signal is already aborted', async () => {
    const provider = new ScriptedProvider([() => [{ kind: 'finish', stopReason: 'end_turn' }]])
    const controller = new AbortController()
    controller.abort()
    const result = await run([{ role: 'user', content: 'hi' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      signal: controller.signal,
    })
    expect(result.stopReason).toBe('aborted')
  })

  it('does not start a later tool when Stop arrives during an awaited tool', async () => {
    let finishFirstTool: ((value: unknown) => void) | undefined
    let markToolStarted: (() => void) | undefined
    const firstTool = new Promise<unknown>((resolve) => {
      finishFirstTool = resolve
    })
    const toolStarted = new Promise<void>((resolve) => {
      markToolStarted = resolve
    })
    const session: ToolSession & { calls: string[] } = {
      calls: [],
      tools: () => [{ name: 'echo', description: 'echo', mutating: false, inputSchema: { type: 'object' } }],
      call(name) {
        this.calls.push(name)
        markToolStarted?.()
        return this.calls.length === 1 ? firstTool : Promise.resolve({ ok: true })
      },
    }
    const provider = new ScriptedProvider([
      () => [
        { kind: 'tool-call', id: 'first', name: 'echo', args: { order: 1 } },
        { kind: 'tool-call', id: 'second', name: 'echo', args: { order: 2 } },
        { kind: 'finish', stopReason: 'tool_use' },
      ],
    ])
    const controller = new AbortController()
    const outcomes: Array<{ id: string; outcome: string; result: string }> = []

    const resultPromise = run([{ role: 'user', content: 'run both' }], {
      provider,
      session,
      systemPrompt: 'sys',
      signal: controller.signal,
      onToolResult: (id, result, outcome) => outcomes.push({ id, result, outcome }),
    })
    await toolStarted
    expect(session.calls).toEqual(['echo'])

    controller.abort()
    finishFirstTool?.({ ok: true })

    await expect(resultPromise).resolves.toEqual({ finalText: '', steps: 1, stopReason: 'aborted' })
    expect(session.calls).toEqual(['echo'])
    expect(outcomes).toEqual([{ id: 'first', result: '{"ok":true}', outcome: 'succeeded' }])
  })

  it('enforces the wall-clock deadline while a provider stream is stalled', async () => {
    jest.useFakeTimers()
    try {
      let transportSignal: AbortSignal | undefined
      const provider: Provider = {
        id: 'never-finishes',
        send: (providerRequest) => {
          transportSignal = providerRequest.signal
          return {
            [Symbol.asyncIterator]: () => ({
              next: () => new Promise<IteratorResult<ProviderEvent>>(() => undefined),
              return: async () => ({ done: true, value: undefined }),
            }),
          }
        },
      }

      const resultPromise = run([{ role: 'user', content: 'wait forever' }], {
        provider,
        session: new RecordingSession(),
        systemPrompt: 'sys',
        maxRunTimeMs: 50,
      })
      await jest.advanceTimersByTimeAsync(50)

      expect(transportSignal?.aborted).toBe(true)
      await expect(resultPromise).resolves.toEqual({
        finalText: 'The assistant stopped after reaching the run-time limit.',
        steps: 1,
        stopReason: 'time_limit',
      })
    } finally {
      jest.useRealTimers()
    }
  })

  it('blocks the next provider/tool boundary when a background timer is delayed past deadline', async () => {
    jest.useFakeTimers()
    jest.setSystemTime(1_000)
    try {
      const provider = new ScriptedProvider([
        () => [
          { kind: 'tool-call', id: 'first', name: 'echo', args: {} },
          { kind: 'finish', stopReason: 'tool_use' },
        ],
        () => [
          { kind: 'text-delta', delta: 'must not run' },
          { kind: 'finish', stopReason: 'end_turn' },
        ],
      ])
      const session: ToolSession & { calls: string[] } = {
        calls: [],
        tools: () => [{ name: 'echo', description: 'echo', mutating: false, inputSchema: { type: 'object' } }],
        async call(name) {
          this.calls.push(name)
          // Simulate resuming in a background tab after the deadline while the
          // scheduled timeout callback itself remains throttled and unrun.
          jest.setSystemTime(1_200)
          return { ok: true }
        },
      }

      const result = await run([{ role: 'user', content: 'use the tool' }], {
        provider,
        session,
        systemPrompt: 'sys',
        maxRunTimeMs: 100,
      })

      expect(result).toEqual({
        finalText: 'The assistant stopped after reaching the run-time limit.',
        steps: 1,
        stopReason: 'time_limit',
      })
      expect(session.calls).toEqual(['echo'])
      expect(provider.step).toBe(1)
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('run() terminal provider state', () => {
  it('preserves max_tokens for a completed no-tool turn', async () => {
    const provider = new ScriptedProvider([
      () => [
        { kind: 'text-delta', delta: 'partial answer' },
        { kind: 'finish', stopReason: 'max_tokens' },
      ],
    ])
    const assistantMessages: string[] = []

    const result = await run([{ role: 'user', content: 'explain' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      onAssistantMessage: (message) => assistantMessages.push(message),
    })

    expect(result).toEqual({ finalText: 'partial answer', steps: 1, stopReason: 'max_tokens' })
    expect(assistantMessages).toEqual(['partial answer'])
  })

  it('fails once when a no-tool stream ends without a terminal finish', async () => {
    const provider = new ScriptedProvider([() => [{ kind: 'text-delta', delta: 'uncommitted partial' }]])
    const assistantMessages: string[] = []

    const result = await run([{ role: 'user', content: 'explain' }], {
      provider,
      session: new RecordingSession(),
      systemPrompt: 'sys',
      onAssistantMessage: (message) => assistantMessages.push(message),
    })

    expect(result).toEqual({
      finalText: 'The assistant provider ended before reporting a completion reason.',
      errorKey: 'assistantRunNoCompletionReason',
      steps: 1,
      stopReason: 'error',
    })
    expect(assistantMessages).toEqual([])
    expect(provider.step).toBe(1)
  })
})
