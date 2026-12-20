/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { dismissToast, toastStore } from '@standardrednotes/toast'
import { ContentType, type SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  conflictToastActions,
  conflictWarningForNote,
  describeConflictWarning,
  useConflictWarnings,
} from './useConflictWarnings'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  dismissToast: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The conflict toast used to be suppressed entirely when the original note was gone,
 * which silenced the one case where the user most needs telling: their note vanished
 * and the only surviving copy of their work is the conflicted duplicate.
 */
beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

describe('describeConflictWarning', () => {
  it('tells the user their work was recovered when the original is gone', () => {
    const { title, message } = describeConflictWarning(false)

    expect(title).toEqual('Note recovered from a conflict')
    expect(message).toContain('no longer exists')
    expect(message).toContain('kept as a new copy')
    // It must not claim a server version was kept — that note does not exist.
    expect(message).not.toContain('server')
  })

  it('keeps the ordinary two-copies wording when the original survives', () => {
    const { title, message } = describeConflictWarning(true)

    expect(title).toEqual('Sync conflict')
    expect(message).toContain('both kept as separate copies')
  })

  it('points the user to the same place in both cases', () => {
    expect(describeConflictWarning(true).message).toContain('Settings → Sync')
    expect(describeConflictWarning(false).message).toContain('Settings → Sync')
  })
})

describe('conflictWarningForNote', () => {
  const copy = { uuid: 'copy-uuid', conflictOf: 'original-uuid' }

  it('WARNS when the original no longer exists — the case that used to be skipped', () => {
    const warning = conflictWarningForNote(copy, false, false)

    expect(warning).toBeDefined()
    expect(warning?.().title).toEqual('Note recovered from a conflict')
  })

  it('warns for an ordinary conflict whose original survives', () => {
    const warning = conflictWarningForNote(copy, true, false)

    expect(warning).toBeDefined()
    expect(warning?.().title).toEqual('Sync conflict')
  })

  it('stays silent for a note that is not a conflicted copy', () => {
    expect(conflictWarningForNote({ uuid: 'plain-uuid' }, false, false)).toBeUndefined()
  })

  it('stays silent for a copy it has already warned about, missing original included', () => {
    expect(conflictWarningForNote(copy, true, true)).toBeUndefined()
    expect(conflictWarningForNote(copy, false, true)).toBeUndefined()
  })
})

it('retranslates the open conflict notice and preserves its review actions', async () => {
  const original = { uuid: 'original-uuid', title: 'Budget', content_type: ContentType.TYPES.Note, protected: true }
  const copy = { uuid: 'copy-uuid', conflictOf: original.uuid }
  const unsubscribe = jest.fn()
  type Emit = (emission: { changed: (typeof copy)[]; inserted: (typeof copy)[] }) => void
  const application = {
    items: {
      streamItems: jest.fn((_contentType: string, _emit: Emit) => unsubscribe),
      findItem: jest.fn(() => original),
    },
    clientSyncDiagnostics: { record: jest.fn() },
    preferencesController: { openSyncConflicts: jest.fn() },
    paneController: { openConflictTab: jest.fn() },
  }
  function Watcher() {
    useConflictWarnings(application as unknown as WebApplication)
    return null
  }
  const root = createRoot(document.createElement('div'))
  try {
    act(() => root.render(createElement(Watcher)))
    const [, emit] = application.items.streamItems.mock.calls[0]
    emit({ changed: [], inserted: [copy] })
    const [toast] = toastStore.get()
    expect(toast.title).toBe('Sync conflict')

    await changeLanguage('pt-PT')
    expect(toastStore.get()).toHaveLength(1)
    const [translated] = toastStore.get()
    expect(translated.id).toBe(toast.id)
    expect(translated.title).toBe('Conflito de sincronização')
    expect(translated.message).toContain('guardadas em cópias separadas')
    expect(translated.actions?.map((action) => action.label)).toEqual(['Rever', 'Abrir num novo separador'])

    translated.actions?.[0].handler(translated.id)
    translated.actions?.[1].handler(translated.id)
    expect(application.preferencesController.openSyncConflicts).toHaveBeenCalledWith(copy.uuid)
    expect(application.paneController.openConflictTab).toHaveBeenCalledWith(original.uuid, original.title)
    expect(application.items.streamItems).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    toastStore.set([])
    await changeLanguage('en-US')
  }
})

describe('conflictToastActions', () => {
  const application = () => ({
    preferencesController: { openSyncConflicts: jest.fn() },
    paneController: { openConflictTab: jest.fn() },
  })

  it('offers to open the note conflict tab when the original survives', async () => {
    const app = application()
    const original = { uuid: 'original-uuid', title: 'Budget' } as SNNote
    const actions = conflictToastActions(
      app as unknown as Pick<WebApplication, 'preferencesController' | 'paneController'>,
      'copy-uuid',
      original,
      'Review',
    )

    expect(actions.map((action) => action.label)).toEqual(['Review', 'Open in new tab'])

    actions[1].handler('toast-1')
    expect(app.paneController.openConflictTab).toHaveBeenCalledWith('original-uuid', 'Budget')
    expect(app.preferencesController.openSyncConflicts).not.toHaveBeenCalled()
    expect(dismissToast).toHaveBeenCalledWith('toast-1')

    actions[0].handler('toast-2')
    expect(app.preferencesController.openSyncConflicts).toHaveBeenCalledWith('copy-uuid')

    await changeLanguage('pt-PT')
    try {
      expect(conflictToastActions(app as never, 'copy-uuid', original, 'Rever')[1].label).toBe(
        'Abrir num novo separador',
      )
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('offers only the Settings review for a recovered copy whose original is gone', () => {
    const actions = conflictToastActions(application() as never, 'copy-uuid', undefined, 'Review')

    expect(actions.map((action) => action.label)).toEqual(['Review'])
  })
})
