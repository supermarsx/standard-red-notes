/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { SNNote } from '@standardnotes/snjs'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import NoteConflictResolutionView from './NoteConflictResolutionView'

const mockApplication = {
  componentManager: { editorForNote: () => ({ fileType: 'txt' }) },
  mutator: { changeItem: jest.fn(), changeItems: jest.fn(), deleteItem: jest.fn() },
  itemListController: { selectItem: jest.fn() },
  sync: { sync: jest.fn() },
}

jest.mock('../../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@standardnotes/styles', () => jest.requireActual('@standardnotes/styles/src/Alert/Alert'))
jest.mock('@/Hooks/useMediaQuery', () => ({
  ...jest.requireActual('@/Hooks/useMediaQuery'),
  useMediaQuery: () => false,
}))
jest.mock('../../Popover/Popover', () => () => null)
jest.mock('../ReadonlyNoteContent', () => ({ ReadonlyNoteContent: () => null }))
jest.mock('../NoteLastEditor', () => ({ __esModule: true, default: () => null }))
jest.mock('./DiffView', () => ({ DiffView: () => null }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retranslates the open keep-versions confirmation and only trashes the unselected version', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  mockApplication.mutator.changeItem.mockResolvedValue(undefined)
  const original = {
    uuid: 'original',
    text: 'one two',
    userModifiedDate: new Date(0),
    created_at: new Date(0),
  } as SNNote
  const copy = { ...original, uuid: 'copy', text: 'one two three', conflictOf: original.uuid } as SNNote
  const close = jest.fn()
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)

  try {
    await act(() =>
      root.render(<NoteConflictResolutionView currentNote={original} conflictedNotes={[copy]} onClose={close} />),
    )
    const version = host.querySelector('button[data-selected]')!
    const versionStats = () => Array.from(version.querySelectorAll('span'), (element) => element.textContent)
    expect(versionStats()).toContain('7')
    await act(() => changeLanguage('ar'))
    expect(versionStats()).toContain(new Intl.NumberFormat('ar').format(7))
    await act(() => changeLanguage('en-US'))
    const keep = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Keep selected and move others to trash',
    )!
    await act(() => keep.click())
    const dialog = document.querySelector('.sk-modal')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain('The other versions will move to the trash.')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('As restantes serão movidas para o lixo.')
    expect(confirm.textContent?.trim()).toBe('Confirmar')
    expect(mockApplication.mutator.changeItem).not.toHaveBeenCalled()
    await act(async () => confirm.click())
    expect(mockApplication.mutator.changeItem).toHaveBeenCalledTimes(1)
    expect(mockApplication.mutator.changeItem).toHaveBeenCalledWith(copy, expect.any(Function))
    expect(mockApplication.mutator.changeItems).toHaveBeenCalledWith([original], expect.any(Function))
    expect(mockApplication.mutator.deleteItem).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
