/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { ServerManagedAssistantConfiguration } from './ServerManagedAssistantConfiguration'
import type { ServerManagedAssistantConfig, ServerManagedAssistantConfigError } from './useServerManagedAssistantConfig'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const assignedConfig: ServerManagedAssistantConfig = {
  providers: ['openai'],
  defaultProvider: 'openai',
  defaultModel: 'assigned-model',
  profileConfigured: true,
  effectiveProfile: {
    id: 'assigned-profile',
    name: 'Writing team',
    provider: 'openai-compatible',
    model: 'assigned-model',
  },
}

describe('ServerManagedAssistantConfiguration', () => {
  let container: HTMLElement
  let root: Root

  beforeEach(async () => {
    initializeI18n()
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const render = async (
    config: ServerManagedAssistantConfig | null,
    loadError: ServerManagedAssistantConfigError | null = null,
  ) => {
    await act(async () => {
      root.render(createElement(ServerManagedAssistantConfiguration, { config, loadError }))
    })
  }

  it('renders the authenticated effective assignment as read-only provider/model information', async () => {
    await render(assignedConfig)

    expect(container.textContent).toContain('Writing team')
    expect(container.textContent).toContain('openai-compatible')
    expect(container.textContent).toContain('assigned-model')
    expect(container.textContent).toContain('Direct-mode provider and model preferences on this device are not used')
    expect(container.querySelectorAll('input, select, button')).toHaveLength(0)
  })

  it('shows an actionable unconfigured state', async () => {
    await render({
      providers: [],
      defaultProvider: '',
      defaultModel: '',
      profileConfigured: false,
      effectiveProfile: null,
    })

    expect(container.textContent).toContain('No assistant profile is assigned')
    expect(container.textContent).toContain('Preferences → Admin → AI')
  })

  it('relabels an already visible authenticated-config error and preserves the HTTP status', async () => {
    await render(null, { status: 401 })

    expect(container.textContent).toContain('Could not load your server-assigned assistant')
    expect(container.textContent).toContain('Sign in again')
    expect(container.textContent).toContain('Assistant server proxy returned HTTP 401.')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Não foi possível carregar o assistente atribuído pelo servidor.')
    expect(container.textContent).toContain('HTTP 401')
    expect(container.textContent).not.toContain('Assistant server proxy returned')
  })

  it('shows a localized failure for a request without an HTTP response', async () => {
    await act(() => changeLanguage('pt-PT'))
    await render(null, {})
    expect(container.textContent).toContain('Não foi possível carregar o assistente atribuído pelo servidor.')
    expect(container.textContent).not.toContain('HTTP')
  })
})
