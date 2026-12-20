/** @jest-environment jsdom */
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import type { DeleteFileFailure } from '@standardrednotes/services'
import { LocalizedWebAlertService } from './LocalizedWebAlertService'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

const service = new LocalizedWebAlertService()

function openDialog() {
  const dialog = document.querySelector<HTMLElement>('.sk-modal')
  if (!dialog) {
    throw new Error('Expected an open alert dialog')
  }
  return dialog
}

function button(dialog: HTMLElement, index: number) {
  return dialog.querySelector<HTMLButtonElement>(`#button-${index}`)!
}

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
})

afterEach(async () => {
  const dialog = document.querySelector<HTMLElement>('.sk-modal')
  const dismiss = dialog?.querySelector<HTMLButtonElement>('#close-button, #button-0')
  dismiss?.click()
  await changeLanguage('en-US')
})

it('updates an open sign-out confirmation and still cancels when asked', async () => {
  const decision = service.confirmUnsyncedSignOut(2)
  const dialog = openDialog()
  const cancel = button(dialog, 0)
  const confirm = button(dialog, 1)
  expect(dialog.textContent).toContain('Unsynced items: 2.')
  expect(confirm.textContent?.trim()).toBe('Sign out')
  expect(document.activeElement).toBe(cancel)

  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Itens por sincronizar: 2.')
  expect(confirm.textContent?.trim()).toBe('Terminar sessão')
  expect(cancel.textContent?.trim()).toBe('Cancelar')
  expect(document.activeElement).toBe(cancel)

  await changeLanguage('ru')
  expect(dialog.textContent).toContain('Несинхронизированные элементы: 2.')
  expect(confirm.textContent?.trim()).toBe('Выйти')
  cancel.click()
  await expect(decision).resolves.toBe(false)
})

it('updates a session revocation notice and a storage decryption alert', async () => {
  const sessionNotice = service.notifySessionRevoked()
  const dialog = openDialog()
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain(
    'A sua sessão foi revogada e todos os dados locais foram removidos deste dispositivo.',
  )
  button(dialog, 0).click()
  await sessionNotice

  const storageNotice = service.notifyStorageDecryptionFailed()
  const storageDialog = openDialog()
  await changeLanguage('ru')
  expect(openDialog()).toBe(storageDialog)
  expect(storageDialog.textContent).toContain('Ошибка хранилища')
  expect(storageDialog.textContent).toContain('help@standardnotes.com')
  button(storageDialog, 0).click()
  await storageNotice
})

it('relabels extension prompts and keeps a pending deletion cancellable', async () => {
  const deletion = service.confirmComponentDeletion(3)
  const dialog = openDialog()
  expect(dialog.textContent).toContain('Delete the selected items (3)?')
  await changeLanguage('fr')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Supprimer les éléments sélectionnés (3) ?')
  button(dialog, 0).click()
  await expect(deletion).resolves.toBe(false)

  const failure = service.notifyComponentIssue({ kind: 'missing', identifier: '<b>my-extension</b>' })
  const errorDialog = openDialog()
  expect(errorDialog.textContent).toContain('Impossible de trouver l’extension <b>my-extension</b>.')
  expect(errorDialog.querySelector('[data-alert-message] b')).toBeNull()
  button(errorDialog, 0).click()
  await failure

  const confirmation = service.confirmEditorChange()
  const editorDialog = openDialog()
  await changeLanguage('en-US')
  expect(openDialog()).toBe(editorDialog)
  expect(editorDialog.textContent).toContain('Changing the note type may change some formatting.')
  expect(button(editorDialog, 1).textContent?.trim()).toBe('Yes, change it')
  button(editorDialog, 1).click()
  await expect(confirmation).resolves.toBe(true)
})

it('preserves the locked-note count and editing status through a language change', async () => {
  const notice = service.notifyComponentIssue({ kind: 'lockedItems', count: 2, allNotes: true })
  const dialog = openDialog()
  expect(dialog.textContent).toContain('Editing is disabled for these notes (2).')
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Edição desativada')
  expect(dialog.textContent).toContain('nestas notas (2).')
  button(dialog, 0).click()
  await notice
})

