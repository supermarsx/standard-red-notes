import {
  AppDataField,
  ContentType,
  DecryptedPayload,
  DefaultAppDomain,
  FillItemContent,
  type NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardnotes/snjs'
import { NoteType } from '@standardnotes/features'
import { buildForkContent } from './noteFork'

test('forks the current editor body with lineage and access protections but independent review history', () => {
  const root = {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Current note' }] }],
    $: { 'srnReviewEntry:1': { before: ['Deleted text'] }, srnReviewPolicy: { locked: true }, other: 'kept' },
  }
  const content = FillItemContent<NoteContent>({
    title: 'Source',
    text: JSON.stringify({ root }),
    noteType: NoteType.Super,
    spellcheck: false,
    protected: true,
    passcodeProtected: true,
    appData: {
      [DefaultAppDomain]: { [AppDataField.LocalOnly]: true, ['privateHistory' as AppDataField]: 'not copied' },
    },
  })
  const note = new SNNote(
    new DecryptedPayload(
      { uuid: 'source', content_type: ContentType.TYPES.Note, content, ...PayloadTimestampDefaults() },
      PayloadSource.Constructor,
    ),
  )
  const fork = buildForkContent(note, 'Source (fork)')
  expect(fork).toMatchObject({
    title: 'Source (fork)',
    noteType: NoteType.Super,
    spellcheck: false,
    protected: true,
    passcodeProtected: true,
    references: [],
  })
  expect(fork.appData?.[DefaultAppDomain]).toEqual({ srnForkSource: note.uuid, [AppDataField.LocalOnly]: true })
  expect(JSON.parse(fork.text).root).toEqual({ ...root, $: { other: 'kept' } })
  expect(JSON.parse(note.text).root).toEqual(root)
})
