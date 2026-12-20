import { NativeFeatureIdentifier, NoteType } from '@standardrednotes/features'
import { ContentType, NoteContent, SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from './WebApplication'
import i18n from '@/Internationalization/i18n'
import { loadLocaleTranslations } from '@/Internationalization/loadLocaleTranslations'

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

/**
 * The sample notes are written once, in the interface language of the first
 * visit. From then on they are the visitor's own editable notes, so they are not
 * rewritten when the language changes, the same as any note the visitor writes.
 */
export const staticDemoNoteContents = () => {
  const welcome = JSON.stringify({
    root: {
      type: 'root',
      version: 1,
      direction: null,
      format: '',
      indent: 0,
      children: [
        paragraph(i18n.t('settings:staticDemoWelcomeHeading'), true),
        paragraph(i18n.t('settings:staticDemoWelcomeIntro')),
        paragraph(i18n.t('settings:staticDemoEditorHeading'), true),
        paragraph(i18n.t('settings:staticDemoEditorIntro')),
        paragraph(i18n.t('settings:staticDemoScratchpadHint')),
      ],
    },
  })
  return [
    [
      scratchId,
      {
        title: i18n.t('settings:staticDemoScratchpadTitle'),
        text: `${i18n.t('settings:staticDemoScratchpadText')}\n`,
        noteType: NoteType.Plain,
      },
    ],
    [
      welcomeId,
      {
        title: i18n.t('settings:staticDemoWelcomeTitle'),
        text: welcome,
        noteType: NoteType.Super,
        editorIdentifier: NativeFeatureIdentifier.TYPES.SuperEditor,
      },
    ],
  ] as const
}

export async function seedStaticDemoNotes(app: WebApplication): Promise<void> {
  const seed = async () => {
    if (localStorage.getItem(seededKey)) {
      return
    }
    // A first visit can arrive before the language's catalog has downloaded.
    await loadLocaleTranslations(i18n, i18n.language).catch(() => false)
    // Stable IDs also prevent duplicate samples in browsers without Web Locks.
    for (const [uuid, content] of staticDemoNoteContents()) {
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
