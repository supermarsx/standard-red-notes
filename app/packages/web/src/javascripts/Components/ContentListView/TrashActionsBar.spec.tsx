/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import TrashActionsBar from './TrashActionsBar'
jest.mock('@standardnotes/snjs', () => ({ isNote: (item: { content_type: string }) => item.content_type === 'Note' }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLDivElement, root: Root
beforeAll(() => {
  initializeI18n()
})
beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
const fixture = () => {
  const note = { uuid: 'trash', content_type: 'Note', trashed: true, protected: false, locked: false }
  return {
    note,
    application: {
      itemListController: {
        items: [note, { uuid: 'live', content_type: 'Note', trashed: false }],
        selectUuids: jest.fn(async () => undefined),
      },
      notesController: {
        selectedNotes: [note],
        setTrashSelectedNotes: jest.fn(async () => undefined),
        deleteNotesPermanently: jest.fn(async () => undefined),
        emptyTrash: jest.fn(async () => undefined),
      },
      items: { trashedItems: [note] },
      vaults: { getItemVault: () => undefined },
      vaultUsers: { isCurrentUserReadonlyVaultMember: () => false },
      isAuthorizedToRenderItem: () => true,
    },
  }
}
const click = async (label: string) => {
  await act(async () => {
    ;[...container.querySelectorAll('button')].find((button) => button.textContent === label)!.click()
    await Promise.resolve()
  })
}
it('selects only displayed trashed notes and uses the existing confirmed permanent-delete and empty-trash paths', async () => {
  const { application } = fixture()
  await act(async () => root.render(createElement(TrashActionsBar, { application: application as never })))
  await click('Select all')
  expect(application.itemListController.selectUuids).toHaveBeenCalledWith(['trash'], true)
  await click('Delete selected permanently')
  expect(application.notesController.deleteNotesPermanently).toHaveBeenCalledTimes(1)
  await click('Empty Trash')
  expect(application.notesController.emptyTrash).toHaveBeenCalledTimes(1)
})
it('prevents destructive actions for locked or inaccessible trash', async () => {
  const { application, note } = fixture()
  note.locked = true
  await act(async () => root.render(createElement(TrashActionsBar, { application: application as never })))
  expect(
    [...container.querySelectorAll('button')].find((button) => button.textContent === 'Empty Trash')!.disabled,
  ).toBe(true)
  expect(
    [...container.querySelectorAll('button')].find((button) => button.textContent === 'Delete selected permanently')!
      .disabled,
  ).toBe(true)
})

it('keeps an in-progress action and its error across live language switches', async () => {
  const { application } = fixture()
  let failEmptyTrash: (reason: Error) => void = () => undefined
  const emptying = new Promise<undefined>((_resolve, reject) => {
    failEmptyTrash = reject
  })
  application.notesController.emptyTrash.mockImplementationOnce(() => emptying)
  await act(async () => root.render(createElement(TrashActionsBar, { application: application as never })))
  const empty = Array.from(container.querySelectorAll('button')).find(
    ({ textContent }) => textContent === 'Empty Trash',
  )
  await click('Empty Trash')
  expect(empty?.disabled).toBe(true)

  await act(async () => {
    await changeLanguage('en-GB')
  })
  expect(empty?.textContent).toBe('Empty Bin')
  expect(empty?.disabled).toBe(true)

  await act(async () => {
    failEmptyTrash(new Error('Could not remove file'))
  })
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('still in the Bin')
  expect(empty?.disabled).toBe(false)

  await act(async () => {
    await changeLanguage('pt-PT')
  })
  expect(container.querySelector('[aria-label="Ações do lixo"]')).not.toBeNull()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('continuam no lixo')
  expect(empty?.textContent).toBe('Esvaziar o lixo')
  expect(application.notesController.emptyTrash).toHaveBeenCalledTimes(1)
  expect(application.notesController.selectedNotes.map(({ uuid }) => uuid)).toEqual(['trash'])
})
