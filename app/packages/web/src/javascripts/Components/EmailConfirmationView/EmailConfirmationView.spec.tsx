import { act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import EmailConfirmationView from './EmailConfirmationView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const originalFetch = globalThis.fetch
const fetchMock = jest.fn()

const response = (ok: boolean, value: object, status = ok ? 200 : 400) => ({ ok, status, json: async () => value })

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  fetchMock.mockReset()
  globalThis.fetch = fetchMock
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  globalThis.fetch = originalFetch
  await changeLanguage('en-US')
})

it('relabels a pending verification and its successful result without consuming the token twice', async () => {
  let settleVerification!: (value: ReturnType<typeof response>) => void
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (settleVerification = resolve)))
  await act(async () => root.render(<EmailConfirmationView token="test-token" />))
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Confirming your email address…')
  await act(async () => changeLanguage('ar'))
  expect(container.querySelector('[role="status"]')?.textContent).toBe('جارٍ تأكيد عنوان بريدك الإلكتروني…')
  await act(async () => settleVerification(response(true, { success: true, alreadyConfirmed: true })))
  expect(container.querySelector('[role="status"]')?.textContent).toContain('العنوان مؤكَّد مسبقًا')
  expect(container.querySelector('a')?.getAttribute('href')).toBe('/')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock).toHaveBeenCalledWith(
    expect.stringMatching(/\/v1\/users\/email-confirmation\/verify$/),
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: 'test-token' }) }),
  )
})

it('localizes a service failure and preserves the resend draft through a language change', async () => {
  fetchMock
    .mockResolvedValueOnce(
      response(false, { error: { message: 'This confirmation link has expired. Please request a new one.' } }),
    )
    .mockRejectedValueOnce(new Error('offline'))
  await act(async () => root.render(<EmailConfirmationView token="test-token" />))
  const input = container.querySelector<HTMLInputElement>('input')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    input.focus()
    setValue.call(input, 'tester@example.test')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

  await act(async () => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Esta ligação de confirmação expirou.')
  expect(container.querySelector('input')).toBe(input)
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('tester@example.test')
  expect(input.labels?.[0]?.textContent).toBe('Pedir uma nova ligação de confirmação')
  expect(fetchMock).toHaveBeenCalledTimes(1)

  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click())
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/v1\/users\/email-confirmation\/resend$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'tester@example.test', locale: 'pt-PT' }),
    }),
  )
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Se existir uma conta associada/)
  await act(async () => changeLanguage('en-US'))
  expect(container.querySelector('[role="status"]')?.textContent).toMatch(/If an account exists for that address/)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it.each([
  {
    name: 'unknown backend response',
    reply: response(false, { error: { message: 'Upstream verification service unavailable' } }, 502),
    english: 'Could not verify the confirmation link.',
    portuguese: 'Não foi possível verificar a ligação de confirmação.',
  },
  {
    name: 'plain-text rate limit response',
    reply: {
      ok: false,
      status: 429,
      json: async () => {
        throw new SyntaxError('Too many requests')
      },
    },
    english: 'Too many requests. Wait a few minutes and try again.',
    portuguese: 'Demasiados pedidos. Aguarde alguns minutos e tente novamente.',
  },
  {
    name: 'gateway network block',
    reply: response(
      false,
      { error: { message: 'Your network address has been blocked by the server administrator.' } },
      403,
    ),
    english: 'The server administrator has blocked your network address.',
    portuguese: 'O administrador do servidor bloqueou o seu endereço de rede.',
  },
])('relocalizes a $name without sending another verification request', async ({ reply, english, portuguese }) => {
  fetchMock.mockResolvedValueOnce(reply)
  await act(async () => root.render(<EmailConfirmationView token="test-token" />))
  const alert = container.querySelector('[role="alert"]')
  expect(alert?.textContent).toBe(`Confirmation failed${english}`)

  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="alert"]')).toBe(alert)
  expect(alert?.textContent).toBe(`Não foi possível confirmar o endereço${portuguese}`)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
