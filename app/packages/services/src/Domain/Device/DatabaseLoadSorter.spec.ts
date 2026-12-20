import { ContentType } from '@standardnotes/domain-core'
import { FullyFormedPayloadInterface } from '@standardrednotes/models'
import { GetSortedPayloadsByPriority } from './DatabaseLoadSorter'

describe('GetSortedPayloadsByPriority', () => {
  let payloads: FullyFormedPayloadInterface[] = []
  const contentTypePriority = [
    ContentType.TYPES.ItemsKey,
    ContentType.TYPES.UserPrefs,
    ContentType.TYPES.Component,
    ContentType.TYPES.Theme,
  ]
  let launchPriorityUuids: string[] = []

  it('should sort payloads based on content type priority', () => {
    payloads = [
      {
        content_type: ContentType.TYPES.Theme,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.UserPrefs,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Component,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.ItemsKey,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Note,
      } as FullyFormedPayloadInterface,
    ]

    const { itemsKeyPayloads, contentTypePriorityPayloads, remainingPayloads } = GetSortedPayloadsByPriority(payloads, {
      contentTypePriority,
      uuidPriority: launchPriorityUuids,
      batchSize: 1000,
    })

    expect(itemsKeyPayloads.length).toBe(1)
    expect(itemsKeyPayloads[0].content_type).toBe(ContentType.TYPES.ItemsKey)

    expect(contentTypePriorityPayloads.length).toBe(3)
    expect(contentTypePriorityPayloads[0].content_type).toBe(ContentType.TYPES.UserPrefs)
    expect(contentTypePriorityPayloads[1].content_type).toBe(ContentType.TYPES.Component)
    expect(contentTypePriorityPayloads[2].content_type).toBe(ContentType.TYPES.Theme)

    expect(remainingPayloads.length).toBe(1)
    expect(remainingPayloads[0].content_type).toBe(ContentType.TYPES.Note)
  })

  it('should sort payloads based on launch priority uuids', () => {
    const unprioritizedNoteUuid = 'unprioritized-note'
    const unprioritizedTagUuid = 'unprioritized-tag'

    const prioritizedNoteUuid = 'prioritized-note'
    const prioritizedTagUuid = 'prioritized-tag'

    payloads = [
      {
        content_type: ContentType.TYPES.Theme,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.UserPrefs,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Component,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.ItemsKey,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Note,
        uuid: unprioritizedNoteUuid,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Tag,
        uuid: unprioritizedTagUuid,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Note,
        uuid: prioritizedNoteUuid,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Tag,
        uuid: prioritizedTagUuid,
      } as FullyFormedPayloadInterface,
    ]

    launchPriorityUuids = [prioritizedNoteUuid, prioritizedTagUuid]

    const { itemsKeyPayloads, contentTypePriorityPayloads, remainingPayloads } = GetSortedPayloadsByPriority(payloads, {
      contentTypePriority,
      uuidPriority: launchPriorityUuids,
      batchSize: 1000,
    })

    expect(itemsKeyPayloads.length).toBe(1)
    expect(itemsKeyPayloads[0].content_type).toBe(ContentType.TYPES.ItemsKey)

    expect(contentTypePriorityPayloads.length).toBe(3)
    expect(contentTypePriorityPayloads[0].content_type).toBe(ContentType.TYPES.UserPrefs)
    expect(contentTypePriorityPayloads[1].content_type).toBe(ContentType.TYPES.Component)
    expect(contentTypePriorityPayloads[2].content_type).toBe(ContentType.TYPES.Theme)

    expect(remainingPayloads.length).toBe(4)
    expect(remainingPayloads[0].uuid).toBe(prioritizedNoteUuid)
    expect(remainingPayloads[1].uuid).toBe(prioritizedTagUuid)
    expect(remainingPayloads[2].uuid).toBe(unprioritizedNoteUuid)
    expect(remainingPayloads[3].uuid).toBe(unprioritizedTagUuid)
  })

  it('should sort payloads based on server updated date if same content type', () => {
    const unprioritizedNoteUuid = 'unprioritized-note'
    const unprioritizedTagUuid = 'unprioritized-tag'

    const prioritizedNoteUuid = 'prioritized-note'
    const prioritizedTagUuid = 'prioritized-tag'

    payloads = [
      {
        content_type: ContentType.TYPES.Note,
        uuid: unprioritizedNoteUuid,
        updated_at: new Date(1),
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Tag,
        uuid: unprioritizedTagUuid,
        updated_at: new Date(2),
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Note,
        uuid: prioritizedNoteUuid,
      } as FullyFormedPayloadInterface,
      {
        content_type: ContentType.TYPES.Tag,
        uuid: prioritizedTagUuid,
      } as FullyFormedPayloadInterface,
    ]

    launchPriorityUuids = [prioritizedNoteUuid, prioritizedTagUuid]

    const { remainingPayloads } = GetSortedPayloadsByPriority(payloads, {
      contentTypePriority,
      uuidPriority: launchPriorityUuids,
      batchSize: 1000,
    })

    expect(remainingPayloads.length).toBe(4)
    expect(remainingPayloads[0].uuid).toBe(prioritizedNoteUuid)
    expect(remainingPayloads[1].uuid).toBe(prioritizedTagUuid)
    expect(remainingPayloads[2].uuid).toBe(unprioritizedTagUuid)
    expect(remainingPayloads[3].uuid).toBe(unprioritizedNoteUuid)
  })
})

