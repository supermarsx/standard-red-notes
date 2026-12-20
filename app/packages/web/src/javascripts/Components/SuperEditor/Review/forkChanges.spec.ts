import { NoteType } from '@standardrednotes/snjs'
import { compareForkBodies } from './forkChanges'

test('applies selected text changes without altering unselected mixed line endings', () => {
  const comparison = compareForkBodies(
    { noteType: NoteType.Markdown, text: 'heading\r\nold first\r\nbetween\nold last' },
    { noteType: NoteType.Markdown, text: 'heading\r\nnew first\r\nbetween\nnew last' },
  )
  expect(comparison?.changes.map(({ before, after }) => [before, after])).toEqual([
    ['old first\r\n', 'new first\r\n'],
    ['old last', 'new last'],
  ])
  expect(comparison?.rebuild(new Set([1]))).toBe('heading\r\nold first\r\nbetween\nnew last')
})

test('merges complete rich blocks and keeps original root metadata, including tracking state', () => {
  const paragraph = (text: string, format = 0) => ({
    type: 'paragraph',
    version: 1,
    children: [{ type: 'text', text, format }],
  })
  const original = {
    root: {
      type: 'root',
      children: [paragraph('same text'), paragraph('shared context'), paragraph('keep source')],
      $: { srnReviewPolicy: { locked: true } },
    },
  }
  const fork = {
    root: {
      type: 'root',
      children: [paragraph('same text', 1), paragraph('shared context'), paragraph('leave on fork')],
      $: { forkOnly: true },
    },
  }
  const comparison = compareForkBodies(
    { noteType: NoteType.Super, text: JSON.stringify(original) },
    { noteType: NoteType.Super, text: JSON.stringify(fork) },
  )
  expect(comparison?.changes[0]).toMatchObject({ before: 'same text', after: 'same text' })
  expect(JSON.parse(comparison!.rebuild(new Set([0])))).toEqual({
    root: {
      ...original.root,
      children: [paragraph('same text', 1), paragraph('shared context'), paragraph('keep source')],
    },
  })
})

test('allows keeping a source line beside a fork replacement', () => {
  const comparison = compareForkBodies(
    { noteType: NoteType.Plain, text: 'latest source first\noriginal second' },
    { noteType: NoteType.Plain, text: 'original first\nlatest fork second' },
  )
  expect(comparison?.changes).toHaveLength(2)
  expect(comparison?.rebuild(new Set([1]))).toBe('latest source first\nlatest fork second')
})

test('rejects invalid serialized blocks and guard-limits many-line comparisons', () => {
  expect(
    compareForkBodies(
      { noteType: NoteType.Super, text: '{"root":{"type":"root","children":[null]}}' },
      { noteType: NoteType.Super, text: '{"root":{"type":"root","children":[]}}' },
    ),
  ).toBeUndefined()
  expect(
    compareForkBodies({ noteType: NoteType.Plain, text: '\n'.repeat(12_001) }, { noteType: NoteType.Plain, text: '' }),
  ).toBeUndefined()
})
