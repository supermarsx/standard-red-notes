import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useState } from 'react'
import { VectorIconNameOrEmoji } from '@standardnotes/snjs'

import { WebApplication } from '@/Application/WebApplication'
import { Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesPane from '@/Components/Preferences/PreferencesComponents/PreferencesPane'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import TabList from '@/Components/Tabs/TabList'
import Tab from '@/Components/Tabs/Tab'
import { AdminClientHealthTab, useHealthSummary } from './AdminClientHealthTab'
import TabPanel from '@/Components/Tabs/TabPanel'
import { useTabState } from '@/Components/Tabs/useTabState'
import Icon from '@/Components/Icon/Icon'
import AdminUsersTab, { LookedUpUser } from './AdminUsersTab'
import AdminGroupsTab from './AdminGroupsTab'
import AdminServerTab from './AdminServerTab'
import AdminAiTab from './AdminAiTab'
import AdminLogsContainer from './AdminLogsContainer'
import AdminSecurityTab from './AdminSecurityTab'
import AdminDiagnosticsTab from './AdminDiagnosticsTab'

type Props = {
  application: WebApplication
}

const ADMIN_TABS: { id: string; titleKey: string; icon: VectorIconNameOrEmoji }[] = [
  { id: 'users', titleKey: 'adminUsers', icon: 'user' },
  { id: 'groups', titleKey: 'adminGroups', icon: 'group' },
  { id: 'server', titleKey: 'adminServer', icon: 'server' },
  { id: 'ai', titleKey: 'adminAi', icon: 'dashboard' },
  { id: 'logs', titleKey: 'adminLogs', icon: 'list-bulleted' },
  { id: 'security', titleKey: 'preferences:security', icon: 'security' },
  { id: 'client-health', titleKey: 'adminClientHealth', icon: 'dashboard' },
  { id: 'diagnostics', titleKey: 'adminDiagnostics', icon: 'info' },
]

/**
 * Admin pane shell: role gate + the "admin role missing on the server" notice,
 * with the actual tooling split into sub-tabs (Users / Groups & roles / Server /
 * Audit log).
 * Each tab's content lives in its own component and loads its data when the tab
 * is opened; only cross-tab state (the looked-up user and the 403 notice) is
 * kept here so it survives tab switches within a session.
 */
const Admin: FunctionComponent<Props> = ({ application }: Props) => {
  const isAdmin = application.featuresController.isAdminUser()

  // True when an admin endpoint answered 403: the client believes this user is
  // an admin, but the session's server-side role claims don't carry the admin
  // role (yet). Surfaced as an inline notice instead of failing silently, and
  // shown regardless of which tab is active.
  const [adminRoleMissingOnServer, setAdminRoleMissingOnServer] = useState(false)

  const noteIfForbidden = useCallback((response: { status?: number }) => {
    if (response.status === 403) {
      setAdminRoleMissingOnServer(true)
    }
  }, [])

  // The looked-up user lives here (not in the Users tab) so it is remembered
  // when switching tabs — inactive tab panels are unmounted.
  const [email, setEmail] = useState('')
  const [user, setUser] = useState<LookedUpUser | undefined>(undefined)

  // The last-selected tab is remembered for as long as the pane stays open.
  const { t } = useTranslation('settings')
  const tabState = useTabState({ defaultTab: 'users' })

  // Back-compat alias for cross-tab jumps: the old top-level `audit` tab was
  // folded into `logs` as a subtab, so a `goToTab('audit')` (still emitted by
  // AdminSecurityTab until its call is retargeted) must land on Logs rather than
  // a now-nonexistent tab id (which would render an empty panel).
  const { setActiveTab } = tabState
  const goToTab = useCallback(
    (tabId: string) => {
      setActiveTab(tabId === 'audit' ? 'logs' : tabId)
    },
    [setActiveTab],
  )

  const health = useHealthSummary(application, isAdmin, noteIfForbidden)
  if (!isAdmin) {
    return (
      <PreferencesPane>
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('admin')}</Title>
            <Text>{t('adminAccessRequired')}</Text>
          </PreferencesSegment>
        </PreferencesGroup>
      </PreferencesPane>
    )
  }

  return (
    <PreferencesPane>
      {adminRoleMissingOnServer && (
        <PreferencesGroup>
          <PreferencesSegment>
            <Title>{t('adminAccessPending')}</Title>
            <Text>{t('adminAccessRefresh')}</Text>
          </PreferencesSegment>
        </PreferencesGroup>
      )}
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('administrator')}</Title>
          <Text>{t('adminPanelHelp')}</Text>
        </PreferencesSegment>
      </PreferencesGroup>

      {health.alerts.length > 0 && (
        <div role="status" className="border-warning bg-warning-faded mb-3 rounded border p-3 text-sm">
          {health.error ? 'Last known alert • ' : ''}
          {health.alerts[0]}{' '}
          <button className="underline" onClick={() => goToTab('client-health')}>
            Review client health ({health.alerts.length})
          </button>
        </div>
      )}
      {/* Sub-tab bar. Built from the raw TabList/Tab primitives (instead of
          TabsContainer, whose `overflow-hidden` wrapper would trap sticky) so
          `position: sticky` actually works: its nearest scrolling ancestor is
          the PreferencesPane's `overflow-y-auto` column, with no overflow-hidden
          box in between. It stays pinned to the top of that scroll container as
          the tab content scrolls under it. */}
      <div className="border-border bg-default sticky top-0 z-20 mb-4 overflow-x-auto rounded-md border shadow-sm">
        <TabList state={tabState} className="flex min-w-max">
          {ADMIN_TABS.map(({ id, titleKey, icon }) => (
            <Tab key={id} id={id} className="inline-flex items-center gap-1.5 whitespace-nowrap first:rounded-tl-md">
              <Icon type={icon} size="medium" />
              {t(titleKey)}
            </Tab>
          ))}
        </TabList>
      </div>

      <div className="bg-default">
        <TabPanel state={tabState} id="users" className="p-6">
          <AdminUsersTab
            application={application}
            noteIfForbidden={noteIfForbidden}
            email={email}
            setEmail={setEmail}
            user={user}
            setUser={setUser}
          />
        </TabPanel>
        <TabPanel state={tabState} id="groups" className="p-6">
          <AdminGroupsTab application={application} noteIfForbidden={noteIfForbidden} />
        </TabPanel>
        <TabPanel state={tabState} id="server" className="p-6">
          <AdminServerTab application={application} noteIfForbidden={noteIfForbidden} />
        </TabPanel>
        <TabPanel state={tabState} id="ai" className="p-6">
          <AdminAiTab application={application} noteIfForbidden={noteIfForbidden} />
        </TabPanel>
        <TabPanel state={tabState} id="logs" className="p-6">
          <AdminLogsContainer application={application} noteIfForbidden={noteIfForbidden} />
        </TabPanel>
        <TabPanel state={tabState} id="security" className="p-6">
          <AdminSecurityTab application={application} noteIfForbidden={noteIfForbidden} goToTab={goToTab} />
        </TabPanel>
        <TabPanel state={tabState} id="client-health" className="p-6">
          <AdminClientHealthTab health={health} />
        </TabPanel>
        <TabPanel state={tabState} id="diagnostics" className="p-6">
          <AdminDiagnosticsTab application={application} noteIfForbidden={noteIfForbidden} />
        </TabPanel>
      </div>
    </PreferencesPane>
  )
}

export default observer(Admin)
