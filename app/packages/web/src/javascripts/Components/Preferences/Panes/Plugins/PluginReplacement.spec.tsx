/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

const mockApplication = {
  openPreferences: jest.fn(),
  hasValidFirstPartySubscription: () => false,
  pluginsService: { installPlugin: jest.fn() },
  features: { isThirdPartyFeature: () => false },
  mutator: { deleteItem: jest.fn() },
}
jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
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
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
it('labels installed legacy plugins without removing them or their data', () => {
  const container = document.createElement('div'),
    root = createRoot(container)
  try {
    act(() =>
      root.render(
        createElement(PackageEntrySubInfo, {
          plugin: {
            identifier: 'org.standardnotes.simple-markdown-editor',
            content_type: 'SN|Component',
            name: 'Markdown Basic',
            displayName: 'Markdown Basic',
          } as never,
        }),
      ),
    )
    expect(container.textContent).toContain('Your installed plugin and its data remain available')
    expect(mockApplication.mutator.deleteItem).not.toHaveBeenCalled()
    expect([...container.querySelectorAll('button')].map((button) => button.textContent)).toContain('Uninstall')
  } finally {
    act(() => root.unmount())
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
  Object.assign(mockApplication, { alerts: { alertV2: jest.fn().mockResolvedValue(undefined) } })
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
