import { NativeFeatureIdentifier, NoteType } from '@standardnotes/features'
import { ContentType, NoteContent, SNNote } from '@standardnotes/snjs'
import type { WebApplication } from './WebApplication'

const seededKey = 'welcome-notes-v1'
const scratchId = '7aff18e3-5dc4-4768-acf1-6723b490c17a'
const welcomeId = '0237d0a9-ac49-4bbf-95bf-aa37b773fff7'

const paragraph = (text: string, bold = false) => ({
  type: 'paragraph',
  version: 1,
  direction: null,
  format: '',
  indent: 0,
  children: [{ type: 'text', version: 1, text, format: bold ? 1 : 0, mode: 'normal', style: '', detail: 0 }],
})
const welcome = JSON.stringify({
  root: {
    type: 'root',
    version: 1,
    direction: null,
    format: '',
    indent: 0,
    children: [
      paragraph('Your browser is your workspace', true),
      paragraph(
        'Edit this note, create another with the + button, or use search to find a phrase. Your changes stay in this browser and survive a reload.',
      ),
      paragraph('Try the Red Note editor', true),
      paragraph(
        'Select a few words and change their formatting. On a new line, type / to insert a checklist, table, or heading.',
      ),
      paragraph('The Scratchpad is a plain-text note. Open it from the note list to try both editors.'),
    ],
  },
})

export async function seedStaticDemoNotes(app: WebApplication): Promise<void> {
  const seed = async () => {
    if (localStorage.getItem(seededKey)) {
      return
    }
    // Stable IDs also prevent duplicate samples in browsers without Web Locks.
    for (const [uuid, content] of [
      [scratchId, { title: 'Scratchpad', text: 'A small idea to try today:\n', noteType: NoteType.Plain }],
      [
        welcomeId,
        {
          title: 'Welcome to Standard Red Notes',
          text: welcome,
          noteType: NoteType.Super,
          editorIdentifier: NativeFeatureIdentifier.TYPES.SuperEditor,
        },
      ],
    ] as const) {
      if (app.items.findItem(uuid)) {
        continue
      }
      const note = app.items.createTemplateItem<NoteContent, SNNote>(
        ContentType.TYPES.Note,
        { ...content, references: [] },
        { uuid },
      )
      await app.mutator.insertItem(note)
    }
    // Guest sync persists the items to IndexedDB. Only mark first run complete after that succeeds.
    await app.sync.sync()
    localStorage.setItem(seededKey, '1')
    if (!app.itemListController.hasExplicitSelectionIntent) {
      await app.itemListController.selectItem(welcomeId, true)
    }
  }
  if (navigator.locks) {
    await navigator.locks.request('pages-demo-standard-red-notes:first-run', seed)
  } else {
    await seed()
  }
}
