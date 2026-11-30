import { $createParagraphNode, $createTextNode, $getRoot, COLLABORATION_TAG, createEditor } from 'lexical'
import {
  $amendReviewChange,
  $readReview,
  $rejectReviewChange,
  $rejectReviewChanges,
  $writeReviewPolicy,
  registerReviewCapture,
} from './reviewEditor'

function createReviewFixture() {
  const editor = createEditor({
    onError: (error) => {
      throw error
    },
  })
  editor.update(
    () => $getRoot().append($createParagraphNode().append($createTextNode('Original').toggleFormat('bold'))),
    {
      discrete: true,
    },
  )
  const actor = { id: 'author-a', name: 'Author A', enabled: false, editable: true }
  const unregister = registerReviewCapture(editor, () => actor)
  function edit(value: string, tag?: string) {
    editor.update(() => $getRoot().getAllTextNodes()[0].setTextContent(value), { discrete: true, tag })
  }
  return { editor, actor, edit, unregister, review: () => editor.getEditorState().read($readReview, { editor }) }
}

test('captures a rich edit in the same committed state and persists it through JSON', () => {
  const { editor, actor, edit, review, unregister } = createReviewFixture()
  actor.enabled = true
  edit('Changed')
  const change = review().changes[0]
  expect(change).toMatchObject({ author: { id: actor.id }, status: 'pending' })
  expect(change.after).toMatchObject([{ children: [{ text: 'Changed', format: 1 }] }])
  const reopened = editor.parseEditorState(JSON.stringify(editor.getEditorState().toJSON()))
  expect(reopened.read($readReview, { editor }).changes).toEqual([change])
  unregister()
})

test('amends wording without flattening formatting and rejects back to original content', () => {
  const { editor, actor, edit, review } = createReviewFixture()
  actor.enabled = true
  edit('Changed')
  editor.update(() => expect($amendReviewChange($readReview().changes[0], 'Amended')).toBe(true), { discrete: true })
  expect(review().changes[0].after).toMatchObject([{ children: [{ text: 'Amended', format: 1 }] }])
  editor.update(() => expect($rejectReviewChange($readReview().changes[0])).toBe(true), { discrete: true })
  expect(review().changes).toHaveLength(1)
  expect(review().changes[0].status).toBe('rejected')
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('Original')
})

test('enforces the owner policy while respecting category and author exclusions', () => {
  const { editor, actor, edit, review } = createReviewFixture()
  editor.update(() => $writeReviewPolicy({ locked: true, excludedAuthorIds: [actor.id], kinds: ['text'] }), {
    discrete: true,
  })
  edit('First edit')
  expect(review().changes).toHaveLength(0)

  editor.update(() => $writeReviewPolicy({ locked: true, excludedAuthorIds: [], kinds: ['formatting'] }), {
    discrete: true,
  })
  edit('Second edit')
  expect(review().changes).toHaveLength(0)
  editor.update(() => $getRoot().getAllTextNodes()[0].toggleFormat('italic'), { discrete: true })
  expect(review().changes).toHaveLength(1)

  edit('From a collaborator', COLLABORATION_TAG)
  expect(review().changes).toHaveLength(1)
})

test('rolls back selected edits together and leaves the document intact if part of the batch is stale', () => {
  const { editor, actor, edit, review } = createReviewFixture()
  actor.enabled = true
  edit('First')
  actor.id = 'author-b'
  edit('Second')
  expect(review().changes).toHaveLength(2)
  editor.update(
    () => {
      const changes = $readReview().changes
      const stale = { ...changes[0], right: changes[0].after[0] }
      expect($rejectReviewChanges([stale, changes[1]])).toBe(false)
      expect($getRoot().getTextContent()).toBe('Second')
      expect($rejectReviewChanges(changes)).toBe(true)
    },
    { discrete: true },
  )
  expect(review().changes.map((change) => change.status)).toEqual(['rejected', 'rejected'])
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('Original')
})
