/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { observable } from 'mobx'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { accountProfile } from '@/Internationalization/Resources/en/accountProfile'
import AccountProfile from './AccountProfile'
import User from '@/Components/AccountMenu/User'

jest.mock('@standardrednotes/snjs', () => ({
  PrefKey: { AccountProfile: 'accountProfile' },
  PrefDefaults: { accountProfile: {} },
  ApplicationEvent: { PreferencesChanged: 'preferences-changed' },
}))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type TestProfile = { displayName?: string; organization?: string; bio?: string }
let container: HTMLDivElement
let root: Root

function fixture() {
  const observers = new Set<() => Promise<void>>()
  const account = observable.box({ uuid: 'first', email: 'account@example.com' })
  const profiles: Record<string, TestProfile> = {}
  const app = {
    accountMenuController: { server: 'Notes' },
    syncStatusController: { errorMessage: undefined as string | undefined },
    sessions: { getUser: () => account.get() },
    getPreference: (_key: string, fallback?: TestProfile) => profiles[account.get().uuid] ?? fallback,
    addEventObserver: (listener: () => Promise<void>) => {
      observers.add(listener)
      return () => observers.delete(listener)
    },
    setPreference: jest.fn(async (_key: string, value: TestProfile) => {
      profiles[account.get().uuid] = value
      await Promise.all([...observers].map((listener) => listener()))
    }),
    httpOnlyJsonRequest: jest.fn(),
  }
  jest.mocked(useApplication).mockReturnValue(app as never)
  return { app, account, profiles }
}

const field = (selector: 'input' | 'textarea', index = 0) => container.querySelectorAll(selector)[index]!
const edit = async (target: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), 'value')?.set
    setter!.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = () =>
  container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

beforeEach(async () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  initializeI18n()
  await changeLanguage('en-US')
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

it('provides every profile translation in each selectable locale', async () => {
  const i18n = initializeI18n()
  for (const language of SUPPORTED_LOCALE_CODES) {
    await changeLanguage(language)
    for (const key of Object.keys(accountProfile)) {
      expect(i18n.getResource(language, 'settings', key)).toEqual(expect.any(String))
    }
  }
})

it('saves private account details, shows the name in the account menu and clears the fields', async () => {
  const { app } = fixture()
  const render = () => (
    <>
      <AccountProfile application={app as never} />
      <User />
    </>
  )
  await act(async () => root.render(render()))
  await edit(field('input'), '  Ada 🌿  ')
  await edit(field('input', 1), 'My organisation')
  await edit(field('textarea'), 'My private bio')
  await act(async () => submit())
  expect(app.setPreference).toHaveBeenLastCalledWith('accountProfile', {
    displayName: 'Ada 🌿',
    organization: 'My organisation',
    bio: 'My private bio',
  })
  expect(container.querySelector('.sk-h1')?.textContent).toBe('Ada 🌿')
  expect(container.querySelector('.sk-subtitle')?.textContent).toBe('account@example.com')
  expect(container.querySelector('[role="status"]')?.textContent).toBe('Profile saved.')
  expect(app.httpOnlyJsonRequest).not.toHaveBeenCalled()

  await act(async () => root.render(null))
  await act(async () => root.render(render()))
  expect(field('input').value).toBe('Ada 🌿')
  expect(field('input', 1).value).toBe('My organisation')
  expect(field('textarea').value).toBe('My private bio')
  await edit(field('input'), '')
  await edit(field('input', 1), ' ')
  await edit(field('textarea'), '')
  await act(async () => submit())
  expect(app.setPreference).toHaveBeenLastCalledWith('accountProfile', {})
  expect(container.querySelector('.sk-h1')?.textContent).toBe('account@example.com')
})

it('preserves the edit and translates a failed save without reporting false success', async () => {
  const { app } = fixture()
  app.setPreference.mockResolvedValueOnce(undefined)
  await act(async () => root.render(<AccountProfile application={app as never} />))
  await edit(field('input'), 'An unsaved name')
  await act(async () => submit())
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Could not save your profile. Try again.')
  await act(async () => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Nome a apresentar')
  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    'Não foi possível guardar o perfil. Tenta novamente.',
  )
  expect(field('input').value).toBe('An unsaved name')
})

it('retranslates an account sync warning and preserves the exact diagnostic in Details', async () => {
  const { app } = fixture()
  app.syncStatusController.errorMessage = 'Transport error $&'
  await act(async () => root.render(<User />))

  const notice = container.querySelector('.sk-notification')!
  const message = notice.querySelector('div.sk-notification-text')!
  const details = notice.querySelector('details')!
  expect(message.textContent).toBe('We couldn’t sync your account. Try again shortly.')
  expect(details.open).toBe(false)
  expect(details.querySelector('pre')?.textContent).toBe('Transport error $&')
  details.open = true

  await act(() => changeLanguage('ja'))
  expect(notice.querySelector('.sk-notification-title')?.textContent).toBe('同期できません')
  expect(message.textContent).toBe('アカウントを同期できませんでした。しばらくしてからもう一度お試しください。')
  expect(details.querySelector('summary')?.textContent).toBe('詳細')
  expect(details.querySelector('pre')?.textContent).toBe('Transport error $&')
  expect(details.open).toBe(true)
})

it('does not surface an old save result or draft after switching accounts', async () => {
  const { app, account, profiles } = fixture()
  profiles.second = { displayName: 'Second account' }
  let finishSave!: () => void
  app.setPreference.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishSave = resolve
      }),
  )
  await act(async () => root.render(<AccountProfile application={app as never} />))
  await edit(field('input'), 'First account edits')
  await act(async () => {
    submit()
  })
  await act(async () => {
    account.set({ uuid: 'second', email: 'second@example.com' })
  })
  expect(field('input').value).toBe('Second account')
  await act(async () => finishSave())
  expect(field('input').value).toBe('Second account')
  expect(container.querySelector('[role="status"], [role="alert"]')).toBeNull()
})
