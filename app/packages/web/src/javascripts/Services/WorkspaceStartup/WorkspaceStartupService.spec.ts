/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { ApplicationEvent, ContentType, ProtectionEvent } from '@standardrednotes/snjs'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { WorkspaceStartupService } from './WorkspaceStartupService'
import { STARTUP_BEHAVIOR_KEY, STARTUP_VIEW_KEY, WORKSPACE_STATE_KEY } from './workspaceState'

const tick = async () => {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve()
  }
}

describe('workspace startup arbitration', () => {
  let service: WorkspaceStartupService
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })
  afterEach(() => {
    service?.deinit()
    jest.useRealTimers()
  })
  function setup(mode = 'resume') {
    let owner = 'me'
    let observer!: (event: ApplicationEvent) => Promise<void>
    let changed!: () => void
    const values = new Map<string, unknown>([
      [
        WORKSPACE_STATE_KEY,
        {
          version: 1,
          owner: 'me',
          items: [
            { uuid: 'b', kind: 'note' },
            { uuid: 'a', kind: 'file' },
          ],
          views: [
            { kind: 'pane', paneId: AppPaneId.Calendar },
            { kind: 'empty', id: 'empty:4' },
          ],
          activeItemUuid: 'a',
          activeViewId: AppPaneId.Calendar,
        },
      ],
      [STARTUP_BEHAVIOR_KEY, mode],
      [STARTUP_VIEW_KEY, AppPaneId.Dashboard],
    ])
    const item = (uuid: string) => ({
      uuid,
      content_type: uuid === 'a' ? ContentType.TYPES.File : ContentType.TYPES.Note,
    })
    const group = {
      itemControllers: [{ item: item('fallback') }],
      activeItemViewController: undefined as { item: ReturnType<typeof item> } | undefined,
      isOpeningItemController: false,
      addActiveControllerChangeObserver: (callback: () => void) => {
        changed = callback
        return jest.fn()
      },
      createItemController: jest.fn(async (context) => {
        if (!context.canCommit()) {
          throw new Error('canceled')
        }
        const controller = { item: context.note ?? context.file }
        group.itemControllers.push(controller)
        return controller
      }),
      reorderItemControllers: jest.fn((ids: string[]) => {
        group.itemControllers.sort((a, b) => ids.indexOf(a.item.uuid) - ids.indexOf(b.item.uuid))
      }),
      closeItemControllerAfterSaving: jest.fn(async (controller, canContinue) => {
        if (!canContinue()) {
          throw new Error('canceled')
        }
        group.itemControllers = group.itemControllers.filter((entry) => entry !== controller)
        if (group.activeItemViewController === controller) {
          group.activeItemViewController = group.itemControllers[0]
        }
      }),
      setActiveItemController: jest.fn((controller) => {
        group.activeItemViewController = controller
      }),
    }
    group.activeItemViewController = group.itemControllers[0]
    const panes = {
      viewTabs: [],
      activeViewTabId: undefined,
      viewTabInteractionVersion: 0,
      restoreWorkspaceViewTabs: jest.fn(),
      openPaneTab: jest.fn(),
    }
    let onNotes!: (batch: { inserted: { uuid: string }[]; changed: never[]; unerrored: never[] }) => void
    let protectionEvent!: (event: ProtectionEvent) => Promise<void>
    const stopNotes = jest.fn()
    const app = {
      options: { allowNoteSelectionStatePersistence: true },
      protections: {
        isLocked: jest.fn(async () => false),
        addEventObserver: (callback: typeof protectionEvent) => {
          protectionEvent = callback
          return jest.fn()
        },
      },
      isAuthorizedToRenderItem: jest.fn(() => true),
      sessions: { getUser: () => ({ uuid: owner }) },
      getValue: (key: string) => values.get(key),
      setValue: jest.fn((key, value) => values.set(key, value)),
      itemControllerGroup: group,
      paneController: panes,
      itemListController: { hasExplicitSelectionIntent: false, createNewNote: jest.fn().mockResolvedValue(undefined) },
      items: {
        findItem: jest.fn((uuid: string): ReturnType<typeof item> | undefined => item(uuid)),
        addObserver: (_type: string, callback: typeof onNotes) => {
          onNotes = callback
          return stopNotes
        },
      },
      sync: { isDatabaseLoaded: () => true },
      addEventObserver: (callback: typeof observer) => {
        observer = callback
        return jest.fn()
      },
    }
    service = new WorkspaceStartupService(app as unknown as WebApplication)
    return {
      app,
      group,
      panes,
      values,
      notes: (uuid: string) => onNotes({ inserted: [{ uuid }], changed: [], unerrored: [] }),
      protectionEvent,
      stopNotes,
      changed: () => changed(),
      event: (event: ApplicationEvent) => observer(event),
      changeOwner: (value: string) => {
        owner = value
      },
    }
  }
  function loading(mode = 'resume') {
    const state = setup(mode)
    state.app.sync.isDatabaseLoaded = () => false
    state.values.set(WORKSPACE_STATE_KEY, {
      ...(state.values.get(WORKSPACE_STATE_KEY) as object),
      activeItemUuid: 'b',
      activeViewId: undefined,
    })
    return state
  }

  it('opens Explorer only after loading a workspace without saved state', async () => {
    const state = loading()
    state.values.delete(WORKSPACE_STATE_KEY)
    await state.event(ApplicationEvent.LocalDataIncrementalLoad)
    expect(state.panes.openPaneTab).not.toHaveBeenCalled()
    state.app.sync.isDatabaseLoaded = () => true
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.panes.openPaneTab).toHaveBeenCalledWith(AppPaneId.NotesExplorer, false)
  })

  it('opens only the foreground note as it arrives and reconciles once at full load', async () => {
    const state = loading()
    state.app.items.findItem.mockReturnValueOnce(undefined)
    await state.event(ApplicationEvent.LocalDataIncrementalLoad)
    await tick()
    expect(state.group.createItemController).not.toHaveBeenCalled()
    state.notes('b')
    state.notes('b')
    await tick()
    expect(state.group.activeItemViewController?.item.uuid).toBe('b')
    expect(state.group.createItemController).toHaveBeenCalledTimes(1)
    expect(state.group.closeItemControllerAfterSaving).not.toHaveBeenCalled()
    expect(state.panes.restoreWorkspaceViewTabs).not.toHaveBeenCalled()
    expect(state.app.setValue).not.toHaveBeenCalled()
    state.app.sync.isDatabaseLoaded = () => true
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.createItemController).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(16)
    expect(state.group.createItemController).toHaveBeenCalledTimes(2)
    expect(state.panes.openPaneTab).not.toHaveBeenCalled()
    expect(state.group.itemControllers.map((controller) => controller.item.uuid)).toEqual(['b', 'a'])
    service.deinit()
    expect(state.stopNotes).toHaveBeenCalledTimes(1)
  })

  it.each(['locked', 'denied', 'selection', 'disabled', 'view', 'new-note', 'pane', 'file', 'opening'])(
    'skips early restore for %s',
    async (reason) => {
      const state = loading(reason)
      if (reason === 'locked') state.app.protections.isLocked.mockResolvedValue(true)
      if (reason === 'denied') state.app.isAuthorizedToRenderItem.mockReturnValue(false)
      if (reason === 'selection') state.app.itemListController.hasExplicitSelectionIntent = true
      if (reason === 'disabled') state.app.options.allowNoteSelectionStatePersistence = false
      if (reason === 'opening') state.group.isOpeningItemController = true
      if (reason === 'pane' || reason === 'file')
        Object.assign(
          state.values.get(WORKSPACE_STATE_KEY) as object,
          reason === 'pane' ? { activeViewId: AppPaneId.Calendar } : { activeItemUuid: 'a' },
        )
      await state.event(ApplicationEvent.LocalDataIncrementalLoad)
      await tick()
      expect(state.group.createItemController).not.toHaveBeenCalled()
      expect(state.app.setValue).not.toHaveBeenCalled()
    },
  )

  it.each(['lock', 'permission', 'pane', 'account', 'selection', 'dispose'])(
    'invalidates an early open on %s',
    async (reason) => {
      const state = loading()
      let release!: () => void
      state.group.createItemController.mockImplementationOnce(async (context) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return { item: context.note }
      })
      await state.event(ApplicationEvent.LocalDataIncrementalLoad)
      await tick()
      const context = state.group.createItemController.mock.calls[0][0]
      expect(context.canCommit()).toBe(true)
      if (reason === 'lock') await state.protectionEvent(ProtectionEvent.BiometricsSoftLockEngaged)
      if (reason === 'permission') state.app.isAuthorizedToRenderItem.mockReturnValue(false)
      if (reason === 'pane') state.panes.viewTabInteractionVersion++
      if (reason === 'account') state.changeOwner('other')
      if (reason === 'selection') state.app.itemListController.hasExplicitSelectionIntent = true
      if (reason === 'dispose') service.deinit()
      expect(context.canCommit()).toBe(false)
      release()
      await tick()
      expect(state.group.setActiveItemController).not.toHaveBeenCalled()
    },
  )

  it('queues full reconciliation behind a pending foreground open', async () => {
    const state = loading()
    let release!: () => void
    state.group.createItemController.mockImplementationOnce(async (context) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      const controller = { item: context.note }
      state.group.itemControllers.push(controller)
      return controller
    })
    await state.event(ApplicationEvent.LocalDataIncrementalLoad)
    await tick()
    state.app.sync.isDatabaseLoaded = () => true
    await state.event(ApplicationEvent.LocalDataLoaded)
    expect(state.group.createItemController).toHaveBeenCalledTimes(1)
    release()
    await jest.advanceTimersByTimeAsync(20)
    expect(state.group.itemControllers.map((controller) => controller.item.uuid)).toEqual(['b', 'a'])
    expect(state.panes.restoreWorkspaceViewTabs).toHaveBeenCalledTimes(1)
  })

  it('does not open a denied tab during full reconciliation', async () => {
    const state = setup()
    state.app.isAuthorizedToRenderItem.mockImplementation((item?: { uuid: string }) => item?.uuid !== 'a')
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.itemControllers.map((controller) => controller.item.uuid)).toEqual(['b'])
  })

  it('restores all ordered tabs and active view, drains fallback before closing', async () => {
    const state = setup()
    state.changed()
    expect(state.app.setValue).not.toHaveBeenCalled()
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.createItemController.mock.calls[0][0].file.uuid).toBe('a')
    expect(state.group.itemControllers.map((entry) => entry.item.uuid)).toEqual(['b', 'a'])
    expect((state.group.activeItemViewController as { item: { uuid: string } } | undefined)?.item.uuid).toBe('a')
    expect(state.group.closeItemControllerAfterSaving).toHaveBeenCalledTimes(1)
    expect(state.panes.restoreWorkspaceViewTabs).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'empty:4' })]),
      AppPaneId.Calendar,
    )
    expect(state.app.setValue).toHaveBeenCalledWith(WORKSPACE_STATE_KEY, expect.objectContaining({ owner: 'me' }))
  })
  it('waits for an existing opening instead of racing its selection', async () => {
    const state = setup()
    state.group.isOpeningItemController = true
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.createItemController).not.toHaveBeenCalled()
    state.group.isOpeningItemController = false
    await jest.advanceTimersByTimeAsync(500)
    expect(state.group.itemControllers.map((entry) => entry.item.uuid)).toEqual(['b', 'a'])
  })
  it('restores subsequent tabs when the first opening becomes the first active controller', async () => {
    const state = setup()
    state.group.itemControllers = []
    state.group.activeItemViewController = undefined
    state.group.createItemController.mockImplementation(async (context) => {
      if (!context.canCommit()) {
        throw new Error('canceled')
      }
      const controller = { item: context.note ?? context.file }
      state.group.itemControllers.push(controller)
      state.group.activeItemViewController ??= controller
      return controller
    })
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.itemControllers.map((entry) => entry.item.uuid)).toEqual(['b', 'a'])
    expect((state.group.activeItemViewController as { item: { uuid: string } } | undefined)?.item.uuid).toBe('a')
  })
  it('keeps a fallback and the saved workspace when its pending save cannot drain', async () => {
    const state = setup()
    state.group.closeItemControllerAfterSaving.mockRejectedValue(new Error('socket not ready'))
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    expect(state.group.itemControllers.some((entry) => entry.item.uuid === 'fallback')).toBe(true)
    expect(state.app.setValue).not.toHaveBeenCalled()
    expect(state.panes.restoreWorkspaceViewTabs).not.toHaveBeenCalled()
  })
  it('respects explicit selection while a slow tab is opening', async () => {
    const state = setup()
    let release!: () => void
    state.group.createItemController.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { item: { uuid: 'b', content_type: ContentType.TYPES.Note } }
    })
    await state.event(ApplicationEvent.LocalDataLoaded)
    state.app.itemListController.hasExplicitSelectionIntent = true
    release()
    await tick()
    expect(state.panes.restoreWorkspaceViewTabs).not.toHaveBeenCalled()
    expect(state.group.closeItemControllerAfterSaving).not.toHaveBeenCalled()
  })
  it('fences a pending attempt from a different account generation', async () => {
    const state = setup()
    let release!: () => void
    state.group.createItemController.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { item: { uuid: 'b', content_type: ContentType.TYPES.Note } }
    })
    await state.event(ApplicationEvent.LocalDataLoaded)
    state.changeOwner('other')
    await state.event(ApplicationEvent.SignedIn)
    await state.event(ApplicationEvent.LocalDataIncrementalLoad)
    release()
    await tick()
    expect(state.app.setValue).not.toHaveBeenCalled()
    expect(state.panes.restoreWorkspaceViewTabs).not.toHaveBeenCalled()
  })
  it.each(['new-note', 'view'])('honors startup mode %s', async (mode) => {
    const state = setup(mode)
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    if (mode === 'new-note') {
      expect(state.app.itemListController.createNewNote).toHaveBeenCalledWith(
        undefined,
        undefined,
        'editor',
        false,
        expect.any(Function),
      )
    } else {
      expect(state.panes.openPaneTab).toHaveBeenCalledWith(AppPaneId.Dashboard, false)
    }
    expect(state.group.createItemController).not.toHaveBeenCalled()
  })
  it('does not finish or overwrite saved work after disposal', async () => {
    const state = setup()
    state.group.isOpeningItemController = true
    await state.event(ApplicationEvent.LocalDataLoaded)
    service.deinit()
    state.group.isOpeningItemController = false
    await jest.advanceTimersByTimeAsync(1000)
    expect(state.app.setValue).not.toHaveBeenCalled()
    expect(state.group.createItemController).not.toHaveBeenCalled()
  })
  it('does not overwrite another tab workspace when an inactive tab changes or closes', async () => {
    const state = setup()
    await state.event(ApplicationEvent.LocalDataLoaded)
    await tick()
    const newer = { version: 1, owner: 'me', items: [{ uuid: 'newer', kind: 'note' }], views: [] }
    state.values.set(WORKSPACE_STATE_KEY, newer)
    state.app.setValue.mockClear()
    jest.spyOn(document, 'hasFocus').mockReturnValue(false)
    state.group.itemControllers = [{ item: { uuid: 'background', content_type: ContentType.TYPES.Note } }]
    state.changed()
    window.dispatchEvent(new Event('pagehide'))
    service.deinit()
    expect(state.app.setValue).not.toHaveBeenCalled()
    expect(state.values.get(WORKSPACE_STATE_KEY)).toEqual(newer)
  })
})
