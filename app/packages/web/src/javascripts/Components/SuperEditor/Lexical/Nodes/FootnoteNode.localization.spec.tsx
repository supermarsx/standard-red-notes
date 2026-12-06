/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { sanitizePrintBody } from '@/Components/NoteView/Print/PrintNote'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $createParagraphNode, $createTextNode, $getNodeByKey, $getRoot, type LexicalEditor } from 'lexical'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import FootnotePlugin from '../../Plugins/FootnotePlugin/FootnotePlugin'
import { $createFootnoteReferenceNode, $isFootnoteReferenceNode, FootnoteReferenceNode } from './FootnoteReferenceNode'
import { $createFootnotesNode, $isFootnotesNode, FootnotesNode } from './FootnotesNode'
import { footnoteEntryDomId, footnoteReferenceDomId } from './FootnoteShared'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('localizes a mounted footnote and its print copy while preserving the editing draft and stable ids', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const firstId = 'original-ref'
  const secondId = 'second-ref'
  const original = 'Original footnote text'
  const draft = 'Editing this author text\nwith a second line'
  let editor!: LexicalEditor
  let sectionKey = ''
  let referenceKey = ''
  let stopRecording: (() => void) | undefined
  function Seed() {
    const [composerEditor] = useLexicalComposerContext()
    useEffect(() => {
      editor = composerEditor
      editor.update(
        () => {
          const first = $createFootnoteReferenceNode(firstId)
          referenceKey = first.getKey()
          const paragraph = $createParagraphNode().append(
            $createTextNode('Original note body'),
            first,
            $createFootnoteReferenceNode(secondId),
          )
          const section = $createFootnotesNode([
            { footnoteId: firstId, content: original },
            { footnoteId: secondId, content: 'Second footnote' },
          ])
          sectionKey = section.getKey()
          $getRoot().clear().append(paragraph, section)
        },
        { discrete: true },
      )
    }, [composerEditor])
    return null
  }

  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'footnote-locale',
            nodes: [FootnotesNode, FootnoteReferenceNode],
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable aria-label="Editor" />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <FootnotePlugin />
          <Seed />
        </LexicalComposer>,
      )
    })
    const section = container.querySelector('[data-footnotes-section]')!
    const entry = document.getElementById(footnoteEntryDomId(firstId))!
    const reference = document.getElementById(footnoteReferenceDomId(firstId))!
    const input = entry.querySelector('textarea')!
    const backlink = entry.querySelector('button')!
    expect(section.getAttribute('aria-label')).toBe('Footnotes')
    expect(reference.getAttribute('aria-label')).toBe('Footnote 1')
    expect(reference.title).toBe('Go to footnote 1')
    expect(reference.textContent).toBe('[1]')

    await act(async () => {
      reference.focus()
      reference.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(document.activeElement).toBe(input)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(input, draft)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.setSelectionRange(4, 9)
    })
    const saved = editor.getEditorState().toJSON()
    let writes = 0
    stopRecording = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) {
        writes++
      }
    })

    await act(() => changeLanguage('pt-PT'))
    expect(section.getAttribute('aria-label')).toBe('Notas de rodapé')
    expect(input.placeholder).toBe('Texto da nota de rodapé…')
    expect(input.getAttribute('aria-label')).toBe('Texto da nota de rodapé 1')
    expect(backlink.getAttribute('aria-label')).toBe('Voltar à referência 1')
    expect(backlink.title).toBe('Voltar à referência 1')
    expect(reference.title).toBe('Ir para a nota de rodapé 1')
    expect(input.value).toBe(draft)

    await act(() => changeLanguage('ar'))
    const localizedOrdinal = new Intl.NumberFormat('ar').format(1)
    expect(reference.textContent).toBe(`[${localizedOrdinal}]`)
    expect(backlink.textContent).toBe(`${localizedOrdinal}.`)
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(9)
    expect(input.value).toBe(draft)
    expect(document.getElementById(footnoteEntryDomId(firstId))).toBe(entry)
    expect(document.getElementById(footnoteReferenceDomId(firstId))).toBe(reference)
    expect(editor.getEditorState().toJSON()).toEqual(saved)
    expect(writes).toBe(0)

    const printed = sanitizePrintBody(container.cloneNode(true) as HTMLElement)
    expect(printed.querySelector('[data-footnotes-section]')?.getAttribute('aria-label')).toBe('الحواشي السفلية')
    expect(printed.querySelector('[data-footnote-reference]')?.textContent).toBe(`[${localizedOrdinal}]`)
    expect(printed.querySelector('[data-footnote-entry]')?.textContent).toContain(`${localizedOrdinal}.`)
    expect(printed.querySelector('[data-footnote-entry]')?.textContent).toContain(draft)
    expect(printed.querySelector('textarea, button')).toBeNull()

    editor.getEditorState().read(() => {
      const sectionNode = $getNodeByKey(sectionKey)
      const referenceNode = $getNodeByKey(referenceKey)
      const exportedSection = $isFootnotesNode(sectionNode) ? (sectionNode.exportDOM().element as HTMLElement) : null
      const exportedReference = $isFootnoteReferenceNode(referenceNode)
        ? (referenceNode.exportDOM().element as HTMLElement)
        : null
      expect(exportedSection?.getAttribute('aria-label')).toBe('الحواشي السفلية')
      expect(exportedSection?.querySelector('[data-footnote-id="original-ref"]')?.textContent).toBe(
        `${localizedOrdinal}. ${original}`,
      )
      expect(exportedReference?.getAttribute('data-footnote-id')).toBe(firstId)
      expect(exportedReference?.textContent).toBe('[حاشية سفلية]')
    })

    await act(async () => input.blur())
    editor.getEditorState().read(() => {
      const sectionNode = $getNodeByKey(sectionKey)
      expect($isFootnotesNode(sectionNode) && sectionNode.getEntries()[0]).toEqual({
        footnoteId: firstId,
        content: draft,
      })
    })
  } finally {
    stopRecording?.()
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
