/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PrefKey } from '@standardrednotes/snjs'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { usePersonalModels } from '@/Assistant/personalChatGPT'
import PersonalSubscription from './PersonalSubscription'

jest.mock('./DevicePairing', () => ({
  __esModule: true,
  default: ({ onPaired }: { onPaired: () => void }) => <button onClick={onPaired}>Pair</button>,
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const base = { model: 'alpha', label: 'Alpha', efforts: ['high', 'low'], defaultEffort: 'high', isDefault: true }
const second = {
  model: 'beta',
  label: 'Beta',
  efforts: ['high', 'minimal'],
  defaultEffort: 'minimal',
  isDefault: false,
}
const plain = { model: 'plain', label: 'Plain', efforts: [], defaultEffort: '', isDefault: false }
const catalog = { ok: true, data: { models: [plain, base, second] } }
const paired = { ok: true, data: { paired: true } }
let account: string
const request = jest.fn()
const onUse = jest.fn()
const save = jest.fn()
const application = {
  sessions: { isSignedIn: () => true, getUser: () => ({ uuid: account }) },
  getPreference: () => ({ enabled: true, model: 'old', effort: 'low' }),
  setPreference: save,
  httpOnlyJsonRequest: request,
} as never
let root: Root
let host: HTMLElement
const render = async () =>
  act(async () => {
    root.render(<PersonalSubscription application={application} active onUse={onUse} />)
  })
const button = (text: string) => [...host.querySelectorAll('button')].find((item) => item.textContent?.includes(text))!
const choose = async (index: number, value: string) =>
  act(async () => {
    const select = host.querySelectorAll('select')[index]
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})
beforeEach(() => {
  account = 'first'
  jest.clearAllMocks()
  request.mockReset()
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  jest.useRealTimers()
})

it('offers only plan models and resets effort on every model change', async () => {
  request.mockResolvedValueOnce(paired).mockResolvedValueOnce(catalog)
  await render()
  expect(request).toHaveBeenNthCalledWith(
    2,
    'POST',
    '/v1/assistant/personal',
    { action: 'models' },
    expect.any(AbortSignal),
  )
  expect(host.querySelector('input,datalist')).toBeNull()
  const choices = () => Array.from(host.querySelectorAll('select')).map((select) => select.value)
  expect(choices()).toEqual(['alpha', 'high'])
  expect(host.textContent).toContain('previous choice')
  await choose(0, 'beta')
  expect(choices()).toEqual(['beta', 'minimal'])
  expect([...host.querySelectorAll('select')[1].options].map((option) => option.value)).toEqual(['high', 'minimal'])
  await choose(1, 'high')
  expect(choices()).toEqual(['beta', 'high'])
  await choose(0, 'plain')
  expect(choices()).toEqual(['plain'])
  await act(async () => button('Use my subscription').click())
  expect(save).toHaveBeenCalledWith(PrefKey.AssistantPersonalChatGPT, { enabled: true, model: 'plain', effort: '' })
  expect(request).toHaveBeenCalledTimes(2)
})

it('blocks saving an empty catalog but keeps retry and managed mode available', async () => {
  request
    .mockResolvedValueOnce(paired)
    .mockResolvedValueOnce({ ok: true, data: { models: [] } })
    .mockResolvedValueOnce(catalog)
  await render()
  expect(button('Use my subscription').disabled).toBe(true)
  expect(button('Use the server profile').disabled).toBe(false)
  await act(async () => button('Retry').click())
  await act(async () => button('Use my subscription').click())
  expect(save).toHaveBeenCalledWith(PrefKey.AssistantPersonalChatGPT, { enabled: true, model: 'alpha', effort: 'high' })
})

it('activates after pairing only once the discovered defaults are available', async () => {
  request
    .mockResolvedValueOnce({ ok: true, data: { paired: false } })
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(catalog)
  await render()
  expect(request).toHaveBeenCalledTimes(1)
  await act(async () => button('Pair').click())
  expect(save).not.toHaveBeenCalled()
  await act(async () => button('Retry').click())
  expect(save).toHaveBeenCalledTimes(1)
  expect(onUse).toHaveBeenCalledWith(true)
})

function Probe({ id, enabled }: { id?: string; enabled: boolean }) {
  const { models, loading, error, retry } = usePersonalModels(application, enabled, id)
  return <button onClick={retry}>{loading ? 'pending' : error ? 'error' : models[0]?.model}</button>
}
const probe = async (id?: string, enabled = true) =>
  act(async () => {
    root.render(<Probe id={id} enabled={enabled} />)
  })

it('isolates accounts, personal and admin subscriptions and discards late results', async () => {
  let finish!: (result: unknown) => void
  request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce(catalog)
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(catalog)
  await probe('a', false)
  expect(request).not.toHaveBeenCalled()
  await probe('a')
  expect(request).toHaveBeenCalledWith(
    'POST',
    '/v1/assistant/subscription/models',
    { subscriptionId: 'a' },
    expect.any(AbortSignal),
  )
  await probe('b')
  expect(request.mock.calls[0][3].aborted).toBe(true)
  await act(async () => finish({ ok: true, data: { models: [base] } }))
  expect(host.textContent).toBe('plain')
  account = 'second'
  await probe('b')
  expect(host.textContent).toBe('error')
  await probe()
  expect(request).toHaveBeenLastCalledWith(
    'POST',
    '/v1/assistant/personal',
    { action: 'models' },
    expect.any(AbortSignal),
  )
  expect(host.textContent).toBe('plain')
})

it('aborts stalled discovery and retries without accepting stale results', async () => {
  jest.useFakeTimers()
  request.mockImplementationOnce(() => new Promise(() => undefined)).mockResolvedValueOnce(catalog)
  await probe()
  expect(host.textContent).toBe('pending')
  act(() => {
    jest.advanceTimersByTime(30000)
  })
  expect(request.mock.calls[0][3].aborted).toBe(true)
  expect(host.textContent).toBe('error')
  await act(async () => button('error').click())
  expect(host.textContent).toBe('plain')
})
