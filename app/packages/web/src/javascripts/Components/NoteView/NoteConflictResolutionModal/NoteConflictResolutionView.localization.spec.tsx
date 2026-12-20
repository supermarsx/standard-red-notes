/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ContentType,
  DecryptedPayload,
  FillItemContent,
  type NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  createLitePayloadFromDecrypted,
  SNNote,
} from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import NoteConflictResolutionView from './NoteConflictResolutionView'

const mockApplication = {
  items: { findItem: jest.fn() },
  isAuthorizedToRenderItem: () => true,
  componentManager: { editorForNote: () => ({ fileType: 'txt' }) },
  mutator: { emitItemFromPayload: jest.fn(), changeItem: jest.fn(), changeItems: jest.fn(), deleteItem: jest.fn() },
  itemListController: { selectItem: jest.fn() },
  sync: { sync: jest.fn(), getFullContentPayload: jest.fn() },
}

jest.mock('../../ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))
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
it.each([true, false])(
  'loads a projected conflict before displaying counts or permitting resolution (readable %s)',
  async (readable) => {
    initializeI18n()
    await changeLanguage('en-US')
    const note = (uuid: string, text: string, conflict_of?: string) =>
      new SNNote(
        new DecryptedPayload<NoteContent>(
          {
            uuid,
            content_type: ContentType.TYPES.Note,
            content: FillItemContent<NoteContent>({ title: 'T', text, conflict_of }),
            ...PayloadTimestampDefaults(),
          },
          PayloadSource.Constructor,
        ),
      )
    const original = note('original', 'Visible')
    const copy = note('copy', 'Stored on disk', 'original')
    const blank = note('blank', '', 'original')
    const lite = new SNNote(createLitePayloadFromDecrypted(copy.payload))
    const live = new Map([original, lite, blank].map((item) => [item.uuid, item]))
    mockApplication.items.findItem.mockImplementation((id) => live.get(id))
    mockApplication.sync.getFullContentPayload.mockResolvedValue(readable ? copy.payload : undefined)
    mockApplication.mutator.emitItemFromPayload.mockImplementation(() => live.set(copy.uuid, copy))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    try {
      await act(async () =>
        root.render(
          <NoteConflictResolutionView currentNote={original} conflictedNotes={[lite, blank]} onClose={jest.fn()} />,
        ),
      )
      expect(mockApplication.sync.getFullContentPayload).toHaveBeenCalledWith('copy')
      const rows = host.querySelectorAll('button[data-selected]')
      if (readable) {
        expect(rows).toHaveLength(3)
        expect(rows[1].textContent).toContain(String(copy.text.length))
        expect(rows[2].textContent).toContain('0')
      } else {
        expect(rows).toHaveLength(0)
        expect(host.textContent).not.toContain('Keep selected')
        expect(host.querySelector('[role=status]')).not.toBeNull()
      }
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  },
)
