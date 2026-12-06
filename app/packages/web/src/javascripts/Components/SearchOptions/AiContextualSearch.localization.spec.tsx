import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { AssistantCompletionError, assistantProviderFailure } from '@/Assistant/AssistantCompletionError'
import { assistantHttpErrorDescription } from '@/Assistant/AssistantHttpError'
import { runContextualRerank } from '@/Assistant/contextualSearch'
import type { ItemListController } from '@/Controllers/ItemList/ItemListController'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AiContextualSearch from './AiContextualSearch'

jest.mock('@/Assistant/contextualSearch', () => ({
  getContextualSearchAvailability: () => ({ available: true }),
  runContextualRerank: jest.fn(),
}))
jest.mock('@/Assistant/contextualSearchSettings', () => ({ isContextualSearchEnabled: () => true }))
jest.mock('../StyledTooltip/StyledTooltip', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes search failure guidance without rerunning the query or changing the result order', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const detail = 'The provider is busy.'
  const describeHttpFailure = await assistantHttpErrorDescription(
    { status: 429, headers: { get: () => 'text/plain' }, text: async () => detail } as unknown as Response,
    'direct',
  )
  const rerank = jest
    .mocked(runContextualRerank)
    .mockRejectedValueOnce(new AssistantCompletionError(assistantProviderFailure(describeHttpFailure)))
    .mockRejectedValueOnce(new AssistantCompletionError(assistantProviderFailure('assistantTransportTimeout')))
    .mockRejectedValueOnce(new Error('Internal example details'))
    .mockResolvedValueOnce(null)
  const setAiContextualOrder = jest.fn()
  const list = {
    aiRerankQuery: 'Original query',
    aiContextualOrder: null,
    aiContextualLoading: false,
    getAiRerankCandidates: () => [],
    setAiContextualLoading: jest.fn(),
    setAiContextualOrder,
  } as unknown as ItemListController
  const run = () => act(async () => container.querySelector('button')!.click())
  const alert = () => container.querySelector('[role="alert"]')

  try {
    await act(() => root.render(<AiContextualSearch application={{} as WebApplication} itemListController={list} />))
    await run()
    expect(alert()?.textContent).toContain('AI could not rank the search results.')
    expect(alert()?.textContent).toContain('Assistant endpoint returned HTTP 429.')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Pesquisar com IA')
    expect(alert()?.textContent).toContain('A IA não conseguiu ordenar os resultados da pesquisa.')
    expect(alert()?.textContent).toContain('O ponto de acesso do assistente devolveu HTTP 429.')
    expect(alert()?.textContent).toContain(detail)
    expect(rerank).toHaveBeenCalledTimes(1)

    await run()
    expect(alert()?.textContent).toBe('A IA não conseguiu ordenar os resultados da pesquisa.')
    await run()
    expect(alert()?.textContent).toBe('A IA não conseguiu ordenar os resultados da pesquisa.')
    await run()
    expect(alert()?.textContent).toBe('A reordenação por IA está indisponível ou não devolveu resultados.')
    expect(setAiContextualOrder).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
