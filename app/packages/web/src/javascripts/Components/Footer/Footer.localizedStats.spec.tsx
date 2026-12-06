/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AssistantUsage from './AssistantUsage'
import NoteStats from './NoteStats'
import NotesFolderCounter from './NotesFolderCounter'

jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))

jest.mock('@/Hooks/useAssistantUsage', () => ({
  useAssistantUsage: () => ({
    session: { totalTokens: 1400, promptTokens: 1200, completionTokens: 200, requests: 2, requestsWithTokens: 1 },
    cap: { used: 1000, limit: 1000 },
  }),
}))

jest.mock('@/Hooks/useNoteStats', () => ({
  useNoteStats: () => ({ words: 1, characters: 12345, charactersNoSpaces: 10001, lines: 4, paragraphs: 2 }),
}))

it('updates localized counts, accessible labels, and open usage details without remounting', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')

  const application = {
    navigationController: { allNotesCount: 12345, folders: [{}], tags: [{}, {}] },
  } as unknown as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(
        <div className="main-ui-view">
          <AssistantUsage application={application} />
          <NoteStats application={application} />
          <NotesFolderCounter application={application} />
        </div>,
      )
    })

    const [assistant, note] = container.querySelectorAll<HTMLElement>('[role="status"]')
    expect(assistant.getAttribute('aria-label')).toBe('AI: 1,000 / 1,000')
    expect(note.getAttribute('aria-label')).toContain('1 word · 12,345 characters')
    expect(container.textContent).toContain('Notes: 12,345')

    await act(async () => assistant.focus())
    const tooltip = document.querySelector<HTMLElement>('[role="tooltip"]')
    expect(tooltip?.classList.contains('srn-tooltip-surface')).toBe(true)
    expect(tooltip?.textContent).toContain('Daily request limit reached.')
    expect(tooltip?.textContent).toContain('1,200 input + 200 output')

    await act(() => changeLanguage('pt-PT'))
    expect(assistant.getAttribute('aria-label')).toContain('IA:')
    expect(note.getAttribute('aria-label')).toContain('1 palavra')
    expect(note.getAttribute('aria-label')).toContain(new Intl.NumberFormat('pt-PT').format(12345))
    expect(container.textContent).toContain('Notas:')
    expect(tooltip?.textContent).toContain('Foi atingido o limite diário de pedidos.')
    expect(tooltip?.textContent).toContain('Pedidos sem informação de utilização de tokens: 1')

    await act(() => changeLanguage('ru'))
    expect(note.getAttribute('aria-label')).toContain('1 слово')
    expect(note.getAttribute('aria-label')).toContain(`${new Intl.NumberFormat('ru').format(12345)} символов`)
    expect(note.getAttribute('aria-label')).toContain('2 абзаца')
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})
