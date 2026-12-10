/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { $createParagraphNode, $getRoot, $nodesOfType } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $generatePlainTextFromRoot } from '../../../Lexical/Utils/PlainTextExport'
import { BubbleNode } from './BubbleNode'
import { $createBubbleNode } from './BubbleUtils'

it('localizes a reference in text and HTML exports while preserving its item ID', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const editor = createHeadlessEditor({ nodes: [BubbleNode] })
  const id = 'a37f26fb-0e22-4e16-b9f0-075d5f251ee9'
  editor.update(() => $getRoot().append($createParagraphNode().append($createBubbleNode(id))), { discrete: true })

  const expectExport = (label: string) =>
    editor.getEditorState().read(() => {
      expect($generatePlainTextFromRoot()).toBe(label)
      const reference = $nodesOfType(BubbleNode)[0]
      const element = reference.exportDOM().element as HTMLElement
      expect(element.textContent).toBe(label)
      expect(element.getAttribute('data-lexical-item-uuid')).toBe(id)
    })

  try {
    expectExport(`[Item: ${id}]`)
    await changeLanguage('fr')
    expectExport(`[Élément : ${id}]`)
  } finally {
    await changeLanguage('en-US')
  }
})
