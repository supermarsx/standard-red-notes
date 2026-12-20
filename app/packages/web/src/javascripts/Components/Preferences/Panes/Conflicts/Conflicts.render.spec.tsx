/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import { toastStore, ToastType } from '@standardrednotes/toast'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { getSelectionAIAvailability } from '@/Assistant/selectionActions'
import Conflicts from './Conflicts'
import { runAiConflictMerge } from './conflictMerge'
import { loadConflictAiSettings, saveConflictAiSettings } from './conflictAiSettings'
import { ConflictResolutionError, useConflicts } from './useConflicts'

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: () => null,
}))
jest.mock('./useConflicts', () => ({ ...jest.requireActual('./useConflicts'), useConflicts: jest.fn() }))
jest.mock('@/Components/RevisionHistoryModal/RevisionDiffView', () => () => null)
jest.mock('@/Assistant/selectionActions', () => ({
  getSelectionAIAvailability: jest.fn().mockReturnValue({ available: false }),
}))
jest.mock('./conflictMerge', () => ({ runAiConflictMerge: jest.fn() }))
jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('opens a short wording choice in an editable draft and applies only after confirmation', async () => {
  initializeI18n()
  await changeLanguage('en-US')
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
  let finishSave!: () => void
  const saveMerged = jest
    .fn()
    .mockRejectedValueOnce(new ConflictResolutionError('conflictMergedPending'))
    .mockReturnValue(
      new Promise<void>((resolve) => {
        finishSave = resolve
      }),
    )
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
  const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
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
    const pendingToast = toastStore.get()[0]
    expect(pendingToast).toMatchObject({
      type: ToastType.Error,
      message: 'The merged revision is still pending. Both versions were kept.',
    })
    const draft = host.querySelector('textarea')
    await act(() => changeLanguage('fr'))
    expect(host.querySelector('textarea')).toBe(draft)
    expect(toastStore.get()[0]).toMatchObject({
      id: pendingToast.id,
      message: 'La révision fusionnée est toujours en attente. Les deux versions ont été conservées.',
    })

    toastStore.set([])
    await act(async () => button('conflictSaveMerged').click())
    expect(saveMerged).toHaveBeenCalledTimes(2)
    expect(toastStore.get()).toEqual([])
    await act(async () => finishSave())
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ type: ToastType.Success, message: 'Note fusionnée enregistrée.' }),
    ])
    const savedToastId = toastStore.get()[0].id
    await act(() => changeLanguage('zh-CN'))
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ id: savedToastId, type: ToastType.Success, message: '已保存合并后的笔记。' }),
    ])
  } finally {
    log.mockRestore()
    await act(async () => root.unmount())
    host.remove()
    toastStore.set([])
    await changeLanguage('en-US')
  }
})

it('localizes a rejected AI draft and preserves both versions for a manual merge', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const original = {
    uuid: 'original',
    title: 'Plans',
    text: 'Original paragraph',
    noteType: NoteType.Plain,
    payload: {},
    content: {},
  } as unknown as SNNote
  const copy = { ...original, uuid: 'copy', conflictOf: original.uuid, text: 'Different paragraph' } as SNNote
  const saveMerged = jest.fn()
  jest.mocked(useConflicts).mockReturnValue({
    pairs: [{ id: copy.uuid, original, conflictedCopy: copy }],
    count: 1,
    clientStrategy: 'ask',
    saveMerged,
  } as unknown as ReturnType<typeof useConflicts>)
  jest.mocked(getSelectionAIAvailability).mockReturnValue({ available: true })
  jest.mocked(runAiConflictMerge).mockResolvedValueOnce(null)
  const previousSettings = loadConflictAiSettings()
  saveConflictAiSettings({ enabled: true, autoApply: false })

  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    await act(() => root.render(<Conflicts application={{ getItemTags: () => [] } as unknown as WebApplication} />))
    const button = [...host.querySelectorAll('button')].find((item) => item.textContent === 'conflictAiMerge')!
    await act(async () => button.click())
    const draft = host.querySelector('textarea')!
    expect(draft.value).toContain(original.text)
    expect(draft.value).toContain(copy.text)
    const toastId = toastStore.get()[0].id

    await act(() => changeLanguage('ko'))
    expect(host.querySelector('textarea')).toBe(draft)
    expect(toastStore.get()).toEqual([
      expect.objectContaining({
        id: toastId,
        type: ToastType.Error,
        message: 'AI 병합 결과를 사용할 수 없습니다. 두 버전을 수동으로 병합하세요.',
      }),
    ])
    expect(saveMerged).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    host.remove()
    toastStore.set([])
    saveConflictAiSettings(previousSettings)
    jest.mocked(getSelectionAIAvailability).mockReturnValue({ available: false })
    await changeLanguage('en-US')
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
    expect(
      Array.from(host.querySelectorAll('input[type="checkbox"]'), (input) => input.getAttribute('aria-label')),
    ).toEqual(['conflictAutoResolve', 'conflictAiEnable', 'conflictAiAutoApply'])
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
