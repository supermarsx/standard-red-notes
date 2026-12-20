/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApplicationGroupEvent, DeinitMode, DeinitSource, type ApplicationGroupEventData } from '@standardrednotes/snjs'
import type { WebOrDesktopDevice } from '@/Application/Device/WebOrDesktopDevice'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ApplicationGroupView from './ApplicationGroupView'

type RestartData = ApplicationGroupEventData[ApplicationGroupEvent.DeviceWillRestart]
let mockObserveGroup: ((event: ApplicationGroupEvent.DeviceWillRestart, data: RestartData) => void) | undefined
const mockInitialize = jest.fn()
const mockIsDesktop = jest.fn()

jest.mock('@/Application/WebApplicationGroup', () => ({
  WebApplicationGroup: class {
    addEventObserver(observer: NonNullable<typeof mockObserveGroup>) {
      mockObserveGroup = observer
      return () => undefined
    }

    initialize() {
      return mockInitialize()
    }
  },
}))
jest.mock('@/Components/ApplicationView/ApplicationView', () => () => null)
jest.mock('@/Utils', () => ({
  getPlatformString: () => 'linux-web',
  isDesktopApplication: () => mockIsDesktop(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  mockObserveGroup = undefined
  mockInitialize.mockResolvedValue(undefined)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function renderWorkspace(deviceDestroyed: boolean) {
  const device = { isDeviceDestroyed: () => deviceDestroyed } as WebOrDesktopDevice
  act(() =>
    root.render(
      <ApplicationGroupView
        server="https://example.test"
        device={device}
        enableUnfinished={false}
        websocketUrl="wss://example.test"
        onDestroy={jest.fn()}
      />,
    ),
  )
}

it.each([
  [DeinitSource.Lock, 'Locking workspace…', 'Verrouillage de l’espace de travail…'],
  [DeinitSource.SwitchWorkspace, 'Switching workspace…', 'Changement d’espace de travail…'],
  [DeinitSource.SignOut, 'Signing out of this workspace…', 'Déconnexion de cet espace de travail…'],
  [DeinitSource.SignOutAll, 'Signing out of all workspaces…', 'Déconnexion de tous les espaces de travail…'],
])('updates the visible transition for restart source %s', async (source, english, french) => {
  renderWorkspace(false)
  act(() => mockObserveGroup?.(ApplicationGroupEvent.DeviceWillRestart, { source, mode: DeinitMode.Soft }))
  const alert = container.querySelector('[role="alert"]')
  expect(alert?.textContent).toBe(english)

  await act(() => changeLanguage('fr'))
  expect(container.querySelector('[role="alert"]')).toBe(alert)
  expect(alert?.textContent).toBe(french)
  expect(mockInitialize).toHaveBeenCalledTimes(1)
})

it.each([
  [true, 'Redémarrez l’application pour continuer.'],
  [false, 'Fermez cet onglet du navigateur et ouvrez-en un nouveau pour continuer.'],
])(
  'translates recovery instructions for desktop=%s without initializing a workspace',
  async (desktop, instructions) => {
    mockIsDesktop.mockReturnValue(desktop)
    renderWorkspace(true)
    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Secure memory cleared this app session.')

    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[role="alert"]')).toBe(alert)
    expect(alert?.textContent).toBe(`La mémoire sécurisée a effacé cette session. ${instructions}`)
    expect(mockInitialize).not.toHaveBeenCalled()
  },
)
