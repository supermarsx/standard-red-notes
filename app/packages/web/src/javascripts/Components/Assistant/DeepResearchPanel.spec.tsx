/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import type { ProgressFn } from '@/Assistant/deepResearch'
import { runDeepResearchForApplication } from '@/Assistant/deepResearchRunner'
import { AssistantResearchError, researchActionNotAllowed } from '@/Assistant/AssistantResearchError'
import { AssistantCompletionError, assistantProviderFailure } from '@/Assistant/AssistantCompletionError'
import { assistantHttpErrorDescription } from '@/Assistant/AssistantHttpError'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DeepResearchPanel from './DeepResearchPanel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Assistant/deepResearchRunner', () => ({
  getDeepResearchAvailability: () => ({ available: true }),
  runDeepResearchForApplication: jest.fn(),
}))
jest.mock('../Panes/ResponsivePaneProvider', () => ({ useResponsiveAppPane: () => ({ presentPane: jest.fn() }) }))
jest.mock('@/Components/Icon/Icon', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Components/Button/Button', () => ({
  __esModule: true,
  default: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => (
    <button disabled={disabled} onClick={onClick}>
      {label}
    </button>
  ),
}))

it('keeps web consent per investigation, reports its topic, and shows actual retrieved source links', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'account-a' }) },
    addEventObserver: () => jest.fn(),
  } as unknown as WebApplication
  const run = jest.mocked(runDeepResearchForApplication)
  run.mockClear().mockResolvedValueOnce({
    question: 'topic',
    report: 'Finding [W1]',
    rounds: 1,
    stopReason: 'no-new-notes',
    sources: [{ uuid: 'local-source', title: 'Source note', snippet: 'Note evidence' }],
    webEvidence: {
      status: 'retrieved',
      sources: [{ title: 'Source page', url: 'https://source.example/report', text: 'Evidence' }],
    },
  })
  const topic = jest.fn()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    act(() => root.render(<DeepResearchPanel application={application} onClose={jest.fn()} onTopicChange={topic} />))
    act(() => {
      const textbox = container.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textbox, 'topic')
      textbox.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(topic).toHaveBeenCalledWith('topic')
    act(() => container.querySelector<HTMLInputElement>('input[type=checkbox]')!.click())
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Run deep research')!
        .click()
    })
    expect(run).toHaveBeenCalledWith(
      application,
      'topic',
      expect.objectContaining({ includeWeb: false, signal: expect.any(AbortSignal) }),
    )
    const link = container.querySelector('a')!
    expect(link.textContent).toBe('[W1] Source page')
    expect(link.getAttribute('href')).toBe('https://source.example/report')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    await act(() => changeLanguage('es'))
    expect(container.textContent).toContain(
      'Se completó 1 ronda. Se leyó 1 nota (no se encontraron más notas relevantes).',
    )
    expect(container.textContent).toContain('El texto obtenido de la web también se envía al proveedor de IA.')
    expect(link.textContent).toBe('[W1] Source page')
    expect(run).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('shows the localized time limit in a partial report that did not search notes', async () => {
  initializeI18n()
  await changeLanguage('es')
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'account-a' }) },
    addEventObserver: () => jest.fn(),
  } as unknown as WebApplication
  jest.mocked(runDeepResearchForApplication).mockResolvedValueOnce({
    question: 'topic',
    report: 'Partial finding',
    rounds: 0,
    sources: [],
    stopReason: 'max-rounds',
    webResearch: { stopReason: 'time-limit', rounds: 2, elapsedMs: 90_000, sourceCount: 6 },
  })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    act(() => root.render(<DeepResearchPanel application={application} onClose={jest.fn()} />))
    act(() => {
      const textbox = container.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textbox, 'topic')
      textbox.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      ;[...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Iniciar la investigación en profundidad')!
        .click()
    })
    expect(container.textContent).toContain('Partial finding')
    expect(container.textContent).toContain('Se leyeron 0 notas (límite de tiempo alcanzado).')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('relocalizes research phases and source counts while the same run is in progress', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'account-a' }) },
    addEventObserver: () => jest.fn(),
  } as unknown as WebApplication
  let reportProgress: ProgressFn | undefined
  let finish: (value: null) => void = () => undefined
  const pending = new Promise<null>((resolve) => {
    finish = resolve
  })
  const run = jest.mocked(runDeepResearchForApplication)
  run.mockClear().mockImplementationOnce((_application, _question, options) => {
    reportProgress = options?.onProgress
    return pending
  })
  const progress = { kind: 'researching-web', sourceCount: 12, maxSources: 600, round: 2, elapsedMs: 65_000 } as const
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    act(() => root.render(<DeepResearchPanel application={application} onClose={jest.fn()} />))
    act(() => {
      const textbox = container.querySelector('textarea')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textbox, 'topic')
      textbox.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      ;[...container.querySelectorAll('button')].find((button) => button.textContent === 'Run deep research')!.click()
    })
    act(() => reportProgress?.({ ...progress, phase: 'searching' }))
    expect(container.textContent).toContain('Searching and reading · 12/600 sources')

    await act(() => changeLanguage('ar'))
    const format = new Intl.NumberFormat('ar')
    const count = `المصادر: ${format.format(progress.sourceCount)} من ${format.format(progress.maxSources)}`
    expect(container.textContent).toContain(`جارٍ البحث والقراءة · ${count}`)
    act(() => reportProgress?.({ ...progress, phase: 'summarizing' }))
    expect(container.textContent).toContain(`جارٍ تلخيص الأدلة · ${count}`)
    expect(run).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    finish(null)
    await pending
    await changeLanguage('en-US')
  }
})

