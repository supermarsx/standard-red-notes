import { $createHeadingNode, HeadingNode } from '@lexical/rich-text'
import { LinkNode, $isLinkNode } from '@lexical/link'
import { createHeadlessEditor } from '@lexical/headless'
import { $createParagraphNode, $createTextNode, $getRoot, $nodesOfType } from 'lexical'
import { $createTableNode, TableNode } from '@lexical/table'
import { $setFigureCaption } from '../Captions/captionIndex'
import { $createBookmarkAnchorNode, BookmarkAnchorNode } from '../Lexical/Nodes/BookmarkAnchorNode'
import {
  $crossReferenceTargetAtUrl,
  $insertCrossReference,
  $readReferenceTargets,
  $refreshCrossReferences,
} from './crossReferences'
import type { Bookmark } from '@/Bookmarks/bookmarks'

it('updates a stable heading reference after rename and resolves its target after reload', () => {
  const config = {
    nodes: [HeadingNode, LinkNode, BookmarkAnchorNode],
    onError: (reason: Error) => {
      throw reason
    },
  }
  const editor = createHeadlessEditor(config)
  let url = ''
  editor.update(
    () => {
      const heading = $createHeadingNode('h2').append($createTextNode('Original heading'))
      const paragraph = $createParagraphNode()
      $getRoot().append(heading, paragraph)
      paragraph.select()
      const target = $readReferenceTargets([])[0]
      expect($insertCrossReference(target, '', 'Reference missing')).toBe(true)
      const link = paragraph.getFirstChild()
      if (!$isLinkNode(link)) throw new Error('Missing cross-reference link')
      url = link.getURL()
      expect(link.getTextContent()).toBe('Original heading')
      heading.clear().append($createTextNode('Renamed heading'))
      expect($refreshCrossReferences([])).toEqual({ updated: 1, missing: 0 })
      expect(link.getTextContent()).toBe('Renamed heading')
    },
    { discrete: true },
  )

  const reopened = createHeadlessEditor(config)
  reopened.setEditorState(reopened.parseEditorState(JSON.stringify(editor.getEditorState().toJSON())))
  reopened.update(
    () => {
      const heading = $getRoot().getFirstChild()
      expect($crossReferenceTargetAtUrl(url, [])).toBe(heading?.getKey())
      heading?.remove()
      expect($refreshCrossReferences([])).toEqual({ updated: 0, missing: 1 })
      expect($nodesOfType(LinkNode)[0].getTitle()).toBe('Reference missing')
    },
    { discrete: true },
  )
})

it('references anchored bookmarks and updates their labels', () => {
  const editor = createHeadlessEditor({ nodes: [HeadingNode, LinkNode, BookmarkAnchorNode] })
  const bookmark: Bookmark = {
    id: 'bookmark-record',
    label: 'Bookmark label',
    anchor: { kind: 'super', bookmarkId: 'target-bookmark' },
    createdAt: '2026-01-01T00:00:00Z',
  }
  editor.update(
    () => {
      const anchor = $createBookmarkAnchorNode('target-bookmark')
      const destination = $createParagraphNode().append(anchor)
      const paragraph = $createParagraphNode()
      $getRoot().append(destination, paragraph)
      paragraph.select()
      const target = $readReferenceTargets([bookmark])[0]
      expect($insertCrossReference(target, '', 'Reference missing')).toBe(true)
      const link = $nodesOfType(LinkNode)[0]
      expect($crossReferenceTargetAtUrl(link.getURL(), [bookmark])).toBe(anchor.getKey())
      expect($refreshCrossReferences([{ ...bookmark, label: 'Renamed bookmark' }])).toEqual({ updated: 1, missing: 0 })
      expect(link.getTextContent()).toBe('Renamed bookmark')
    },
    { discrete: true },
  )
})

it('renumbers a caption reference after a captioned object is added earlier', () => {
  const editor = createHeadlessEditor({ nodes: [HeadingNode, LinkNode, BookmarkAnchorNode, TableNode] })
  editor.update(
    () => {
      const target = $createTableNode()
      const paragraph = $createParagraphNode()
      $getRoot().append(target, paragraph)
      expect($setFigureCaption(target.getKey(), 'Target caption')).toBe(true)
      paragraph.select()
      expect($insertCrossReference($readReferenceTargets([])[0], 'Table', 'Reference missing')).toBe(true)
      const link = $nodesOfType(LinkNode)[0]
      expect(link.getTextContent()).toBe('Table 1')
      const earlier = $createTableNode()
      target.insertBefore(earlier)
      expect($setFigureCaption(earlier.getKey(), 'Earlier caption')).toBe(true)
      expect($refreshCrossReferences([])).toEqual({ updated: 1, missing: 0 })
      expect(link.getTextContent()).toBe('Table 2')
      expect($crossReferenceTargetAtUrl(link.getURL(), [])).toBe(target.getKey())
    },
    { discrete: true },
  )
})

it('keeps the language of a numbered reference when it is reloaded and renumbered', () => {
  const config = { nodes: [HeadingNode, LinkNode, BookmarkAnchorNode, TableNode] }
  const editor = createHeadlessEditor(config)
  const numbers = new Intl.NumberFormat('ar')
  editor.update(
    () => {
      const table = $createTableNode()
      const paragraph = $createParagraphNode()
      $getRoot().append(table, paragraph)
      expect($setFigureCaption(table.getKey(), 'Target caption')).toBe(true)
      paragraph.select()
      expect($insertCrossReference($readReferenceTargets([])[0], 'جدول', 'المرجع غير متاح', 'ar')).toBe(true)
      expect($nodesOfType(LinkNode)[0].getTextContent()).toBe(`جدول ${numbers.format(1)}`)
    },
    { discrete: true },
  )

  const reopened = createHeadlessEditor(config)
  reopened.setEditorState(reopened.parseEditorState(JSON.stringify(editor.getEditorState().toJSON())))
  reopened.update(
    () => {
      const earlier = $createTableNode()
      $getRoot().getFirstChild()!.insertBefore(earlier)
      expect($setFigureCaption(earlier.getKey(), 'Earlier caption')).toBe(true)
      expect($refreshCrossReferences([])).toEqual({ updated: 1, missing: 0 })
      expect($nodesOfType(LinkNode)[0].getTextContent()).toBe(`جدول ${numbers.format(2)}`)
    },
    { discrete: true },
  )
})
