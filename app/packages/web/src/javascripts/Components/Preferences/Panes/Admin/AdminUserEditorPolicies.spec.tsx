/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AdminUserEditorPolicies from './AdminUserEditorPolicies'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
  return changeLanguage('en-US')
})

it('relabels per-account loading controls while retaining the loaded override', async () => {
  const serverGetJsonRequest = jest.fn().mockResolvedValue({ ok: true, data: { useSkeletonLoaders: false } })
  const application = { serverGetJsonRequest } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<AdminUserEditorPolicies application={application} userUuid="target" />))
    const loading = [...container.querySelectorAll('select')].find((item) => item.value === 'false')
    expect(loading?.selectedOptions[0].textContent).toBe('Use spinners')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Políticas de edição e apresentação da conta',
    )
    expect(loading?.selectedOptions[0].textContent).toBe('Usar indicadores circulares')
    expect(loading?.value).toBe('false')
    expect(serverGetJsonRequest).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