it.each([
  {
    kind: 'source access',
    failure: () => new AssistantResearchError('assistantResearchErrorSourceAccess'),
    english: 'Research stopped because access to its source notes changed.',
    portuguese: 'A pesquisa foi interrompida porque o acesso às notas de origem mudou.',
    russian: 'Исследование остановлено, поскольку изменился доступ к исходным заметкам.',
  },
  {
    kind: 'web denial',
    failure: () => researchActionNotAllowed('assistantResearchErrorSearchDenied', 'Internal policy identifier'),
    english: 'The web search was not allowed. Research stopped.',
    portuguese: 'A pesquisa na Web não foi autorizada. A pesquisa foi interrompida.',
  },
  {
    kind: 'provider',
    failure: async () => {
      const describe = await assistantHttpErrorDescription(
        { status: 429, headers: { get: () => 'text/plain' }, text: async () => 'quota marker' } as unknown as Response,
        'direct',
      )
      return new AssistantCompletionError(assistantProviderFailure(describe))
    },
    english: 'Assistant endpoint returned HTTP 429.',
    portuguese: 'O ponto de acesso do assistente devolveu HTTP 429.',
    detail: 'quota marker',
  },
  {
    kind: 'unexpected',
    failure: () => new Error('Internal research diagnostic'),
    english: 'Research failed.',
    portuguese: 'A pesquisa falhou.',
  },
])(
  'retranslates an already displayed $kind error without restarting research',
  async ({ failure, english, portuguese, russian, detail }) => {
    initializeI18n()
    await changeLanguage('en-US')
    const application = {
      sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'account-a' }) },
      addEventObserver: () => jest.fn(),
    } as unknown as WebApplication
    const run = jest.mocked(runDeepResearchForApplication)
    run.mockClear().mockRejectedValueOnce(await failure())
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    try {
      act(() => root.render(<DeepResearchPanel application={application} onClose={jest.fn()} />))
      act(() => {
        const textbox = container.querySelector('textarea')!
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textbox, 'topic')
        textbox.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        Array.from(container.querySelectorAll('button'))
          .find((button) => button.textContent === 'Run deep research')!
          .click()
      })
      const alert = container.querySelector('[role=alert]')
      expect(alert?.textContent).toContain(english)
      await act(() => changeLanguage('pt-PT'))
      expect(alert?.textContent).toContain(portuguese)
      if (detail) {
        expect(alert?.textContent).toContain(detail)
      } else {
        expect(alert?.textContent).toBe(portuguese)
      }
      if (russian) {
        await act(() => changeLanguage('ru'))
        expect(alert?.textContent).toBe(russian)
      }
      expect(run).toHaveBeenCalledTimes(1)
    } finally {
      act(() => root.unmount())
      container.remove()
      await changeLanguage('en-US')
    }
  },
)