it('updates shared-service notices and treats filenames and server details as text', async () => {
  const linkFailure = service.notifyOperationFailure('crossVaultLink')
  const linkDialog = openDialog()
  expect(linkDialog.textContent).toContain('different vaults')
  await changeLanguage('fr')
  expect(openDialog()).toBe(linkDialog)
  expect(linkDialog.textContent).toContain('des coffres différents')
  button(linkDialog, 0).click()
  await linkFailure

  const cleanup = service.notifyFileCleanupPending('<b>notes</b>.pdf', '<i>offline</i>')
  const cleanupDialog = openDialog()
  expect(cleanupDialog.textContent).toContain('Le fichier « <b>notes</b>.pdf »')
  expect(cleanupDialog.textContent).toContain('<i>offline</i>')
  expect(cleanupDialog.querySelector('[data-alert-message] b, [data-alert-message] i')).toBeNull()
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(cleanupDialog)
  expect(cleanupDialog.textContent).toContain('próxima sincronização')
  button(cleanupDialog, 0).click()
  await cleanup

  const revision = service.notifyOperationFailure('revisionMissingMetadata')
  const revisionDialog = openDialog()
  expect(revisionDialog.textContent).toContain('help@standardnotes.com')
  expect(revisionDialog.textContent).toContain('metadados')
  button(revisionDialog, 0).click()
  await revision
})

it.each([
  ['linkedItems', 'Move the linked items', 'Mova os itens associados'],
  ['subtags', 'Some subtags are in other vaults', 'Algumas subetiquetas estão noutros cofres'],
] as const)('updates an open vault-move alert for %s', async (failure, english, portuguese) => {
  const notice = service.notifyVaultMoveFailure(failure)
  const dialog = openDialog()
  expect(dialog.textContent).toContain('Cannot move item to vault')
  expect(dialog.textContent).toContain(english)

  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Não é possível mover o item para o cofre')
  expect(dialog.textContent).toContain(portuguese)
  button(dialog, 0).click()
  await notice
})

it('updates an open key-recovery passcode alert and its outcome', async () => {
  const required = service.notifyKeyRecovery('passcodeRequired')
  const dialog = openDialog()
  expect(dialog.textContent).toContain('Enter your app passcode to save your new credentials.')
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Código necessário')
  expect(dialog.textContent).toContain('Introduza o código da aplicação para guardar as novas credenciais.')
  button(dialog, 0).click()
  await required

  const recovered = service.notifyKeyRecovery('keyRecovered')
  const recoveredDialog = openDialog()
  expect(recoveredDialog.textContent).toContain('A sua chave foi recuperada.')
  button(recoveredDialog, 0).click()
  await recovered
})

it('relocalizes session-restored and incorrect two-factor-code alerts while open', async () => {
  const restored = service.notifySessionRestored()
  const restoredDialog = openDialog()
  expect(restoredDialog.textContent).toContain('Your session has been restored.')
  await changeLanguage('fr')
  expect(openDialog()).toBe(restoredDialog)
  expect(restoredDialog.textContent).toContain('Votre session a été rétablie.')
  button(restoredDialog, 0).click()
  await restored

  const rejected = service.notifyIncorrectMfa()
  const rejectedDialog = openDialog()
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(rejectedDialog)
  expect(rejectedDialog.textContent).toContain('O código de autenticação de dois fatores está incorreto.')
  button(rejectedDialog, 0).click()
  await rejected
})

