import type { WebApplication } from '@/Application/WebApplication'
import { TextDecoder, TextEncoder } from 'node:util'
import { PrefKey } from '@standardrednotes/snjs'
import { parsePersonalModels, resolvePersonalDefaults, resolvePersonalModel } from './personalChatGPT'
import { buildAssistantProvider, runOneShotCompletion } from './selectionActions'

const base = {
  model: 'default-model',
  label: 'Plan default',
  efforts: ['low', 'high'],
  defaultEffort: 'low',
  isDefault: true,
}
const plain = { model: 'plain', label: 'Plain', efforts: [], defaultEffort: '', isDefault: false }
const models = [plain, base]

it('honours supported choices and discards stale defaults without transferring effort', () => {
  expect(resolvePersonalModel(undefined, [])).toBeUndefined()
  expect(resolvePersonalModel({ model: 'gone', effort: 'high' }, models)).toEqual({ model: base.model, effort: 'low' })
  expect(resolvePersonalModel({ model: base.model, effort: 'max' }, models)).toEqual({
    model: base.model,
    effort: 'low',
  })
  expect(resolvePersonalModel({ model: base.model, effort: 'high' }, models)).toEqual({
    model: base.model,
    effort: 'high',
  })
  expect(resolvePersonalModel({ model: 'plain', effort: 'high' }, models)).toEqual({ model: 'plain', effort: '' })
})
it('filters malformed options and unsupported effort defaults', () => {
  expect(
    parsePersonalModels({
      models: [
        {},
        null,
        { ...base, model: 'bad id' },
        { ...base, efforts: ['medium'] },
        { ...base, efforts: ['low', 'low', 'high', 'invalid'] },
        base,
        plain,
      ],
    }),
  ).toEqual([base, plain])
  expect(parsePersonalModels({ models: [{ ...plain, defaultEffort: 'high' }] })).toEqual([])
})

it('resolves empty preferences once and reuses the supported model across provider rounds', async () => {
  Object.assign(globalThis, { TextDecoder })
  const finish = new TextEncoder().encode('data: {"kind":"finish","stopReason":"stop"}\n\n')
  const assistantStreamRequest = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: jest.fn().mockResolvedValueOnce({ done: false, value: finish }).mockResolvedValue({ done: true }),
      }),
    },
  })
  const httpOnlyJsonRequest = jest.fn().mockResolvedValue({ ok: true, data: { models } })
  const application = {
    getPreference: (key: PrefKey, fallback: unknown) => {
      if (key === PrefKey.AssistantConnectionMode) {
        return 'proxy'
      }
      if (key === PrefKey.AssistantPersonalChatGPT) {
        return { enabled: true, model: '', effort: '' }
      }
      return fallback
    },
    assistantStreamRequest,
    httpOnlyJsonRequest,
  } as unknown as WebApplication
  const resolved = await resolvePersonalDefaults(application)
  const provider = buildAssistantProvider(application, undefined, undefined, resolved)
  for (let i = 0; i < 2; i++) {
    for await (const event of provider.send({
      system: 'test',
      messages: [{ role: 'user', content: 'Hello' }],
      tools: [],
    })) {
      expect(event.kind).not.toBe('error')
    }
  }
  expect(httpOnlyJsonRequest).toHaveBeenCalledTimes(1)
  expect(assistantStreamRequest).toHaveBeenCalledTimes(2)
  await runOneShotCompletion(application, 'test', 'Hello')
  expect(httpOnlyJsonRequest).toHaveBeenCalledTimes(2)
  expect(assistantStreamRequest).toHaveBeenCalledTimes(3)
  for (const [path, body] of assistantStreamRequest.mock.calls) {
    expect(path).toBe('/v1/assistant/personal/stream')
    expect(body).toMatchObject({ model: base.model, effort: 'low' })
  }
})
