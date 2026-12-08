/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import Conflicts from './Conflicts'
import { useConflicts } from './useConflicts'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: () => null,
}))
jest.mock('./useConflicts', () => ({ ...jest.requireActual('./useConflicts'), useConflicts: jest.fn() }))
jest.mock('@/Components/RevisionHistoryModal/RevisionDiffView', () => () => null)
jest.mock('@/Assistant/selectionActions', () => ({ getSelectionAIAvailability: () => ({ available: false }) }))
jest.mock('@standardnotes/toast', () => ({ addToast: jest.fn(), ToastType: { Success: 'success', Error: 'error' } }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('opens a short wording choice in an editable draft and applies only after confirmation', async () => {
  const original = {
    uuid: 'original',
    title: 'Plans',
    text: 'Book a trip to Rome on Friday.\nBring a bag.',
    noteType: NoteType.Plain,
    payload: {},
    content: {},
  } as unknown as SNNote
  const copy = {
    ...original,
    uuid: 'copy',
    conflictOf: original.uuid,
    text: 'Book a trip to Oslo on Friday.\nBring a bag.',
    payload: {},
  } as SNNote
  const pair = { id: copy.uuid, original, conflictedCopy: copy }
  const saveMerged = jest.fn().mockResolvedValue(undefined)
  jest.mocked(useConflicts).mockReturnValue({
    pairs: [pair],
    count: 1,
    clientStrategy: 'ask',
    saveMerged,
  } as unknown as ReturnType<typeof useConflicts>)

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!
  try {
    await act(async () =>
      root.render(<Conflicts application={{ getItemTags: () => [] } as unknown as WebApplication} />),
    )
    await act(async () => button('Oslo').click())
    expect(host.querySelector('textarea')?.value).toBe(`Plans\n${copy.text}`)
    expect(saveMerged).not.toHaveBeenCalled()

    await act(async () => button('conflictDraftAppendCopy').click())
    expect(host.querySelector('textarea')?.value).toBe(`Plans\n${original.text}\n\n${copy.text}`)
    expect(saveMerged).not.toHaveBeenCalled()

    await act(async () => button('conflictDraftUseCopy').click())
    await act(async () => button('conflictSaveMerged').click())
    expect(saveMerged).toHaveBeenCalledWith(pair, 'Plans', copy.text)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('opens a conflict group in its own tab and closes Settings', async () => {
  const original = {
    uuid: 'original',
    title: 'Plans',
    text: 'One',
    noteType: NoteType.Plain,
    payload: {},
    content: {},
  } as unknown as SNNote
  const copy = { ...original, uuid: 'copy', conflictOf: original.uuid, text: 'Two', payload: {} } as SNNote
  const orphan = { ...original, uuid: 'orphan', conflictOf: 'gone', text: 'Three', payload: {} } as SNNote
  jest.mocked(useConflicts).mockReturnValue({
    pairs: [
      { id: copy.uuid, original, conflictedCopy: copy },
      { id: orphan.uuid, original: undefined, conflictedCopy: orphan },
    ],
    count: 2,
    clientStrategy: 'ask',
  } as unknown as ReturnType<typeof useConflicts>)
  const closePreferences = jest.fn()
  const openConflictTab = jest.fn()
  const application = {
    getItemTags: () => [],
    preferencesController: { closePreferences },
    paneController: { openConflictTab },
  } as unknown as WebApplication

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const openButtons = () =>
    [...host.querySelectorAll('button')].filter((item) => item.textContent === 'conflictOpenInNewTab')
  try {
    await act(async () => root.render(<Conflicts application={application} />))
    // Only the group whose original survives can be shown as a note conflict tab.
    expect(openButtons()).toHaveLength(1)

    await act(async () => openButtons()[0].click())
    expect(closePreferences).toHaveBeenCalledTimes(1)
    expect(openConflictTab).toHaveBeenCalledWith('original', 'Plans')
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
