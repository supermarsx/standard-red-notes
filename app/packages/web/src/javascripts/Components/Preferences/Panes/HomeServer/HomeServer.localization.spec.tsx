/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { HomeServerEnvironmentConfiguration, HomeServerStatus } from '@standardnotes/snjs'
import HomeServer from './HomeServer'
import EnvironmentConfiguration from './Settings/EnvironmentConfiguration'

const mockUrl = 'http://127.0.0.1:3127/'
const mockEmail = 'user+server@example.com'

const mockService = {
  getHomeServerStatus: jest.fn(async (): Promise<HomeServerStatus> => ({ status: 'on', url: mockUrl })),
  getHomeServerConfiguration: jest.fn(async () => undefined),
  getHomeServerDataLocation: jest.fn(async () => 'D:\\Notes\\Home Server'),
  getHomeServerUrl: jest.fn(async () => mockUrl),
  isHomeServerEnabled: jest.fn(async () => true),
}

const mockApplication = {
  homeServer: mockService,
  sessions: { getUser: () => ({ email: mockEmail }) },
  isUsingHomeServer: jest.fn(async () => false),
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  mockService.getHomeServerStatus.mockImplementation(async () => ({ status: 'on', url: mockUrl }))
  mockService.getHomeServerDataLocation.mockImplementation(async () => 'D:\\Notes\\Home Server')
  mockService.getHomeServerUrl.mockImplementation(async () => mockUrl)
  mockService.isHomeServerEnabled.mockImplementation(async () => true)
  mockApplication.isUsingHomeServer.mockImplementation(async () => false)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

it('relabels connection and setup information without requesting server state again', async () => {
  await act(async () => root.render(<HomeServer />))
  const serviceRequests = mockService.getHomeServerStatus.mock.calls.length
  const accountRequests = mockApplication.isUsingHomeServer.mock.calls.length
  const connectedUrl = container.querySelector(`a[href="${mockUrl}"]`)!
  expect(container.textContent).toContain('Remote access')
  expect(container.textContent).toContain('Accessible on your local network')
  expect(container.textContent).toContain('Sign out of ' + mockEmail)
  expect(connectedUrl.textContent).toBe(mockUrl)

  await act(() => changeLanguage('ar'))
  expect(document.documentElement.dir).toBe('rtl')
  expect(container.textContent).toContain('الوصول عن بُعد')
  expect(container.textContent).toContain('متاح على شبكتك المحلية عبر')
  expect(container.textContent).toContain('D:\\Notes\\Home Server')
  expect(container.querySelector(`a[href="${mockUrl}"]`)).toBe(connectedUrl)
  expect(container.querySelector('bdi')?.textContent).toBe(mockEmail)
  expect(container.querySelector('a[href="https://tailscale.com/"]')?.textContent).toBe('Tailscale.com')
  expect(mockService.getHomeServerStatus).toHaveBeenCalledTimes(serviceRequests)
  expect(mockApplication.isUsingHomeServer).toHaveBeenCalledTimes(accountRequests)
})

it.each([
  ['Home server data location is not set.', 'Le dossier des données du serveur domestique n’est pas défini.'],
  ['No location selected', 'Aucun dossier sélectionné'],
])('updates the displayed home server error %s in place', async (message, french) => {
  mockService.getHomeServerStatus.mockImplementationOnce(async () => ({ status: 'off', errorMessage: message }))

  await act(async () => root.render(<HomeServer />))
  const status = Array.from(container.querySelectorAll('[role="status"]')).find((element) =>
    element.textContent?.includes(message),
  )
  expect(status).toBeDefined()
  const serviceRequests = mockService.getHomeServerStatus.mock.calls.length

  await act(() => changeLanguage('fr'))
  expect(status?.textContent).toContain(french)
  expect(mockService.getHomeServerStatus).toHaveBeenCalledTimes(serviceRequests)
})

it('keeps startup diagnostics available under a localized disclosure', async () => {
  const diagnostic = 'EACCES: D:\\Notes\\Home Server'
  mockService.getHomeServerStatus.mockImplementationOnce(async () => ({ status: 'off', errorMessage: diagnostic }))

  await act(async () => root.render(<HomeServer />))
  const status = Array.from(container.querySelectorAll('[role="status"]')).find((element) =>
    element.textContent?.includes('Home server error'),
  )
  const summary = Array.from(container.querySelectorAll('summary')).find(
    (element) => element.textContent === 'Technical details',
  )
  const details = summary?.closest('details')
  expect(status).toBeDefined()
  expect(status?.textContent).not.toContain(diagnostic)
  expect(details?.open).toBe(false)
  details!.open = true
  const serviceRequests = mockService.getHomeServerStatus.mock.calls.length

  await act(() => changeLanguage('pt-PT'))
  expect(status?.textContent).toContain('Erro do servidor doméstico')
  expect(summary?.textContent).toBe('Detalhes técnicos')
  expect(details?.open).toBe(true)
  expect(details?.querySelector('bdi')?.textContent).toBe(diagnostic)
  expect(mockService.getHomeServerStatus).toHaveBeenCalledTimes(serviceRequests)
})

it('preserves an in-progress environment change and submits the draft on the original save path', async () => {
  const configuration: HomeServerEnvironmentConfiguration = {
    authJwtSecret: 'test-auth',
    jwtSecret: 'test-jwt',
    encryptionServerKey: 'test-encryption-key',
    pseudoKeyParamsKey: 'test-params',
    valetTokenSecret: 'test-valet',
    port: 3127,
    logLevel: 'warn',
    databaseEngine: 'sqlite',
  }
  const apply = jest.fn()
  await act(async () =>
    root.render(
      <EnvironmentConfiguration
        homeServerConfiguration={configuration}
        setHomeServerConfigurationChangedCallback={apply}
      />,
    ),
  )
  const advanced = Array.from(container.querySelectorAll('h2')).find(
    (heading) => heading.textContent === 'Advanced settings',
  )!
  await act(async () => advanced.click())
  const secret = container.querySelector<HTMLInputElement>('input[aria-label="Authentication JWT secret"]')!
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(secret, 'test-draft')
    secret.dispatchEvent(new Event('input', { bubbles: true }))
    secret.focus()
  })

  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Definições avançadas')
  expect(container.textContent).toContain('Nível de registo')
  expect(container.textContent).toContain('Aviso')
  expect(container.querySelector('input[aria-label="Segredo JWT de autenticação"]')).toBe(secret)
  expect(secret.value).toBe('test-draft')
  expect(document.activeElement).toBe(secret)
  expect(apply).not.toHaveBeenCalled()

  const button = Array.from(container.querySelectorAll('button')).find(
    (item) => item.textContent === 'Aplicar e reiniciar',
  )!
  await act(async () => button.click())
  expect(apply).toHaveBeenCalledTimes(1)
  expect(apply).toHaveBeenCalledWith(
    expect.objectContaining({ authJwtSecret: 'test-draft', port: 3127, logLevel: 'warn' }),
  )
})