it('localizes a known email delivery failure and safely displays unfamiliar server details', async () => {
  const unavailable = service.notifyMagicLinkDeliveryFailed(
    'Email delivery is not configured. Magic-link sign-in is unavailable.',
  )
  const dialog = openDialog()
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Não é possível iniciar sessão por e-mail porque o envio de e-mails')
  button(dialog, 0).click()
  await unavailable

  const other = service.notifyMagicLinkDeliveryFailed('<strong>Mail provider unavailable</strong>')
  const otherDialog = openDialog()
  expect(otherDialog.textContent).toContain('Não foi possível enviar o código de verificação por e-mail.')
  expect(otherDialog.textContent).toContain('<strong>Mail provider unavailable</strong>')
  expect(otherDialog.querySelector('[data-alert-message] strong')).toBeNull()
  button(otherDialog, 0).click()
  await other
})

it('updates the protection progress dialog and the subsequent encryption outcome', async () => {
  await changeLanguage('pt-PT')
  const dismiss = service.showProtectionProgress('upgradeLocalEncryption')
  const dialog = openDialog()
  expect(dialog.textContent).toContain('A atualizar a encriptação local…')
  expect(dialog.textContent).toContain('Mantenha a aplicação aberta até o processo terminar.')
  const close = dialog.querySelector<HTMLButtonElement>('#close-button')!
  expect(close.getAttribute('aria-label')).toBe('Fechar')

  await changeLanguage('ru')
  expect(openDialog()).toBe(dialog)
  expect(dialog.textContent).toContain('Не закрывайте приложение до завершения операции.')
  expect(close.getAttribute('aria-label')).toBe('Закрыть')
  expect(button(dialog, 0)).toBeNull()
  dismiss()
  expect(document.querySelector('.sk-modal')).toBeNull()

  const notice = service.notifyEncryptionUpgradeOutcome('failed')
  const outcome = openDialog()
  await changeLanguage('pt-PT')
  expect(openDialog()).toBe(outcome)
  expect(outcome.textContent).toContain('Não foi possível atualizar a encriptação. Tente novamente.')
  button(outcome, 0).click()
  await notice

  const upgraded = service.notifyEncryptionUpgradeOutcome('accountUpgraded')
  const upgradeNotice = openDialog()
  await changeLanguage('ru')
  expect(upgradeNotice.textContent).toContain('На других устройствах')
  button(upgradeNotice, 0).click()
  await upgraded
})

it('localizes a delete failure and offers a dangerous confirmation only for removable entries', async () => {
  await changeLanguage('pt-PT')
  const failure: DeleteFileFailure = {
    kind: 'forbidden',
    serverMessage: 'Read-only storage',
    title: 'Unable to Delete',
    text: 'The server refused to delete this file.',
    offerLocalRemoval: false,
  }
  const rejected = service.presentFileDeletionFailure(failure)
  const warning = openDialog()
  expect(warning.textContent).toContain(
    'O servidor rejeitou o pedido para eliminar este ficheiro. O ficheiro não foi eliminado. Resposta do servidor «Read-only storage»',
  )
  expect(button(warning, 1)).toBeNull()
  button(warning, 0).click()
  await expect(rejected).resolves.toBe(false)

  const noServerDetail = service.presentFileDeletionFailure({ ...failure, serverMessage: '' })
  const warningWithoutDetail = openDialog()
  expect(warningWithoutDetail.querySelector('[data-alert-message]')?.textContent).toBe(
    'O servidor rejeitou o pedido para eliminar este ficheiro. O ficheiro não foi eliminado.',
  )
  button(warningWithoutDetail, 0).click()
  await expect(noServerDetail).resolves.toBe(false)

  const removal = service.presentFileDeletionFailure({ ...failure, kind: 'not-found', offerLocalRemoval: true })
  const prompt = openDialog()
  const confirm = button(prompt, 1)
  expect(confirm.classList.contains('bg-danger')).toBe(true)
  await changeLanguage('es')
  expect(openDialog()).toBe(prompt)
  expect(prompt.textContent).toContain(
    'El servidor no tiene una copia guardada de este archivo. ¿Quitar la entrada del archivo de tu cuenta?',
  )
  expect(confirm.textContent?.trim()).toBe('Quitar de la cuenta')
  button(prompt, 0).click()
  await expect(removal).resolves.toBe(false)
})
