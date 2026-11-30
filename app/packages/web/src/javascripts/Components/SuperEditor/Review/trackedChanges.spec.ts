import type { SerializedLexicalNode } from 'lexical'
import {
  collectReviewChanges,
  locateReviewChange,
  mergeReviewChanges,
  reviewChangeKinds,
  type ReviewBlock,
} from './trackedChanges'

const author = { id: 'alice', name: 'Alice' }

function block(key: string, text: string, format = 0): ReviewBlock {
  const node = { type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text, format }] }
  return { key, node }
}

function collect(before: ReviewBlock[], after: ReviewBlock[], timestamp = 1) {
  let next = 0
  return collectReviewChanges(before, after, author, timestamp, () => `${timestamp}:${++next}`)
}

describe('tracked change blocks', () => {
  it('records independent edits as separate rich hunks and keeps unchanged neighbours', () => {
    const first = block('a', 'First')
    const middle = block('b', 'Middle')
    const last = block('c', 'Last')
    const bold = block('a', 'First', 1)
    const replacement = block('c', 'New')
    const changes = collect([first, middle, last], [bold, middle, replacement])

    expect(changes).toEqual([
      {
        id: '1:1',
        author,
        timestamp: 1,
        status: 'pending',
        before: [first.node],
        after: [bold.node],
        left: null,
        right: middle.node,
      },
      {
        id: '1:2',
        author,
        timestamp: 1,
        status: 'pending',
        before: [last.node],
        after: [replacement.node],
        left: middle.node,
        right: null,
      },
    ])
    expect(locateReviewChange([bold, middle, replacement], changes[0], 'reverse')).toEqual({
      start: 0,
      deleteCount: 1,
      insert: [first.node],
    })
  })

  it('records a move as a removal and insertion while preserving unchanged intervening blocks', () => {
    const first = block('a', 'First')
    const second = block('b', 'Second')
    const third = block('c', 'Third')
    const moved = block('d', 'Moved')
    const changes = collect([first, moved, second, third], [first, second, third, moved])
    expect(changes.map(({ before, after }) => ({ before, after }))).toEqual([
      { before: [moved.node], after: [] },
      { before: [], after: [moved.node] },
    ])
  })

  it('can restore a deletion or reapply it after Lexical changes runtime node keys', () => {
    const deleted = block('x', 'deleted')
    const original = [block('a', 'left'), deleted, block('b', 'right')]
    const [change] = collect(original, [original[0], original[2]])
    const reloaded = [block('new-a', 'left'), block('new-b', 'right')]

    expect(locateReviewChange(reloaded, change, 'reverse')).toEqual({
      start: 1,
      deleteCount: 0,
      insert: [deleted.node],
    })
    expect(locateReviewChange([reloaded[0], deleted, reloaded[1]], change, 'forward')).toEqual({
      start: 1,
      deleteCount: 1,
      insert: [],
    })
    expect(
      collect(
        original,
        original.map(({ node }, index) => ({ key: String(index), node })),
      ),
    ).toEqual([])
  })

  it('refuses ambiguous matches and stale changes without altering another block', () => {
    const left = block('a', 'Left')
    const middle = block('b', 'Middle')
    const right = block('c', 'Right')
    const revisedMiddle = block('b', 'Revised')
    const [change] = collect([left, middle, right], [left, revisedMiddle, right])

    expect(locateReviewChange([left, block('b', 'Later edit'), right], change, 'reverse')).toBeUndefined()
    expect(
      locateReviewChange(
        [left, revisedMiddle, right, block('d', 'Left'), block('e', 'Revised'), block('f', 'Right')],
        change,
        'reverse',
      ),
    ).toBeUndefined()
    expect(locateReviewChange([left, revisedMiddle, block('c', 'Later right')], change, 'reverse')).toBeUndefined()
  })

  it('merges only pending, contiguous edits by the same author', () => {
    const a = block('same', 'A')
    const ab = block('same', 'AB')
    const abc = block('same', 'ABC')
    const [first] = collect([a], [ab])
    const [second] = collect([ab], [abc], 2)
    const merged = mergeReviewChanges(first, second)

    expect(merged).toEqual({ ...first, after: second.after, timestamp: second.timestamp })
    expect(locateReviewChange([abc], merged!, 'reverse')).toEqual({ start: 0, deleteCount: 1, insert: [a.node] })
    expect(mergeReviewChanges(second, first)).toBeUndefined()
    expect(mergeReviewChanges(first, { ...second, author: { id: 'bob', name: 'Bob' } })).toBeUndefined()
    expect(mergeReviewChanges(first, { ...second, status: 'accepted' })).toBeUndefined()
    expect(mergeReviewChanges(first, { ...second, before: [a.node] })).toBeUndefined()
  })
})

describe('review change categories', () => {
  function kinds(before: SerializedLexicalNode[], after: SerializedLexicalNode[]) {
    return reviewChangeKinds({ before, after })
  }

  it('separates text substitutions, additions, removals and rich formatting', () => {
    const base = block('a', 'Alpha').node
    expect(kinds([base], [block('a', 'Beta').node])).toEqual(['text'])
    expect(kinds([base], [block('a', 'Alpha and more').node])).toEqual(['insertion'])
    expect(kinds([base], [block('a', 'Alph').node])).toEqual(['deletion'])
    expect(kinds([base], [block('a', 'Alpha', 1).node])).toEqual(['formatting'])
    expect(kinds([base], [base, block('b', '').node])).toEqual(['insertion'])
    expect(kinds([base], [base])).toEqual([])
  })

  it('identifies comment and media edits independently from ordinary text', () => {
    const original = block('a', 'Alpha').node
    const image = { type: 'snfile', version: 1, fileUuid: 'attachment' }
    const comment = { type: 'comment', version: 1, data: { text: 'Please review' } }

    expect(kinds([], [image])).toEqual(['media'])
    expect(kinds([comment], [{ ...comment, data: { text: 'Done' } } as SerializedLexicalNode])).toEqual(['comments'])
    expect(kinds([original], [block('a', 'Beta').node, image, comment])).toEqual(['media', 'comments', 'text'])
  })
})
