/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import ClearSessionDataView from './ClearSessionDataView'
import ProfilePicture from './ProfilePicture'
import Sync from './Sync'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
  act(() => root.unmount())
  host.remove()
})

it('relabels an existing avatar validation error and the clear workspace action', async () => {
  const setSigningOut = jest.fn()
  const setValue = jest.fn()
  const application = {
    sessions: { getUser: () => ({ email: 'ada.lovelace@example.com' }) },
    getValue: () => undefined,
    setValue,
    accountMenuController: { setSigningOut },
  } as never
  jest.mocked(useApplication).mockReturnValue(application)
  await act(async () => {
    root.render(
      <>
        <ProfilePicture application={application} />
        <ClearSessionDataView />
      </>,
    )
  })
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { value: [new File(['test'], 'document.pdf', { type: 'application/pdf' })] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  expect(host.textContent).toContain('Choose a PNG, JPEG, WebP or GIF image.')
  expect(setValue).not.toHaveBeenCalled()

  await act(() => changeLanguage('pt-PT'))
  expect(host.querySelector('[aria-label="Iniciais do perfil"]')?.textContent).toBe('AL')
  expect(host.textContent).toContain('Escolha uma imagem PNG, JPEG, WebP ou GIF.')
  const clear = Array.from(host.querySelectorAll('button')).find(
    (button) => button.textContent === 'Limpar espaço de trabalho',
  )!
  act(() => clear.click())
  expect(setSigningOut).toHaveBeenCalledWith(true)
})

it('uses the active language for a pending sync, its failure and the last successful date', async () => {
  const date = new Date(2026, 8, 24, 17, 26, 22)
  const getLastSyncDate = jest.fn<Date | undefined, []>().mockReturnValue(undefined)
  let settleSync!: (result: { error: boolean }) => void
  const sync = jest
    .fn()
    .mockReturnValueOnce(new Promise((resolve) => (settleSync = resolve)))
    .mockResolvedValue(undefined)
  const application = { sync: { sync, getLastSyncDate } } as never
  await act(async () => root.render(<Sync application={application} />))
  expect(host.textContent).toContain('No sync yet this session')

  const syncButton = host.querySelector('button')!
  act(() => syncButton.click())
  expect(syncButton.disabled).toBe(true)
  await act(() => changeLanguage('pt-PT'))
  expect(syncButton.textContent).toBe('A sincronizar…')
  await act(async () => settleSync({ error: true }))
  const dialog = document.querySelector('.sk-modal')
  expect(dialog?.querySelector('[data-alert-message]')?.textContent).toBe(
    'A sincronização falhou. Verifique a ligação e tente novamente.',
  )
  act(() => dialog?.querySelector<HTMLButtonElement>('#button-0')?.click())
  expect(syncButton.disabled).toBe(false)

  getLastSyncDate.mockReturnValue(date)
  await act(async () => syncButton.click())
  const formattedDate = (locale: string) => date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' })
  expect(host.textContent).toContain(formattedDate('pt-PT'))
  await act(() => changeLanguage('ru'))
  expect(host.textContent).toContain(formattedDate('ru'))
  expect(sync).toHaveBeenCalledTimes(2)
})
