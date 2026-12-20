/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import type { ViewTab } from '@/Controllers/PaneController/ViewTab'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ConflictTabView from './ConflictTabView'

type VersionsProps = {
  currentNote: SNNote
  conflictedNotes: SNNote[]
  onClose: () => void
  onReviewMerge?: (copyUuid: string | undefined) => void
}
type MergeProps = { originalUuid: string; focusCopyUuid?: string }

let versionsProps: VersionsProps | undefined
let mergeProps: MergeProps | undefined

jest.mock('../NoteView/NoteConflictResolutionModal/NoteConflictResolutionView', () => (props: VersionsProps) => {
  versionsProps = props
  return <div data-view="versions">{props.conflictedNotes.map((note) => note.uuid).join(',')}</div>
})
jest.mock('../Preferences/Panes/Conflicts/Conflicts', () => ({
  NoteConflictMergePanel: (props: MergeProps) => {
    mergeProps = props
    return <div data-view="merge">{props.focusCopyUuid}</div>
  },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const tab: Extract<ViewTab, { kind: 'conflict' }> = {
  id: 'conflict:original',
  kind: 'conflict',
  noteUuid: 'original',
  title: 'Plans',
  icon: 'merge',
}

const note = (uuid: string, extra: Partial<{ conflictOf: string; trashed: boolean }> = {}) =>
  ({ uuid, title: uuid, ...extra }) as unknown as SNNote

const setup = (initial: SNNote[]) => {
  let notes = initial
  let notify: (() => void) | undefined
  const closeViewTab = jest.fn()
  const application = {
    items: {
      findItem: (uuid: string) => notes.find((item) => item.uuid === uuid),
      getItems: () => notes,
      addObserver: (_type: unknown, callback: () => void) => {
        notify = callback
        return () => (notify = undefined)
      },
    },
    paneController: { closeViewTab },
  } as unknown as WebApplication
  return {
    application,
    closeViewTab,
    change: (next: SNNote[]) => {
      notes = next
      act(() => notify?.())
    },
  }
}

describe('ConflictTabView', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeAll(async () => {
    initializeI18n()
    await changeLanguage('en-US')
  })

  beforeEach(() => {
    versionsProps = undefined
    mergeProps = undefined
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const render = (application: WebApplication) =>
    act(() => root.render(<ConflictTabView application={application} tab={tab} />))
  const modeButtons = () => [...host.querySelectorAll('[role="tab"]')] as HTMLButtonElement[]

  it('compares the note with its live conflicted copies only', () => {
    const { application, closeViewTab } = setup([
      note('original'),
      note('copy-a', { conflictOf: 'original' }),
      note('copy-trashed', { conflictOf: 'original', trashed: true }),
      note('copy-of-other', { conflictOf: 'other' }),
    ])
    render(application)

    expect(host.querySelector('[data-view="versions"]')?.textContent).toBe('copy-a')
    expect(versionsProps?.currentNote.uuid).toBe('original')
    expect(modeButtons().map((button) => button.textContent)).toEqual(['Compare versions', 'Merge'])
    expect(closeViewTab).not.toHaveBeenCalled()
  })

  it('shows the merge tools in place for the copy being reviewed', () => {
    const { application } = setup([note('original'), note('copy-a', { conflictOf: 'original' })])
    render(application)

    act(() => versionsProps?.onReviewMerge?.('copy-a'))
    expect(host.querySelector('[data-view="versions"]')).toBeNull()
    expect(mergeProps).toEqual({ application, originalUuid: 'original', focusCopyUuid: 'copy-a' })

    act(() => modeButtons()[0].click())
    expect(host.querySelector('[data-view="versions"]')).not.toBeNull()
  })

  it('follows new copies and closes its tab once the last one is resolved', () => {
    const { application, closeViewTab, change } = setup([note('original'), note('copy-a', { conflictOf: 'original' })])
    render(application)

    change([note('original'), note('copy-a', { conflictOf: 'original' }), note('copy-b', { conflictOf: 'original' })])
    expect(host.querySelector('[data-view="versions"]')?.textContent).toBe('copy-a,copy-b')

    change([note('original'), note('copy-a'), note('copy-b', { conflictOf: 'original', trashed: true })])
    expect(closeViewTab).toHaveBeenCalledWith('conflict:original')
    expect(host.innerHTML).toBe('')
  })

  it('closes its tab when the note itself is gone', () => {
    const { application, closeViewTab } = setup([note('copy-a', { conflictOf: 'original' })])
    render(application)

    expect(closeViewTab).toHaveBeenCalledWith('conflict:original')
    expect(host.innerHTML).toBe('')
  })

  it('relabels its views when the language changes', async () => {
    const { application } = setup([note('original'), note('copy-a', { conflictOf: 'original' })])
    render(application)

    await act(() => changeLanguage('pt-PT'))
    try {
      expect(modeButtons().map((button) => button.textContent)).toEqual(['Comparar versões', 'Combinar'])
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})
