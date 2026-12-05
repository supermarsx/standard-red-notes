/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import CalDavTokens from './CalDavTokens'

jest.mock('./CalDavDueDateEvents', () => ({ __esModule: true, default: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('preserves the token, calendar URL and date-only edit when switching languages', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const secret = 'fixture-token'
  const due = '2027-01-21'
  const getCaldavConfig = jest.fn().mockResolvedValue({
    status: 200,
    data: { caldavEnabled: true, allowed: true, basePath: '/private-dav/' },
  })
  const createCaldavToken = jest.fn().mockResolvedValue({ status: 201, data: { token: { token: secret } } })
  const publishCaldavTodo = jest.fn().mockResolvedValue({ status: 200, data: {} })
  const application = {
    sessions: { getUser: () => ({ uuid: 'fixture/user' }) },
    legacyApi: {
      getHost: () => 'https://calendar.example/',
      getCaldavConfig,
      createCaldavToken,
      publishCaldavTodo,
      listCaldavTokens: async () => ({ status: 200, data: { tokens: [] } }),
      listCaldavTodos: async () => ({
        status: 200,
        data: { todos: [{ uid: 'todo-id', summary: 'Follow up', due, updatedAt: Date.parse('2027-01-20T23:00:00Z') }] },
      }),
    },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = async (label: string) => {
    const button = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent === label,
    )!
    await act(async () => button.click())
  }
  const enterText = async (label: string, value: string) => {
    const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  try {
    await act(async () => root.render(<CalDavTokens application={application} />))
    await enterText('Label (e.g. Apple Calendar)', 'Work calendar')
    await click('Create')
    await click('Edit')
    await enterText('Summary', 'A new draft')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', due)

    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Acesso CalDAV')
    expect(container.textContent).toContain('Copie agora o novo token CalDAV')
    expect(Array.from(container.querySelectorAll('code'), (node) => node.textContent)).toEqual([
      secret,
      'https://calendar.example/private-dav/calendars/fixture%2Fuser/todos/',
    ])
    expect(container.querySelector('input[aria-label="Resumo"]')).toHaveProperty('value', 'A new draft')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', due)
    expect(getCaldavConfig).toHaveBeenCalledTimes(1)
    expect(createCaldavToken).toHaveBeenCalledWith({ label: 'Work calendar' })

    await click('Guardar')
    expect(publishCaldavTodo).toHaveBeenCalledWith({ uid: 'todo-id', summary: 'A new draft', due, completed: false })
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
