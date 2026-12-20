/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'

const mockApplication = {
  openPreferences: jest.fn(),
  hasValidFirstPartySubscription: () => false,
  pluginsService: { installPlugin: jest.fn() },
  features: { isThirdPartyFeature: () => false },
  mutator: { deleteItem: jest.fn() },
  sync: { sync: jest.fn().mockResolvedValue(undefined) },
}
jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))
jest.mock('@/Components/Button/Button', () => ({
  __esModule: true,
  default: ({
    children,
    label,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label?: string; small?: boolean }) =>
    createElement('button', { onClick: props.onClick, disabled: props.disabled }, children ?? label),
}))
import PluginRowView from './BrowsePlugins/PluginRowView'
import PackageEntrySubInfo from './ManagePlugins/PackageEntrySubInfo'
import ConfirmCustomPlugin from './InstallCustom/ConfirmCustomPlugin'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  jest.clearAllMocks()
})

afterEach(() => {
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
})

it('guides legacy catalog entries to built-in controls without installing or requiring a subscription', () => {
  const container = document.createElement('div'),
    root = createRoot(container)
  try {
    act(() =>
      root.render(
        createElement(PluginRowView, {
          plugin: {
            identifier: 'org.standardnotes.theme-coffee',
            content_type: 'SN|Theme',
            name: 'Coffee',
            publisher: 'Standard Notes',
          } as never,
        }),
      ),
    )
    expect(container.textContent).toContain('Redundant')
    const button = container.querySelector('button')!
    expect(button.disabled).toBe(false)
    act(() => button.click())
    expect(mockApplication.openPreferences).toHaveBeenCalledWith('appearance')
    expect(mockApplication.pluginsService.installPlugin).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
  }
})
it('retranslates the legacy plugin removal confirmation before uninstalling', async () => {
  const container = document.body.appendChild(document.createElement('div')),
    root = createRoot(container)
  const plugin = {
    identifier: 'org.standardnotes.simple-markdown-editor',
    content_type: 'SN|Component',
    name: 'Markdown Basic',
    displayName: 'Markdown Basic',
  }
  try {
    act(() =>
      root.render(
        createElement(PackageEntrySubInfo, {
          plugin: plugin as never,
        }),
      ),
    )
    expect(container.textContent).toContain('Your installed plugin and its data remain available')
    expect(mockApplication.mutator.deleteItem).not.toHaveBeenCalled()
    const uninstall = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Uninstall')
    await act(async () => uninstall?.click())
    const confirmation = document.querySelector('.sk-modal')
    expect(confirmation?.textContent).toContain('Uninstall plugin')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(confirmation)
    expect(confirmation?.textContent).toContain('Desinstalar plugin')
    expect(mockApplication.mutator.deleteItem).not.toHaveBeenCalled()
    await act(async () => confirmation?.querySelector<HTMLButtonElement>('#button-1')?.click())
    expect(mockApplication.mutator.deleteItem).toHaveBeenCalledWith(plugin)
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

it('allows installing catalog plugins without a subscription', async () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  const plugin = {
    identifier: 'com.example.test-theme',
    content_type: 'SN|Theme',
    name: 'Test theme',
    publisher: 'Example',
  }
  mockApplication.pluginsService.installPlugin.mockResolvedValue(plugin)
  try {
    await act(() => root.render(createElement(PluginRowView, { plugin: plugin as never })))
    const install = container.querySelector('button')!
    expect(install.disabled).toBe(false)
    await act(async () => install.click())
    expect(mockApplication.pluginsService.installPlugin).toHaveBeenCalledWith(plugin)
  } finally {
    await act(() => root.unmount())
  }
})

it('updates plugin commands in place and translates the result of a pending install', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const name = '<Test theme>'
  const plugin = { identifier: 'com.example.test-theme', content_type: 'SN|Theme', name, publisher: 'Example' }
  let finish!: (value: typeof plugin) => void
  mockApplication.pluginsService.installPlugin.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  try {
    act(() => root.render(createElement(PluginRowView, { plugin: plugin as never })))
    const install = container.querySelector('button')!
    install.focus()
    act(() => install.click())
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('button')).toBe(install)
    expect(document.activeElement).toBe(install)
    expect(install.textContent).toBe('Instalar')
    expect(container.textContent).toContain('Tema de Example')
    expect(mockApplication.pluginsService.installPlugin).toHaveBeenCalledTimes(1)
    expect(mockApplication.pluginsService.installPlugin).toHaveBeenCalledWith(plugin)

    await act(async () => finish(plugin))
    const notice = document.querySelector('.sk-modal')
    expect(notice?.textContent).toContain('Foi instalado «<Test theme>».')
    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(notice)
    expect(notice?.textContent).toContain('“<Test theme>” was installed.')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('relabels an open custom plugin confirmation without changing manifest details or confirming it', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const url = 'https://example.com/plugin'
  const plugin = {
    name: 'Third-party theme',
    description: 'Publisher description',
    content_type: 'SN|Theme',
    version: '1.2.3',
    url,
    download_url: url,
  }
  const confirm = jest.fn()
  try {
    act(() => root.render(createElement(ConfirmCustomPlugin, { plugin: plugin as never, callback: confirm })))
    const install = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Install')!
    install.focus()
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Confirmar plugin')
    expect(container.textContent).toContain('URL de alojamento')
    expect(container.textContent).toContain('URL de transferência')
    expect(container.textContent).toContain('Publisher description')
    expect(container.textContent).toContain(url)
    expect(install.textContent).toBe('Instalar')
    expect(document.activeElement).toBe(install)
    expect(confirm).not.toHaveBeenCalled()
    act(() => install.click())
    expect(confirm).toHaveBeenCalledWith(true)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
