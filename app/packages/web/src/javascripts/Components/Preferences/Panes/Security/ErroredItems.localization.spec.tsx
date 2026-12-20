/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ClientDisplayableError, ContentType } from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import ErroredItems from './ErroredItems'

const created = new Date(2026, 8, 24)
const missingKey = 'key <id>'
const items = [
  {
    uuid: 'local-note-fixture',
    content_type: ContentType.TYPES.Note,
    created_at: created,
    serverUpdatedAt: created,
    payload: { items_key_id: missingKey },
  },
  { uuid: 'local-plugin-fixture', content_type: 'Example|Custom', created_at: created, serverUpdatedAt: created },
]
const downloadEncryptedItem = jest.fn()
const downloadEncryptedItems = jest.fn()
const streamItems = jest.fn()
const deleteItems = jest.fn()
const application = {
  items: { invalidNonVaultedItems: items, invalidItems: items, streamItems },
  archiveService: { downloadEncryptedItem, downloadEncryptedItems },
  mutator: { deleteItems },
  canAttemptDecryptionOfItem: jest.fn(),
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => application }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the same recovery items and uses the new locale for a destructive confirmation', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  streamItems.mockReturnValue(() => undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<ErroredItems />))
    expect(host.textContent).toContain('Unable to decrypt items')
    expect(host.textContent).toContain('Item of type Example|Custom')
    const buttons = Array.from(host.querySelectorAll('button'))
    const exportButton = buttons.find((button) => button.textContent === 'Export')!
    const exportAllButton = buttons.find((button) => button.textContent === 'Export all')!
    expect(exportButton).toBeDefined()
    await act(async () => exportAllButton.click())
    expect(downloadEncryptedItems).toHaveBeenLastCalledWith(items, 'errored-items.txt')

    await act(async () => {
      exportButton.focus()
      await changeLanguage('pt-PT')
    })
    expect(host.textContent).toContain('Não foi possível decifrar itens')
    expect(host.textContent).toContain('Item do tipo Example|Custom')
    expect(host.textContent).toContain(items[1].uuid)
    expect(host.textContent).toContain(new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium' }).format(created))
    expect(document.activeElement).toBe(exportButton)
    expect(streamItems).toHaveBeenCalledTimes(1)

    await act(async () => exportButton.click())
    expect(downloadEncryptedItem).toHaveBeenCalledWith(items[0])
    expect(exportAllButton.textContent).toBe('Exportar todos')
    await act(async () => exportAllButton.click())
    expect(downloadEncryptedItems).toHaveBeenLastCalledWith(items, 'itens-não-decifrados.txt')
    const deleteAll = buttons.find((button) => button.textContent === 'Eliminar todos')!
    await act(async () => deleteAll.click())
    const confirmation = document.querySelector('.sk-modal')
    expect(confirmation?.textContent).toContain('Itens a eliminar: 2. Eliminar definitivamente?')
    expect(confirmation?.querySelector('#button-1')?.textContent?.trim()).toBe('Eliminar')
    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(confirmation)
    expect(confirmation?.textContent).toContain('Items to delete: 2. Delete permanently?')
    await act(async () => confirmation?.querySelector<HTMLButtonElement>('#button-0')?.click())
    expect(deleteItems).not.toHaveBeenCalled()

    const diagnostic = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      application.canAttemptDecryptionOfItem.mockReturnValue(
        new ClientDisplayableError('Untranslated service response'),
      )
    } finally {
      diagnostic.mockRestore()
    }
    const attempt = buttons.find((button) => button.textContent === 'Attempt decryption')!
    await act(async () => attempt.click())
    const failure = document.querySelector('.sk-modal')
    expect(failure?.textContent).toContain(`Could not find key ${missingKey} for this item.`)
    expect(failure?.querySelector('id')).toBeNull()
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(failure)
    expect(failure?.textContent).toContain(`Não foi possível encontrar a chave ${missingKey}`)
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await act(async () => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
