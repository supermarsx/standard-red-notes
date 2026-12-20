import { toastStore } from '@standardrednotes/toast'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import AdminRevisionPolicy, { AdminUserRevisionPolicy } from './AdminRevisionPolicy'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))
jest.mock('@standardrednotes/snjs', () => ({
  isErrorResponse: (value: { error?: unknown }) => Boolean(value.error),
  classNames: (...values: unknown[]) => values.filter(Boolean).join(' '),
}))
jest.mock('@/Components/Button/Button', () => ({
  __esModule: true,
  default: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) =>
    createElement('button', { onClick, disabled }, label),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const userA = '00000000-0000-4000-8000-000000000001',
  userB = '00000000-0000-4000-8000-000000000002'
const policy = {
  retentionDays: 900,
  maxCountPerItem: 200,
  maxCountPerUser: 0,
  maxBytesPerUser: 0,
  maxCountTotal: 0,
  maxBytesTotal: 0,
  debounceSeconds: 30,
  checkpointSeconds: 300,
  users: { [userA]: { maxCount: 50 }, [userB]: { maxCount: 80 } },
}
const response = () => ({ status: 200, data: { settings: { revisions: policy } } })
describe('revision policy management', () => {
  let container: HTMLDivElement, root: Root
  let get: jest.Mock, set: jest.Mock, application: WebApplication
  const forbidden = jest.fn()
  beforeEach(async () => {
    jest.clearAllMocks()
    initializeI18n()
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    get = jest.fn().mockResolvedValue(response())
    set = jest.fn().mockResolvedValue(response())
    application = {
      legacyApi: { adminGetServerSettings: get, adminSetServerSettings: set },
    } as unknown as WebApplication
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })
  const render = async (userUuid?: string) =>
    act(async () =>
      root.render(createElement(AdminRevisionPolicy, { application, userUuid, noteIfForbidden: forbidden })),
    )
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((button) => button.textContent === label)!
  const enterValue = async (input: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  it('shows the default retention and saves all supported server-wide limits', async () => {
    await render()
    expect([...container.querySelectorAll('input')].map((input) => input.value)).toEqual([
      '200',
      '900',
      '0',
      '0',
      '0',
      '0',
      '30',
      '300',
    ])
    await act(async () => button('Save revision limits').click())
    expect(set).toHaveBeenCalledWith({
      revisions: {
        retentionDays: 900,
        maxCountPerItem: 200,
        maxCountPerUser: 0,
        maxBytesPerUser: 0,
        maxCountTotal: 0,
        maxBytesTotal: 0,
        debounceSeconds: 30,
        checkpointSeconds: 300,
      },
    })
  })
  it('writes only the selected user override and can restore inheritance', async () => {
    await render(userA)
    await act(async () => button('Save revision limits').click())
    expect(set).toHaveBeenCalledWith({
      revisions: { users: { [userA]: { maxCount: 50, maxBytes: null, maxCountPerItem: null, retentionDays: null } } },
    })
    await act(async () => button('Use server limits').click())
    expect(set).toHaveBeenLastCalledWith({ revisions: { users: { [userA]: null } } })
  })
  it('keeps the user subsection compact and loads it only when opened', async () => {
    await act(async () =>
      root.render(createElement(AdminUserRevisionPolicy, { application, userUuid: userA, noteIfForbidden: forbidden })),
    )
    expect(get).not.toHaveBeenCalled()
    expect(container.querySelectorAll('input')).toHaveLength(0)
    await act(async () => {
      const details = container.querySelector('details')!
      details.open = true
      details.dispatchEvent(new Event('toggle'))
    })
    expect(get).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('input')).toHaveLength(4)
  })
  it('discards an earlier user read when the administrator switches accounts', async () => {
    let finishA!: (value: ReturnType<typeof response>) => void
    get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishA = resolve
        }),
    )
    await render(userA)
    await render(userB)
    await act(async () => finishA(response()))
    expect(container.querySelectorAll('input')[2].value).toBe('80')
    await act(async () => button('Save revision limits').click())
    expect(set).toHaveBeenLastCalledWith({
      revisions: { users: { [userB]: expect.objectContaining({ maxCount: 80 }) } },
    })
  })
  it('keeps saving disabled if the server did not supply this capability', async () => {
    get.mockResolvedValue({ status: 200, data: { settings: {} } })
    await render()
    expect(button('Save revision limits').disabled).toBe(true)
    expect(toastStore.get().at(-1)?.message).toContain('Update the server')
  })
  it('updates copy without restarting a pending load or save or reinterpreting a typed MiB value', async () => {
    let finishLoad!: (value: ReturnType<typeof response>) => void
    let finishSave!: (value: ReturnType<typeof response>) => void
    get.mockImplementationOnce(() => new Promise((resolve) => (finishLoad = resolve)))
    set.mockImplementationOnce(() => new Promise((resolve) => (finishSave = resolve)))
    await render(userA)
    expect(container.querySelector('[role=status]')?.textContent).toBe('Loading revision limits…')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[role=status]')?.textContent).toBe('A carregar os limites de revisão…')
    expect(get).toHaveBeenCalledTimes(1)
    expect(set).not.toHaveBeenCalled()
    await act(async () => finishLoad(response()))
    expect(container.querySelector('[role=status]')).toBeNull()
    expect(container.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Limites do histórico de revisões do utilizador',
    )
    expect(container.querySelector('input')?.placeholder).toBe('Herdar o limite do servidor')

    const storage = container.querySelectorAll('input')[3]
    await enterValue(storage, '1.125')
    await act(() => changeLanguage('en-GB'))
    expect(get).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('input')[3]).toBe(storage)
    expect(storage.value).toBe('1.125')
    await act(async () => button('Save revision limits').click())
    expect(storage.disabled).toBe(true)
    expect(set).toHaveBeenCalledWith({
      revisions: {
        users: { [userA]: { maxCount: 50, maxBytes: 1_179_648, maxCountPerItem: null, retentionDays: null } },
      },
    })
    expect(button('Saving…').disabled).toBe(true)

    await act(() => changeLanguage('pt-PT'))
    expect(button('A guardar…').disabled).toBe(true)
    expect(storage.value).toBe('1.125')
    expect(get).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenCalledTimes(1)
    await act(async () => finishSave(response()))
    expect(button('Guardar limites de revisão').disabled).toBe(false)
    expect(jest.mocked(addLocalizedToast).mock.lastCall?.[1]().message).toBe(
      'Limites do histórico de revisões guardados.',
    )
  })

  it('retranslates validation without losing the invalid input or submitting a request', async () => {
    await render()
    const retention = container.querySelectorAll('input')[1]
    await enterValue(retention, '-1')
    await act(async () => button('Save revision limits').click())
    expect(toastStore.get().at(-1)?.message).toBe(
      'Maximum age (days) must be a non-negative whole count or byte amount.',
    )
    await act(() => changeLanguage('pt-PT'))
    expect(toastStore.get().at(-1)?.message).toBe(
      'O campo «Idade máxima (dias)» tem de conter uma contagem inteira ou uma quantidade inteira de bytes, igual ou superior a zero.',
    )
    expect(retention.value).toBe('-1')
    expect(set).not.toHaveBeenCalled()
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('ignores a stale save after changing language and switching to another user', async () => {
    let finishA!: (value: ReturnType<typeof response>) => void
    set.mockImplementationOnce(() => new Promise((resolve) => (finishA = resolve)))
    await render(userA)
    await act(async () => button('Save revision limits').click())
    await act(() => changeLanguage('ar'))
    await render(userB)
    await act(async () => finishA(response()))
    expect(container.querySelectorAll('input')[2].value).toBe('80')
    expect(button(i18n.t('settings:adminRevisionPolicySave')).disabled).toBe(false)
    expect(set).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledTimes(2)
    expect(addLocalizedToast).not.toHaveBeenCalled()
  })
})
