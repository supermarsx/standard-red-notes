import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import {
  readWorkspaceState,
  readNamedWorkspaces,
  serializeWorkspaceState,
  startupBehavior,
  startupView,
  type WorkspaceState,
} from './workspaceState'
import { SETTINGS_TAB_ID } from '@/Controllers/PaneController/ViewTab'

describe('workspace resume metadata', () => {
  it('defaults to all-tab resume and a valid startup view', () => {
    expect(startupBehavior(undefined)).toBe('resume')
    expect(startupBehavior('old-setting')).toBe('resume')
    expect(startupView('invalid')).toBe(AppPaneId.NotesExplorer)
  })
  it('rejects another account and malformed versions', () => {
    expect(readWorkspaceState({ version: 1, owner: 'other', items: [], views: [] }, 'me')).toBeUndefined()
    expect(readWorkspaceState({ version: 2, owner: 'me', items: [], views: [] }, 'me')).toBeUndefined()
  })
  it('only loads bounded named snapshots belonging to the current account', () => {
    const state = { version: 1, owner: 'me', items: [{ uuid: 'first', kind: 'note', text: 'private' }], views: [] }
    const snapshots = readNamedWorkspaces(
      [
        { id: 'foreign', name: 'Other', state: { ...state, owner: 'other' } },
        { id: 'mine', name: ' Desk ', state },
        { id: 'mine', name: 'Duplicate', state },
      ],
      'me',
    )
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]).toMatchObject({
      id: 'mine',
      name: 'Desk',
      state: { items: [{ uuid: 'first', kind: 'note' }] },
    })
    expect(JSON.stringify(snapshots)).not.toContain('private')
  })
  it('keeps Settings session-local and restores the selected note after relaunch', () => {
    const state: WorkspaceState = {
      version: 1,
      owner: 'me',
      items: [{ uuid: 'note', kind: 'note' }],
      views: [{ id: SETTINGS_TAB_ID, kind: 'settings', title: 'Settings', icon: 'tune' }],
      activeItemUuid: 'note',
      activeViewId: SETTINGS_TAB_ID,
    }
    expect(readWorkspaceState(serializeWorkspaceState(state), 'me')).toMatchObject({
      activeItemUuid: 'note',
      activeViewId: undefined,
      views: [],
    })
  })
  it('preserves ordered notes, files, view and empty tabs without storing titles or text', () => {
    const state = readWorkspaceState(
      {
        version: 1,
        owner: 'me',
        items: [
          { uuid: 'b', kind: 'note', text: 'secret' },
          { uuid: 'a', kind: 'file' },
          { uuid: 'b', kind: 'note' },
        ],
        views: [
          { kind: 'pane', paneId: AppPaneId.Calendar, title: 'secret' },
          { kind: 'empty', id: 'empty:5' },
          { kind: 'empty', id: 'empty:999999999999999999999' },
          { kind: 'pane', paneId: 'unsafe' },
        ],
        activeItemUuid: 'a',
        activeViewId: AppPaneId.Calendar,
      },
      'me',
    )!
    expect(state.items.map((item) => item.uuid)).toEqual(['b', 'a'])
    expect(state.views.map((view) => view.id)).toEqual([AppPaneId.Calendar, 'empty:5'])
    const stored = serializeWorkspaceState(state)
    expect(JSON.stringify(stored)).not.toContain('secret')
    expect(JSON.stringify(stored)).not.toContain('title')
    expect(readWorkspaceState(stored, 'me')).toEqual(state)
  })
})
