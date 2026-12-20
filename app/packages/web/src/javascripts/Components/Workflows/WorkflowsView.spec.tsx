/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { useWorkflowsStatus } from './useWorkflowsStatus'
import { openExternalWorkflowsUrl } from './workflowsStatus'
import WorkflowsView from './WorkflowsView'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))
jest.mock('./useWorkflowsStatus', () => ({ useWorkflowsStatus: jest.fn() }))
jest.mock('./workflowsStatus', () => ({
  ...jest.requireActual('./workflowsStatus'),
  openExternalWorkflowsUrl: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the pane and confirmation on a language switch while preserving the external URL', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const url = 'https://n8n.example.net/editor/'
  const closeViewTab = jest.fn()
  const application = {
    getHost: { execute: () => ({ getValue: () => 'https://notes.example.com' }) },
    paneController: { closeViewTab },
  } as unknown as WebApplication
  jest.mocked(useWorkflowsStatus).mockReturnValue({
    state: {
      kind: 'loaded',
      status: { enabled: true, available: true, publicUrl: url, configurationError: false, authentication: 'n8n' },
    },
    signedIn: true,
    refresh: async () => undefined,
  })
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<WorkflowsView application={application} />))
    expect(container.textContent).toContain('Open n8n in a new tab')
    const externalAddress = container.querySelector('bdi')
    expect(externalAddress?.textContent).toBe(url)
    const open = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Open n8n in a new tab',
    )!
    await act(() => open.click())
    const dialog = document.querySelector('.sk-modal')!
    const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('bdi')).toBe(externalAddress)
    expect(externalAddress?.textContent).toBe(url)
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Abrir o serviço externo n8n?')
    expect(dialog.textContent).toContain('credencial MCP do Standard Red Notes')
    expect(confirm.textContent?.trim()).toBe('Abrir n8n')
    expect(document.activeElement).toBe(cancel)
    expect(openExternalWorkflowsUrl).not.toHaveBeenCalled()
    await act(() => cancel.click())
    expect(openExternalWorkflowsUrl).not.toHaveBeenCalled()
    await act(() => open.click())
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-1')!.click())
    expect(openExternalWorkflowsUrl).toHaveBeenCalledWith(url)
    expect(openExternalWorkflowsUrl).toHaveBeenCalledTimes(1)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Fechar fluxos de trabalho"]')!.click(),
    )
    expect(closeViewTab).toHaveBeenCalledWith(AppPaneId.Workflows)
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
