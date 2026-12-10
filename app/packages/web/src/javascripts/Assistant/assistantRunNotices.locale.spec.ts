import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { run } from './agent'
import { AssistantActionNotAllowedError, USER_DECLINED_TOOL_MESSAGE } from './AssistantActionNotAllowedError'
import { buildAssistantContext } from './assistantContext'
import { getAssistantCopy } from './assistantCopy'
import { buildNarrationFileName } from './narrationAudio'
import { Provider, ProviderEvent, ToolDefinition, ToolSession } from './types'

const scripted = (...steps: ProviderEvent[][]): Provider => {
  let step = 0
  return {
    id: 'scripted',
    async *send() {
      for (const event of steps[step++] ?? []) {
        yield event
      }
    },
  } as Provider
}

const toolTurn: ProviderEvent[] = [
  { kind: 'tool-call', id: 'call-1', name: 'notes.update', args: {} },
  { kind: 'finish', stopReason: 'tool_use' },
]

const session = (call: ToolSession['call']): ToolSession => ({
  tools: (): ToolDefinition[] => [{ name: 'notes.update', description: 'update', mutating: true, inputSchema: {} }],
  call,
})

describe('assistant run notices follow the interface language', () => {
  beforeAll(() => {
    initializeI18n()
  })

  afterEach(async () => {
    await changeLanguage('en-US')
  })

  it('localizes a provider stream that ends without a completion reason', async () => {
    await changeLanguage('en-US')
    const english = await run([], { provider: scripted([]), session: session(jest.fn()), systemPrompt: '' })
    expect(english.finalText).toBe('The assistant provider ended before reporting a completion reason.')

    await changeLanguage('pt-PT')
    const portuguese = await run([], { provider: scripted([]), session: session(jest.fn()), systemPrompt: '' })
    expect(portuguese).toMatchObject({
      stopReason: 'error',
      finalText: 'O fornecedor do assistente terminou sem indicar o motivo de conclusão.',
    })
  })

  it('shows a declined action in the user language while the model result stays English', async () => {
    await changeLanguage('de')
    const onToolResult = jest.fn()
    const result = await run([], {
      provider: scripted(toolTurn),
      session: session(async () => ({ ok: false, cancelled: true, message: USER_DECLINED_TOOL_MESSAGE })),
      systemPrompt: '',
      onToolResult,
    })
    expect(result).toMatchObject({
      errorCode: 'ACTION_NOT_ALLOWED',
      finalText: 'Aktion nicht erlaubt: Du hast die Aktion abgelehnt.',
    })
    expect(onToolResult).toHaveBeenCalledWith('call-1', expect.stringContaining(USER_DECLINED_TOOL_MESSAGE), 'denied')
    await changeLanguage('pt-PT')
    expect(result.describeError?.()).toBe('Ação não permitida: Recusou a ação.')
  })

  it('localizes a refusal reason and never prefixes an already prefixed sub-agent refusal twice', async () => {
    await changeLanguage('ar')
    const reason = getAssistantCopy('assistantDenyReadOnlySession')
    expect(reason).toBe('الجلسة الحالية للقراءة فقط، لذا لا يستطيع المساعد إجراء تغييرات.')
    const refused = await run([], {
      provider: scripted(toolTurn),
      session: session(async () => {
        throw new AssistantActionNotAllowedError(reason)
      }),
      systemPrompt: '',
    })
    expect(refused.finalText).toBe(`الإجراء غير مسموح: ${reason}`)

    const relayed = await run([], {
      provider: scripted(toolTurn),
      session: session(async () => {
        throw new AssistantActionNotAllowedError(refused.finalText)
      }),
      systemPrompt: '',
    })
    expect(relayed.finalText).toBe(refused.finalText)
  })

  it('relabels a relayed first-party refusal without adding a second prefix', async () => {
    await changeLanguage('en-US')
    const refused = await run([], {
      provider: scripted(toolTurn),
      session: session(async () => {
        throw AssistantActionNotAllowedError.fromCopy('assistantDenyReadOnlySession')
      }),
      systemPrompt: '',
    })
    expect(refused.finalText).toBe(
      'Action not allowed: The current session is read-only, so the assistant cannot make changes.',
    )
    await changeLanguage('pt-PT')
    const relayed = await run([], {
      provider: scripted(toolTurn),
      session: session(async () => {
        throw new AssistantActionNotAllowedError(refused.finalText, refused.describeError)
      }),
      systemPrompt: '',
    })
    expect(relayed.finalText).toBe(
      'Ação não permitida: A sessão atual é só de leitura, por isso o assistente não pode fazer alterações.',
    )
  })

  it('keeps the English untitled placeholder for the model and leaves the preview title for the UI', () => {
    const context = buildAssistantContext('current-note', [{ uuid: 'note-1', title: '', text: 'Body' }])
    expect(context.text).toContain('## Untitled note')
    expect(context.noteTitles).toEqual([''])
  })

  it('names narration audio in the language active when it is saved', async () => {
    const blob = new Blob(['audio'], { type: 'audio/mpeg' })
    const when = new Date(2026, 0, 2, 3, 4)
    expect(buildNarrationFileName('Plan', blob, when)).toMatch(/^Narration — Plan — Friday.+\.mp3$/)
    await changeLanguage('pt-PT')
    const fileName = buildNarrationFileName('', blob, when)
    expect(fileName).toMatch(/^Narração — Nota sem título — sexta-feira.+\.mp3$/)
    expect(fileName).not.toMatch(/[\\/:*?"<>|]/)
  })
})
