import { DAYS_IN_A_WEEK, DAYS_IN_A_YEAR } from '@/Constants/Constants'
import { HistoryEntry, NoteHistoryEntry, RevisionMetadata } from '@standardrednotes/snjs'
import { calculateDifferenceBetweenDatesInDays } from '../../Utils/CalculateDifferenceBetweenDatesInDays'

export type HistoryModalMobileTab = 'Content' | 'List'

export type LegacyHistoryEntry = {
  payload: HistoryEntry['payload']
  created_at: string
}

type RevisionEntry = RevisionMetadata | NoteHistoryEntry | LegacyHistoryEntry

export type HistoryGroupTitle = 'reviewHistoryToday' | 'reviewHistoryThisWeek' | 'reviewHistoryOlder' | Date

export type ListGroup<EntryType extends RevisionEntry> = {
  title: HistoryGroupTitle
  entries: EntryType[] | undefined
}

export type RemoteRevisionListGroup = ListGroup<RevisionMetadata>
export type SessionRevisionListGroup = ListGroup<NoteHistoryEntry>

export const formatDateAsMonthYearString = (date: Date, locale?: string) => {
  return date.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  })
}

export const getRevisionEntryDate = (entry: RevisionEntry): Date => {
  const createdAt = (entry as RevisionMetadata).created_at
  if (createdAt) {
    return new Date(createdAt)
  }

  const noteEntry = entry as NoteHistoryEntry

  if (noteEntry.payload.updated_at.getTime() > 0) {
    return noteEntry.payload.updated_at
  }

  return noteEntry.payload.created_at
}

export function revisionGroupKey(title: HistoryGroupTitle): string {
  return typeof title === 'string' ? title : `${title.getFullYear()}-${title.getMonth()}`
}

export const getGroupIndexForEntry = (entry: RevisionEntry, groups: ListGroup<RevisionEntry>[]) => {
  const todayAsDate = new Date()
  const entryDate = getRevisionEntryDate(entry)

  const differenceBetweenDatesInDays = calculateDifferenceBetweenDatesInDays(todayAsDate, entryDate)

  if (differenceBetweenDatesInDays === 0) {
    return groups.findIndex((group) => group.title === GROUP_TITLE_TODAY)
  }

  if (differenceBetweenDatesInDays > 0 && differenceBetweenDatesInDays < DAYS_IN_A_WEEK) {
    return groups.findIndex((group) => group.title === GROUP_TITLE_WEEK)
  }

  if (differenceBetweenDatesInDays > DAYS_IN_A_YEAR) {
    return groups.findIndex((group) => group.title === GROUP_TITLE_YEAR)
  }

  const entryMonthKey = revisionGroupKey(entryDate)

  return groups.findIndex((group) => revisionGroupKey(group.title) === entryMonthKey)
}

const GROUP_TITLE_TODAY = 'reviewHistoryToday'
const GROUP_TITLE_WEEK = 'reviewHistoryThisWeek'
const GROUP_TITLE_YEAR = 'reviewHistoryOlder'

export const sortRevisionListIntoGroups = <EntryType extends RevisionEntry>(revisionList: EntryType[] | undefined) => {
  const sortedGroups: ListGroup<EntryType>[] = [
    {
      title: GROUP_TITLE_TODAY,
      entries: [],
    },
    {
      title: GROUP_TITLE_WEEK,
      entries: [],
    },
    {
      title: GROUP_TITLE_YEAR,
      entries: [],
    },
  ]

  const addBeforeLastGroup = (group: ListGroup<EntryType>) => {
    sortedGroups.splice(sortedGroups.length - 1, 0, group)
  }

  revisionList?.forEach((entry) => {
    const groupIndex = getGroupIndexForEntry(entry, sortedGroups)

    if (groupIndex > -1) {
      sortedGroups[groupIndex]?.entries?.push(entry)
    } else {
      addBeforeLastGroup({
        title: getRevisionEntryDate(entry),
        entries: [entry],
      })
    }
  })

  return sortedGroups
}

export const previewHistoryEntryTitle = (revision: RevisionMetadata | LegacyHistoryEntry, locale?: string) => {
  return new Date(revision.created_at).toLocaleString(locale)
}
