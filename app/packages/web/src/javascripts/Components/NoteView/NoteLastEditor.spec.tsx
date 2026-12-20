/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CollectionSort, type SNNote } from '@standardrednotes/snjs'
import NoteLastEditor from './NoteLastEditor'
import ListItemMetadata from '../ContentListView/ListItemMetadata'
import { noteChangeAuthorRecord, readNoteChangeAuthor } from './noteChangeAuthor'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('../ApplicationProvider', () => ({
  useApplication: () => ({ sessions: { getUser: () => ({ uuid: 'me' }) }, contacts: { findContact: () => undefined } }),
}))
jest.mock('@/Hooks/useItemVaultInfo', () => ({
  useItemVaultInfo: () => ({ lastEditedByContact: { name: 'Sync saver' } }),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('shows the editor beside the modification time, including self-edits, unknown authors and revision guards', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div'),
    root = createRoot(container)
  const createNote = (author: { userUuid: string; name?: string } | null): SNNote => {
    const record = noteChangeAuthorRecord(author, 'Title', 'Body')
    return {
      title: 'Title',
      text: 'Body',
      uuid: 'note',
      shared_vault_uuid: 'shared',
      last_edited_by_uuid: 'saver',
      userModifiedDate: new Date(record.at),
      getAppDomainValue: () => record,
    } as unknown as SNNote
  }
  const render = (note: SNNote) =>
    act(() =>
      root.render(
        <ListItemMetadata
          item={{ protected: false, updatedAtString: 'a moment ago' }}
          hideDate={false}
          sortBy={CollectionSort.UpdatedAt}
          lastEditor={<NoteLastEditor note={note} />}
        />,
      ),
    )
  const peer = createNote({ userUuid: 'bob', name: 'Bob' })
  render(peer)
  expect(container.textContent).toContain('Modified a moment ago · by Bob')
  render(createNote({ userUuid: 'me' }))
  expect(container.textContent).toContain('by You')
  render(createNote(null))
  expect(container.textContent).toContain('by Unknown collaborator')
  render({ ...peer, shared_vault_uuid: undefined } as SNNote)
  expect(container.querySelector('[data-note-last-editor]')).toBeNull()
  expect(readNoteChangeAuthor({ ...peer, text: 'Changed body' } as SNNote)).toBeUndefined()
  expect(
    readNoteChangeAuthor({ ...peer, userModifiedDate: new Date(peer.userModifiedDate.getTime() + 60_000) } as SNNote),
  ).toBeUndefined()
  act(() => root.unmount())
})
