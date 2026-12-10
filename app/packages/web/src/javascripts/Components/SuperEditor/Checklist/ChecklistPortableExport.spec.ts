import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createTextNode, $getRoot, createEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $setChecklistDueAt, $setChecklistFlags, $setChecklistRecurrence } from '../Lexical/Nodes/ChecklistItemNode'
import { $projectChecklistDueDatesForPortableExport } from './ChecklistPortableExport'
import { createChecklistRecurrence } from './checklistRecurrence'

describe('portable checklist deadline projection', () => {
  it('exports translated schedule and flag labels with the canonical UTC deadline', async () => {
    initializeI18n()
    await changeLanguage('pt-PT')
    try {
      const editor = createEditor({ nodes: [ListNode, ListItemNode] })
      const dueAt = '2099-01-02T03:04:00.000Z'
      editor.update(
        () => {
          const item = $createListItemNode(false).append($createTextNode('Original task'))
          $setChecklistDueAt(item, dueAt)
          $setChecklistFlags(item, { pinned: true, priority: 'high' })
          $setChecklistRecurrence(item, createChecklistRecurrence('monthly', dueAt, 'UTC'))
          $getRoot().append($createListNode('check').append(item))
          $projectChecklistDueDatesForPortableExport(Date.parse('2099-01-01T00:00:00.000Z'))
        },
        { discrete: true },
      )
      const text = editor.read(() => $getRoot().getTextContent())
      expect(text).toContain('Original task - Afixado · Prioridade alta · Prazo:')
      expect(text).toContain(`[${dueAt}]`)
      expect(text).toContain('Mensalmente · hora local de UTC')
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('includes pinned/non-default priorities in exported text even without a due date', () => {
    const editor = createEditor({ nodes: [ListNode, ListItemNode] })
    editor.update(
      () => {
        const item = $createListItemNode(false).append($createTextNode('Important task'))
        $setChecklistFlags(item, { pinned: true, priority: 'high' })
        $getRoot().append($createListNode('check').append(item))
        expect($projectChecklistDueDatesForPortableExport()).toBe(1)
        expect(item.getTextContent()).toBe('Important task - Pinned · High priority')
      },
      { discrete: true },
    )
  })
  it('places parent and child deadlines next to their own labels', () => {
    const editor = createEditor({ nodes: [ListNode, ListItemNode] })
    let text = ''

    editor.update(
      () => {
        const parent = $createListItemNode(false).append($createTextNode('Parent task'))
        const child = $createListItemNode(false).append($createTextNode('Child task'))
        $setChecklistDueAt(parent, '2099-01-02T03:04:00.000Z')
        $setChecklistRecurrence(parent, createChecklistRecurrence('monthly', '2099-01-02T03:04:00.000Z', 'UTC'))
        $setChecklistDueAt(child, '2100-02-03T04:05:00.000Z')
        parent.append($createListNode('check').append(child))
        $getRoot().append($createListNode('check').append(parent))

        expect($projectChecklistDueDatesForPortableExport(Date.parse('2098-01-01T00:00:00.000Z'))).toBe(2)
        text = $getRoot().getTextContent()
      },
      { discrete: true },
    )

    expect(text).toContain('Parent task')
    expect(text).toContain('Child task')
    expect(text.indexOf('Parent task')).toBeLessThan(text.indexOf('2099'))
    expect(text.indexOf('2099')).toBeLessThan(text.indexOf('Child task'))
    expect(text.indexOf('Child task')).toBeLessThan(text.indexOf('2100'))
    expect(text).toContain('[2099-01-02T03:04:00.000Z]')
    expect(text).toContain('[2100-02-03T04:05:00.000Z]')
    expect(text).toContain('Repeats monthly')
    expect(text).toContain('UTC wall time')
  })
})
