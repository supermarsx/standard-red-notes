/** @jest-environment jsdom */

import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import type { ViewTab } from '@/Controllers/PaneController/ViewTab'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import NoteTabBar from './NoteTabBar'

jest.mock('../Icon/Icon', () => () => null)
jest.mock(
  '../Popover/Popover',
  () =>
    ({ open, children }: { open: boolean; children: ReactNode }) => {
      return open ? children : null
    },
)
jest.mock('./PaneLayoutMenu', () => () => null)
jest.mock('@/View/editorBehavior', () => ({ useEditorBehavior: () => ({ hideSingleTab: false }) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const conflictTab = (noteUuid: string, title: string): ViewTab => ({
  id: `conflict:${noteUuid}`,
  kind: 'conflict',
  noteUuid,
  title,
  icon: 'merge',
})

it('titles a conflict tab after its note and never shows a stored English placeholder', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const notes: Record<string, { title: string }> = { titled: { title: 'Budget' }, untitled: { title: '' } }
  const application = {
    items: { findItem: (uuid: string) => notes[uuid] },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const noop = () => undefined
  const closeFollowingTabs = jest.fn()
  const tabLabels = () =>
    Array.from(container.querySelectorAll('[role="tab"]')).map((tab) => tab.getAttribute('aria-label'))

  try {
    act(() => {
      root.render(
        <NoteTabBar
          application={application}
          controllers={[]}
          onSelect={noop}
          onClose={noop}
          viewTabs={[
            // Restored after a restart (workspace state writes 'Conflicts').
            conflictTab('titled', 'Conflicts'),
            // Opened from an untitled note by an older build.
            conflictTab('untitled', 'Conflict'),
            // A stored name is used when the note is not loaded.
            conflictTab('other', 'Imported comparison'),
          ]}
          onSelectViewTab={noop}
          onCloseViewTab={noop}
          onToggleSplit={noop}
          isSplit={false}
          canSplit={false}
          onCloseTab={noop}
          onCloseOtherTabs={noop}
          onCloseTabsToRight={closeFollowingTabs}
          onCloseAllTabs={noop}
        />,
      )
    })
    expect(tabLabels()).toEqual(['Conflicts: Budget', 'Sync conflict', 'Conflicts: Imported comparison'])

    act(() => {
      container.querySelector('[role="tab"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    const menu = container.querySelector('menu')!
    const followingTabs = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      (item) => item.textContent === 'Close following tabs',
    )!
    await act(() => changeLanguage('ar'))
    expect(container.querySelector('menu[aria-label="قائمة سياق علامة التبويب"]')).toBe(menu)
    expect(followingTabs.textContent).toBe('إغلاق علامات التبويب التالية')
    act(() => followingTabs.click())
    expect(closeFollowingTabs).toHaveBeenCalledWith({ kind: 'view', id: 'conflict:titled' })

    await act(() => changeLanguage('pt-PT'))
    const [budget, untitled, imported] = tabLabels()
    expect(budget).toBe('Conflitos: Budget')
    expect(untitled).not.toBe('Sync conflict')
    expect(untitled).not.toMatch(/^Conflicts?$/)
    expect(imported).toBe('Conflitos: Imported comparison')

    // Without an item manager the stored title still names the tab instead of throwing.
    act(() => {
      root.render(
        <NoteTabBar
          application={{} as WebApplication}
          controllers={[]}
          onSelect={noop}
          onClose={noop}
          viewTabs={[conflictTab('titled', 'Budget')]}
          onSelectViewTab={noop}
          onCloseViewTab={noop}
          onToggleSplit={noop}
          isSplit={false}
          canSplit={false}
          onCloseTab={noop}
          onCloseOtherTabs={noop}
          onCloseTabsToRight={noop}
          onCloseAllTabs={noop}
        />,
      )
    })
    expect(tabLabels()).toEqual(['Conflitos: Budget'])
    act(() => {
      root.render(
        <NoteTabBar
          application={application}
          controllers={[]}
          onSelect={noop}
          onClose={noop}
          viewTabs={[
            conflictTab('titled', 'Conflicts'),
            conflictTab('untitled', 'Conflict'),
            conflictTab('other', 'Imported comparison'),
          ]}
          onSelectViewTab={noop}
          onCloseViewTab={noop}
          onToggleSplit={noop}
          isSplit={false}
          canSplit={false}
          onCloseTab={noop}
          onCloseOtherTabs={noop}
          onCloseTabsToRight={noop}
          onCloseAllTabs={noop}
        />,
      )
    })

    await act(() => changeLanguage('de'))
    expect(tabLabels()[0]).toBe('Konflikte: Budget')
    expect(tabLabels()[1]).not.toBe(untitled)
    expect(tabLabels()[1]).not.toMatch(/^(Sync conflict|Conflicts?)$/)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
