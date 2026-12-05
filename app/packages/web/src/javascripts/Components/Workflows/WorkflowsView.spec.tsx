/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { confirmDialog } from '@standardnotes/ui-services'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { useWorkflowsStatus } from './useWorkflowsStatus'
import { openExternalWorkflowsUrl } from './workflowsStatus'
import WorkflowsView from './WorkflowsView'

jest.mock('@standardnotes/ui-services', () => ({
  ...jest.requireActual('@standardnotes/ui-services'),
  confirmDialog: jest.fn(),
}))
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
  jest.mocked(confirmDialog).mockResolvedValueOnce(false).mockResolvedValueOnce(true)

  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<WorkflowsView application={application} />))
    expect(container.textContent).toContain('Open n8n in a new tab')
    const externalAddress = container.querySelector('bdi')
    expect(externalAddress?.textContent).toBe(url)

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('bdi')).toBe(externalAddress)
    expect(externalAddress?.textContent).toBe(url)
    const open = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Abrir n8n num novo separador',
    )!
    await act(async () => open.click())
    expect(confirmDialog).toHaveBeenLastCalledWith({
      title: 'Abrir o serviço externo n8n?',
      text: expect.stringContaining('credencial MCP do Standard Red Notes'),
      confirmButtonText: 'Abrir n8n',
    })
    expect(openExternalWorkflowsUrl).not.toHaveBeenCalled()
    await act(async () => open.click())
    expect(openExternalWorkflowsUrl).toHaveBeenCalledWith(url)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Fechar fluxos de trabalho"]')!.click(),
    )
    expect(closeViewTab).toHaveBeenCalledWith(AppPaneId.Workflows)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
