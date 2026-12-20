import { ReactNode, useEffect, useRef } from 'react'
import TabList from '@/Components/Tabs/TabList'
import { TabState } from '@/Components/Tabs/useTabState'
import { revealSettingsItem } from './settingsScroll'

export default function SettingsTabBar({ state, children }: { state: TabState; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = strip.current
    const selected = row?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (row && selected) {
      revealSettingsItem(row, selected, 'x')
    }
  }, [state.activeTab])

  return (
    <div
      ref={strip}
      className="border-border bg-default sticky top-0 z-20 mb-4 overflow-x-auto rounded-md border shadow-sm"
    >
      <TabList state={state} className="flex min-w-max">
        {children}
      </TabList>
    </div>
  )
}
