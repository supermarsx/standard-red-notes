import { ContentType, SNNote } from '@standardrednotes/snjs'
import { WebApplicationInterface } from '@standardrednotes/ui-services'
import { getLinkingSearchResults } from './getSearchResults'

it('keeps earlier ties at the cutoff while accepting a late better match', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({
    title: i === 99 ? 'Hit 2' : 'Hit 10',
    uuid: String(i),
    content_type: ContentType.TYPES.Note,
    references: [],
  }))
  const application = { items: { getItems: () => items } } as unknown as WebApplicationInterface
  const active = { ...items[0], uuid: 'active' } as unknown as SNNote
  expect(getLinkingSearchResults('hit', application, active).unlinkedItems.map((item) => item.uuid)).toEqual([
    '99',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
  ])
})

it('filters linking matches before natural ordering and limits only unlinked matches', () => {
  const makeNote = (title: string, uuid = title, references: { uuid: string }[] = []) =>
    ({ title, uuid, content_type: ContentType.TYPES.Note, references }) as unknown as SNNote
  const active = makeNote('Hit 0', 'active', [{ uuid: 'Hit 20' }])
  const items = [
    active,
    makeNote('Other'),
    makeNote('Hit 2', 'tie'),
    ...Array.from({ length: 20 }, (_, i) => makeNote('Hit ' + (20 - i))),
  ]
  const application = { items: { getItems: () => items } } as unknown as WebApplicationInterface
  const result = getLinkingSearchResults('hit', application, active)
  expect(result.linkedItems.map((item) => item.uuid)).toEqual(['Hit 20'])
  expect(result.unlinkedItems.map((item) => item.uuid)).toEqual([
    'Hit 1',
    'tie',
    'Hit 2',
    'Hit 3',
    'Hit 4',
    'Hit 5',
    'Hit 6',
    'Hit 7',
    'Hit 8',
    'Hit 9',
  ])
  expect(
    getLinkingSearchResults('hit', application, active, { contentType: ContentType.TYPES.Note }).unlinkedItems,
  ).toHaveLength(20)
  expect(items[0]).toBe(active)
})
