import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical'
import { $applyWritingIssue, $readWritingBlocks, localWritingIssues, readProviderIssues } from './writingReview'

test('applies a verified local suggestion while preserving formatting and refusing stale suggestions', () => {
  const editor = createEditor()
  editor.update(
    () => {
      $getRoot().append($createParagraphNode().append($createTextNode('We we agree.').toggleFormat('bold')))
      const [issue] = localWritingIssues($readWritingBlocks(), true, false)
      expect(issue).toMatchObject({ kind: 'grammar', source: 'We we', replacement: 'We' })
      expect($applyWritingIssue(issue)).toBe(true)
      expect($getRoot().getAllTextNodes()[0].hasFormat('bold')).toBe(true)
      expect($getRoot().getTextContent()).toBe('We agree.')
      expect($applyWritingIssue(issue)).toBe(false)
    },
    { discrete: true },
  )
})

test('drops hallucinated, ambiguous and disabled provider suggestions', () => {
  const prose = [{ key: 'first', text: 'Both the report and the table is ready.' }]
  const payload = JSON.stringify([
    { block: 1, kind: 'grammar', source: 'is ready', replacement: 'are ready', reason: 'Subject–verb agreement.' },
    { block: 1, kind: 'grammar', source: 'the', replacement: 'a', reason: 'Ambiguous.' },
    { block: 1, kind: 'style', source: 'Both', replacement: 'Either', reason: 'Disabled.' },
    { block: 2, kind: 'grammar', source: 'table', replacement: 'tables', reason: 'Missing block.' },
  ])
  expect(readProviderIssues(payload, prose, true, false)).toEqual([
    {
      key: 'first',
      kind: 'grammar',
      code: 'writingProviderSuggestion',
      message: 'Subject–verb agreement.',
      source: 'is ready',
      replacement: 'are ready',
      blockText: prose[0].text,
    },
  ])
})
