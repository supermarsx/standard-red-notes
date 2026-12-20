import { act, createElement, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ContentType,
  DecryptedPayload,
  FillItemContent,
  NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardrednotes/snjs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import LinkedItemsPanel from './LinkedItemsPanel'
import LinkedItemBubble from './LinkedItemBubble'

jest.mock('../ApplicationProvider', () => ({
  useApplication: () => ({ linkingController: {}, featuresController: { entitledToFiles: true } }),
}))
jest.mock('@/Hooks/useItemLinks', () => ({
  useItemLinks: () => ({
    notesLinkedToItem: [],
    notesLinkingToItem: [],
    filesLinkedToItem: [],
    filesLinkingToItem: [],
    tagsLinkedToItem: [],
  }),
}))
jest.mock('@/Utils/Items/Search/getSearchResults', () => ({
  getLinkingSearchResults: (query: string) => ({
    linkedResults: [],
    unlinkedItems: [],
    shouldShowCreateTag: Boolean(query),
  }),
}))
jest.mock('@/Utils/Items/Icons/getIconForItem', () => ({ getIconForItem: () => ['note'] }))
jest.mock('@/Utils/Items/Display/getTitleForLinkedTag', () => ({ getTitleForLinkedTag: () => undefined }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes linked-item controls and backlink copy with the panel open', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const note = new SNNote(
    new DecryptedPayload<NoteContent>(
      {
        uuid: 'project',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({ title: 'Project Delta', text: '' }),
        ...PayloadTimestampDefaults(),
      },
      PayloadSource.Constructor,
    ),
  )
  const unlinkItem = jest.fn()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(
        createElement(
          Fragment,
          null,
          createElement(LinkedItemsPanel, { item: note }),
          createElement(LinkedItemBubble, {
            link: { id: 'backlink', item: note, type: 'linked-by' },
            unlinkItem,
            isBidirectional: true,
          }),
        ),
      )
    })
    expect(container.textContent).toContain('Upload and link files')
    const bubble = container.querySelector<HTMLButtonElement>('button[title="Project Delta"]')!
    act(() => bubble.focus())
    expect(bubble.querySelector('[aria-label="Unlink"]')).not.toBeNull()

    await act(() => changeLanguage('ar'))
    expect(container.querySelector('input')?.getAttribute('placeholder')).toBe('البحث عن عناصر لربطها…')
    expect(container.textContent).toContain('رفع الملفات وربطها')
    expect(document.activeElement).toBe(bubble)
    expect(bubble.textContent).toContain('الروابط الواردة')
    expect(bubble.querySelector('bdi')?.textContent).toBe('Project Delta')
    expect(bubble.querySelector('[aria-label="إلغاء الربط"]')?.getAttribute('title')).toBe('إلغاء الربط')
    expect(unlinkItem).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
