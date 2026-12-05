import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { describeDirectModelIssue, discoverDirectModels } from './discoverDirectModels'

const request = jest.fn()
const originalFetch = globalThis.fetch
const baseURL = 'https://provider.example/v1'

function respond(status: number, body: unknown, contentType = 'application/json') {
  request.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => contentType },
    json: async () => body,
    text: async () => String(body),
  })
}

beforeEach(() => {
  globalThis.fetch = request
})
afterEach(() => {
  globalThis.fetch = originalFetch
})

it('keeps stable model identifiers and the configured destination and credentials', async () => {
  respond(200, {
    data: [
      { id: 'my-model', supported_parameters: ['tools'] },
      { id: 'unsupported', supported_parameters: ['temperature'] },
    ],
  })
  expect(await discoverDirectModels(baseURL + '/chat/completions', 'test-key')).toEqual({ models: ['my-model'] })
  expect(request).toHaveBeenCalledWith(baseURL + '/models', { headers: { Authorization: 'Bearer test-key' } })
})

it('returns translatable URL, network and empty-list issues without sending invalid requests', async () => {
  expect(await discoverDirectModels('https://user@example.com/v1', '')).toEqual({
    issue: { key: 'assistantProviderCredentials' },
  })
  expect(request).not.toHaveBeenCalled()
  request.mockRejectedValueOnce(new TypeError('network failure'))
  expect(await discoverDirectModels(baseURL, '')).toEqual({ issue: { key: 'assistantEndpointModelNetwork' } })
  respond(200, { data: [] })
  expect(await discoverDirectModels(baseURL, '')).toEqual({ models: [], issue: { key: 'adminProfilesFetchNoModels' } })
  expect(request).toHaveBeenLastCalledWith(baseURL + '/models', { headers: {} })
})

it.each([
  [401, 'assistantEndpointCheckCredential'],
  [403, 'assistantEndpointCheckCredential'],
  [404, 'assistantEndpointCheckRoute'],
  [405, 'assistantEndpointCheckRoute'],
  [429, 'assistantEndpointLimit'],
  [503, undefined],
])('uses HTTP %i guidance and suppresses HTML error pages', async (status, hint) => {
  respond(status as number, '<html>gateway diagnostic</html>', 'text/html')
  const { issue } = await discoverDirectModels(baseURL, '')
  expect(issue).toEqual({ key: 'assistantEndpointModelHttp', status, hint, detail: undefined })
})

it('retranslates an existing status after a language change and preserves bounded provider detail verbatim', async () => {
  const i18n = initializeI18n()
  try {
    await changeLanguage('en-US')
    respond(401, { error: { message: 'provider-id:\n  custom' } })
    const { issue } = await discoverDirectModels(baseURL, '')
    const describe = () => describeDirectModelIssue(issue!, (key, values) => i18n.t('settings:' + key, values))
    expect(describe()).toContain('The endpoint returned HTTP 401. Check the API key')
    await changeLanguage('ja')
    expect(describe()).toContain('接続先がHTTP 401 を返しました。')
    expect(describe()).toContain('プロバイダーからのメッセージ：provider-id: custom')
    expect(request).toHaveBeenCalledTimes(1)
  } finally {
    await changeLanguage('en-US')
  }
})
