/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { observable } from 'mobx'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DeleteAccount from '@/Components/Preferences/Panes/Account/DeleteAccount'
import ConfirmDeleteAccountContainer from './ConfirmDeleteAccountModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the deletion confirmation and presents the result in the current locale after it closes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const accountMenuController = observable({
    deletingAccount: false,
    setDeletingAccount(value: boolean) {
      this.deletingAccount = value
    },
  })
  let settleDeletion!: (result: { error: boolean; message?: string }) => void
  const pending = new Promise((resolve) => (settleDeletion = resolve))
  const deleteAccount = jest.fn().mockReturnValueOnce(pending)
  const alert = jest.fn().mockResolvedValue(undefined)
  const application = {
    hasAccount: () => true,
    accountMenuController,
    user: { deleteAccount },
    alerts: { alert },
  } as never
  const click = (label: string) => {
    const button = [...document.body.querySelectorAll('button')].find((item) => item.textContent === label)!
    return act(async () => button.click())
  }

  try {
    await act(async () => {
      root.render(
        <>
          <DeleteAccount application={application} />
          <ConfirmDeleteAccountContainer application={application} />
        </>,
      )
    })
    await click('Delete my account')
    const dialog = document.body.querySelector('[role="alertdialog"]')!
    const describedBy = dialog.getAttribute('aria-describedby')!
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Delete account?')
    expect(document.getElementById(describedBy)?.textContent).toContain('Permanently delete your account')
    expect(deleteAccount).not.toHaveBeenCalled()
    await act(() => changeLanguage('pt-PT'))
    expect(document.getElementById(describedBy)?.textContent).toContain('Terá de confirmar a palavra-passe')
    await click('Eliminar a minha conta definitivamente')
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull()
    expect(deleteAccount).toHaveBeenCalledWith({ showSuccess: false })

    await act(() => changeLanguage('ru'))
    await act(async () => settleDeletion({ error: true, message: 'Session has read-only access.' }))
    expect(alert).toHaveBeenLastCalledWith(expect.stringContaining('Этот сеанс доступен только для чтения.'))

    deleteAccount.mockResolvedValueOnce({ error: true, canceled: true, message: 'Invalid password.' })
    await click('Удалить мой аккаунт')
    await click('Удалить мою учётную запись навсегда')
    expect(alert).toHaveBeenCalledTimes(1)

    deleteAccount.mockResolvedValueOnce({ error: false })
    await click('Удалить мой аккаунт')
    await click('Удалить мою учётную запись навсегда')
    expect(alert).toHaveBeenLastCalledWith(
      'Сервер принял запрос на удаление. На этом устройстве выполнен выход из аккаунта.',
    )
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
