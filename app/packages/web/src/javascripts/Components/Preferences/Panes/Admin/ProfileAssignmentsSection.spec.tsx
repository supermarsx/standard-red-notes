/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { addToast, updateToast } from '@standardrednotes/toast'
import ProfileAssignmentsSection from './ProfileAssignmentsSection'

jest.mock('@standardrednotes/toast', () => ({
  addToast: jest.fn(),
  updateToast: jest.fn(),
  toastStore: { listen: () => () => undefined },
  ToastType: { Error: 'error' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const buttonNamed = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll('button')).find((button) => button.textContent === label)

const fill = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeAll(() => {
  initializeI18n()
  return changeLanguage('en-US')
})

it('displays the translated Full user role and saves its canonical identifier', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const onSave = jest.fn().mockResolvedValue(true)

  try {
    await act(async () => {
      root.render(
        <ProfileAssignmentsSection
          profiles={[{ id: 'main', name: 'Main', provider: 'ollama', enabled: true, keyConfigured: false }]}
          assignments={{ users: {}, roles: {} }}
          busy={false}
          onSave={onSave}
        />,
      )
    })
    await act(async () => buttonNamed(container, 'Add user assignment')?.click())
    const user = container.querySelector<HTMLInputElement>('input[aria-label="User email or UUID"]')!
    const select = Array.from(container.querySelectorAll('select')).find(
      (field) => field.labels?.[0]?.querySelector('span')?.textContent === 'Full user',
    )
    expect(select).toBeDefined()

    await act(async () => {
      fill(user, 'Draft@example.test')
      if (select) {
        select.value = 'main'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      }
      user.focus()
    })
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('input[aria-label="E-mail ou UUID do utilizador"]')).toBe(user)
    expect(user.value).toBe('Draft@example.test')
    expect(document.activeElement).toBe(user)
    expect(select?.labels?.[0]?.querySelector('span')?.textContent).toBe('Utilizador completo')
    expect(select?.value).toBe('main')
    expect(onSave).not.toHaveBeenCalled()
    const save = buttonNamed(container, 'Guardar atribuições')
    expect(save).toBeDefined()
    await act(async () => save?.click())
    expect(onSave).toHaveBeenCalledWith({
      assignments: { users: { 'draft@example.test': 'main' }, roles: { PRO_USER: 'main' } },
    })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('relabels an existing validation message without disclosing any extra profile data or saving', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const onSave = jest.fn()
  jest.mocked(addToast).mockReturnValue('missing-profile')

  try {
    await act(async () =>
      root.render(
        <ProfileAssignmentsSection profiles={[]} assignments={{ users: {}, roles: {} }} busy={false} onSave={onSave} />,
      ),
    )
    await act(async () => buttonNamed(container, 'Add user assignment')?.click())
    const user = container.querySelector<HTMLInputElement>('input[aria-label="User email or UUID"]')!
    await act(async () => fill(user, 'draft@example.test'))
    await act(async () => buttonNamed(container, 'Save assignments')?.click())
    expect(addToast).toHaveBeenCalledWith({ type: 'error', message: 'Choose a profile for “draft@example.test”.' })
    expect(onSave).not.toHaveBeenCalled()

    await act(() => changeLanguage('pt-PT'))
    expect(updateToast).toHaveBeenCalledWith('missing-profile', {
      message: 'Escolha um perfil para «draft@example.test».',
    })
    expect(onSave).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
