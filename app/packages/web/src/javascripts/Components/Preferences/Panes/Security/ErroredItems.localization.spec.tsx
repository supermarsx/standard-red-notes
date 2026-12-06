/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ButtonType, ContentType } from '@standardnotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ErroredItems from './ErroredItems'

const created = new Date(2026, 8, 24)
const items = [
  { uuid: 'local-note-fixture', content_type: ContentType.TYPES.Note, created_at: created, serverUpdatedAt: created },
  { uuid: 'local-plugin-fixture', content_type: 'Example|Custom', created_at: created, serverUpdatedAt: created },
]
const confirm = jest.fn()
const downloadEncryptedItem = jest.fn()
const streamItems = jest.fn()
const deleteItems = jest.fn()
const application = {
  items: { invalidNonVaultedItems: items, invalidItems: items, streamItems },
  archiveService: { downloadEncryptedItem },
  alerts: { confirm },
  mutator: { deleteItems },
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => application }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the same recovery items and uses the new locale for a destructive confirmation', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  streamItems.mockReturnValue(() => undefined)
  confirm.mockResolvedValue(false)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<ErroredItems />))
    expect(host.textContent).toContain('Unable to decrypt items')
    expect(host.textContent).toContain('Item of type Example|Custom')
    const buttons = Array.from(host.querySelectorAll('button'))
    const exportButton = buttons.find((button) => button.textContent === 'Export')!
    expect(exportButton).toBeDefined()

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
    const deleteAll = buttons.find((button) => button.textContent === 'Eliminar todos')!
    await act(async () => deleteAll.click())
    expect(confirm).toHaveBeenCalledWith(
      'Itens a eliminar: 2. Eliminar definitivamente?',
      undefined,
      'Eliminar',
      ButtonType.Danger,
    )
    expect(deleteItems).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