it('reads each timestamp once and matches comparison-time ranking on a mixed vault', () => {
  const options = {
    contentTypePriority: ['Theme', 'Prefs', 'Theme'],
    uuidPriority: ['99', '1', '99', ...Array.from({ length: 256 }, (_, i) => String(i * 7))],
    batchSize: 64,
  }
  let reads = 0
  const rows = Array.from({ length: 4096 }, (_, index) => ({
    uuid: String(index),
    content_type: index % 17 === 0 ? 'Theme' : index % 31 === 0 ? 'Prefs' : 'Note',
    get updated_at() {
      reads++
      return new Date((index * 7919) % 521)
    },
  }))
  const reference = (priority: string[], field: 'uuid' | 'content_type') => {
    const rank = (value: string) => {
      const index = priority.indexOf(value)
      return index < 0 ? priority.length : index
    }
    return rows
      .filter((row) => options.contentTypePriority.includes(row.content_type) === (field === 'content_type'))
      .sort((a, b) => {
        const delta = b.updated_at.getTime() - a.updated_at.getTime()
        return rank(a[field]) - rank(b[field]) || delta
      })
      .map((row) => row.uuid)
  }
  const expectedTypes = reference(options.contentTypePriority, 'content_type')
  const expectedRest = reference(options.uuidPriority, 'uuid')
  expect(reads).toBeGreaterThan(rows.length * 10)
  reads = 0
  const result = GetSortedPayloadsByPriority(rows, options)
  expect(reads).toBe(rows.length)
  expect(result.contentTypePriorityPayloads.map((row) => row.uuid)).toEqual(expectedTypes)
  expect(result.remainingPayloads.map((row) => row.uuid)).toEqual(expectedRest)
})

it('keeps key groups in input order without consulting their dates or priorities', () => {
  const types = [ContentType.TYPES.KeySystemRootKey, ContentType.TYPES.KeySystemItemsKey, ContentType.TYPES.ItemsKey]
  const rows = [...types, ...types].map((content_type, index) => ({
    content_type,
    uuid: String(index),
    updated_at: new Date(index),
  }))
  const result = GetSortedPayloadsByPriority(rows, { contentTypePriority: types, uuidPriority: ['3'], batchSize: 1 })
  expect(result.keySystemRootKeyPayloads).toEqual([rows[0], rows[3]])
  expect(result.keySystemItemsKeyPayloads).toEqual([rows[1], rows[4]])
  expect(result.itemsKeyPayloads).toEqual([rows[2], rows[5]])
  expect(result.remainingPayloads).toEqual([])
  expect(result.contentTypePriorityPayloads).toEqual([])
})
