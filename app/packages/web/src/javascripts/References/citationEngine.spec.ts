import { formatReferences } from './citationEngine'
import { citationStyles } from './citationStyles'
import type { ReferenceItem } from './references'

const book: ReferenceItem = {
  uuid: 'book',
  title: 'The Art of Computer Programming',
  note: {} as ReferenceItem['note'],
  metadata: {
    isReference: true,
    kind: 'book',
    authors: ['Knuth, Donald E.'],
    year: 1997,
    edition: '3',
    publisher: 'Addison-Wesley',
    notes: 'A reference for algorithm analysis.',
  },
}
const article: ReferenceItem = {
  ...book,
  uuid: 'article',
  title: 'An analysis of distributed systems',
  metadata: {
    isReference: true,
    kind: 'article',
    authors: ['Lamport, Leslie'],
    year: 1978,
    containerTitle: 'Journal of Computing',
    volume: '21',
    issue: '7',
    pages: '558–565',
    doi: 'https://doi.org/10.1145/359545.359563',
  },
}

it.each(citationStyles)('loads $label and produces a bibliography and a citation', ({ id }) => {
  const result = formatReferences([book], id, 'en-US')
  expect(result.reference.text).toMatch(/computer programming/i)
  expect(result.reference.html).toMatch(/computer programming/i)
  expect(result.citation?.text.trim()).toBeTruthy()
})

it('formats APA locators and includes annotations only in the annotated variants', () => {
  const { reference, citation } = formatReferences([book], 'apa', 'en-US', { label: 'page', value: '42' })
  expect(citation?.text).toMatch(/Knuth, 1997, p\. 42/)
  expect(reference.text).not.toContain(book.metadata.notes)
  expect(formatReferences([book], 'apa-annotated-bibliography', 'en-US').reference.text).toContain(book.metadata.notes)
})

it('formats journal metadata and one consistent numbered bibliography for several items', () => {
  const { reference } = formatReferences([article, book], 'ieee', 'en-US')
  expect(reference.text).toContain('[1]')
  expect(reference.text).toContain('[2]')
  expect(reference.text).toContain('Journal of Computing')
  expect(reference.html).toContain('csl-entry')
})

it('removes unsafe HTML attributes and URL schemes from citation output', () => {
  const item = {
    ...book,
    title: '<i onclick="BAD_TITLE">Styled title</i><script>BAD_SCRIPT</script>',
    metadata: {
      ...book.metadata,
      kind: 'web' as const,
      url: 'javascript:BAD_URL',
      notes: '<img src="https://example.test/pixel" onerror="BAD_IMAGE">Reference annotation',
    },
  }
  const formatted = formatReferences([item], 'apa-annotated-bibliography', 'en-US').reference.html
  const template = document.createElement('template')
  template.innerHTML = formatted
  expect(template.content.querySelector('script,img,[onclick],[onerror],[href^="javascript:"]')).toBeNull()
})
