/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { WebApplication } from '@/Application/WebApplication'
import { ResearchReportSaveError } from '@/Assistant/saveResearchReport'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SaveResearchReport from './SaveResearchReport'
const mockSave = jest.fn()
jest.mock('@/Assistant/saveResearchReport', () => ({
  ...jest.requireActual('@/Assistant/saveResearchReport'),
  researchReportTargets: () => [{ uuid: 'existing', title: 'Existing note' }],
  saveResearchReport: (...args: unknown[]) => mockSave(...args),
}))
it('requires destination confirmation and suppresses duplicate saves', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  let finish!: (value: string) => void
  mockSave.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  try {
    await act(async () =>
      root.render(
        <SaveResearchReport application={{} as WebApplication} report="Report [source]" reportId="report-1" />,
      ),
    )
    expect(mockSave).not.toHaveBeenCalled()
    await act(async () => host.querySelector('button')!.click())
    expect(mockSave).not.toHaveBeenCalled()
    const select = host.querySelector('select')!
    await act(async () => {
      select.value = 'existing'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const confirm = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent === 'Append findings',
    )!
    await act(async () => {
      confirm.click()
      confirm.click()
    })
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockSave.mock.calls[0][1]).toEqual({
      report: 'Report [source]',
      reportId: 'report-1',
      target: { kind: 'existing', noteUuid: 'existing' },
    })
    await act(async () => finish('existing'))
    expect(host.textContent).toContain('Findings saved')
  } finally {
    await act(async () => root.unmount())
  }
})

it('updates the suggested title and save error live while preserving an edited title', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  mockSave.mockClear().mockRejectedValueOnce(new ResearchReportSaveError('assistantReportSaveErrorConflict'))
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(<SaveResearchReport application={{} as WebApplication} report="Report" reportId="report-2" />),
    )
    await act(async () => host.querySelector('button')!.click())
    const input = host.querySelector('input')!
    expect(input.value).toBe('Research findings')
    await act(() => changeLanguage('pt-PT'))
    expect(input.value).toBe('Resultados da pesquisa')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'My own title')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () =>
      Array.from(host.querySelectorAll('button'))
        .find((button) => button.textContent === 'Criar nota')!
        .click(),
    )
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('A nota mudou durante a preparação')
    await act(() => changeLanguage('ru'))
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Заметка изменилась во время подготовки')
    expect(input.value).toBe('My own title')
    expect(mockSave).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    mockSave.mockReset()
    await changeLanguage('en-US')
  }
})
