import { type ComponentProps, FunctionComponent, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isErrorResponse } from '@standardrednotes/snjs'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import Icon from '@/Components/Icon/Icon'
import TabList from '@/Components/Tabs/TabList'
import Tab from '@/Components/Tabs/Tab'
import TabPanel from '@/Components/Tabs/TabPanel'
import { useTabState } from '@/Components/Tabs/useTabState'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import applicationI18n from '@/Internationalization/i18n'
import { confirmDialog } from '@standardrednotes/ui-services'
import { escapeHtmlString } from '@standardrednotes/utils'
import { rolePickerOptions, toggleRoleName } from './adminGroupsUi'
import AdminPoliciesTab from './AdminPoliciesTab'
import {
  AdminRole,
  PermissionCatalogEntry,
  RoleHolders,
  RoleSetResolution,
  canonicalRoleLabel,
  canonicalRoleDescription,
  internalRoleName,
  conferrableRoleNames,
  filterPermissionNames,
  groupPermissionsByCategory,
  permissionLabel,
  permissionPickerOptions,
  permissionSetsEqual,
  togglePermissionName,
} from './adminRolesUi'

type AdminGroup = {
  uuid: string
  name: string
  description: string | null
  roleNames: string[]
}

type GroupMember = {
  uuid: string
  email: string | null
}

type EffectivePermissions = {
  userUuid: string
  directRoleNames: string[]
  groupRoleNames: string[]
  effectiveRoleNames: string[]
  effectivePermissionNames: string[]
}

/** Always-visible badge for a role/permission chip. */
const Chip: FunctionComponent<{ name: string; title?: string }> = ({ name, title }) => (
  <span
    title={title}
    className="bg-info-backdrop text-foreground rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
  >
    {name}
  </span>
)

/** Clickable on/off chip used by the role & permission pickers. */
const ToggleChip: FunctionComponent<{ name: string; selected: boolean; title?: string; onToggle: () => void }> = ({
  name,
  selected,
  title,
  onToggle,
}) => (
  <button
    type="button"
    aria-pressed={selected}
    title={title}
    onClick={onToggle}
    className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
      selected ? 'border-info bg-info text-info-contrast' : 'border-border text-text hover:bg-contrast bg-transparent'
    }`}
  >
    {name}
  </button>
)

const LabeledInput = ({ label, ...props }: ComponentProps<typeof DecoratedInput> & { label?: string }) => {
  const id = useId()
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label ?? props.placeholder}
      </label>
      <DecoratedInput {...props} id={id} />
    </>
  )
}

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

const roleDescriptionKeys: Readonly<Record<string, string>> = {
  ADMIN_USER: 'adminGroupAdminHelp',
  FULL_USER: 'adminGroupFullHelp',
  CORE_USER: 'adminGroupCoreHelp',
  VAULTS_USER: 'adminGroupVaultsHelp',
}

const notificationText = applicationI18n.getFixedT(null, 'settings')

const AdminGroupsTab: FunctionComponent<Props> = ({ application, noteIfForbidden }) => {
  const { t, i18n } = useTranslation(['settings', 'account', 'common', 'editor'])
  const language = i18n.resolvedLanguage
  const formatNames = useMemo(() => new Intl.ListFormat(language, { type: 'unit', style: 'short' }), [language])
  const roleLabel = useCallback((name: string, label?: string) => canonicalRoleLabel(name, t, label || name), [t])
  const categoryLabel = useCallback(
    (category: string) => t(`adminGroupCategory_${category}`, { defaultValue: category }),
    [t],
  )
  // Second-level tabs inside this pane, subordinate to the main admin sub-tab
  // bar: split the (heavy) role-management and group-management surfaces.
  const subTab = useTabState({ defaultTab: 'roles' })

  // ---- Groups state ---------------------------------------------------------
  const [availableRoles, setAvailableRoles] = useState<string[]>([])
  const [groups, setGroups] = useState<AdminGroup[]>([])
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [newGroupDescription, setNewGroupDescription] = useState('')
  const [newGroupRoles, setNewGroupRoles] = useState<string[]>([])
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [editingRolesUuid, setEditingRolesUuid] = useState<string | null>(null)
  const [selectedGroupUuid, setSelectedGroupUuid] = useState<string | null>(null)
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [newMemberUuid, setNewMemberUuid] = useState('')

  // ---- Roles state ----------------------------------------------------------
  const [roles, setRoles] = useState<AdminRole[]>([])
  const [permissionCatalogNames, setPermissionCatalogNames] = useState<string[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [editingRoleUuid, setEditingRoleUuid] = useState<string | null>(null)
  const [draftPermissions, setDraftPermissions] = useState<string[]>([])
  const [editorSearch, setEditorSearch] = useState('')
  const [savingRole, setSavingRole] = useState(false)
  // Role inspector: role uuid -> who holds it. Loaded for all roles up-front so
  // the Roles table can show the "who has it" counts.
  const [holders, setHolders] = useState<Record<string, RoleHolders>>({})

  // ---- Permission catalog browser ------------------------------------------
  const [catalog, setCatalog] = useState<PermissionCatalogEntry[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogCategory, setCatalogCategory] = useState<string>('')

  // ---- Effective-permissions simulator -------------------------------------
  const [simRoles, setSimRoles] = useState<string[]>([])
  const [simResult, setSimResult] = useState<RoleSetResolution | null>(null)
  const [simLoading, setSimLoading] = useState(false)
  const [testEmail, setTestEmail] = useState('')
  const [testResult, setTestResult] = useState<EffectivePermissions | null>(null)
  const [testLoading, setTestLoading] = useState(false)

  // ---- Loaders --------------------------------------------------------------
  const loadRoles = useCallback(async () => {
    setRolesLoading(true)
    try {
      const response = await application.legacyApi.adminListRolesWithPermissions()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        return
      }
      const data = (response as { data?: { roles?: AdminRole[]; permissions?: string[] } }).data
      setRoles(data?.roles ?? [])
      setPermissionCatalogNames(data?.permissions ?? [])
    } catch (error) {
      console.error(error)
    } finally {
      setRolesLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true)
    try {
      const response = await application.legacyApi.adminGetPermissionCatalog()
      if (isErrorResponse(response)) {
        noteIfForbidden(response)
        return
      }
      const data = (response as { data?: { permissions?: PermissionCatalogEntry[] } }).data
      setCatalog(data?.permissions ?? [])
    } catch (error) {
      console.error(error)
    } finally {
      setCatalogLoading(false)
    }
  }, [application, noteIfForbidden])

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true)
    try {
      const [rolesResponse, groupsResponse] = await Promise.all([
        application.legacyApi.adminGetAvailableRoles(),
        application.legacyApi.adminListGroups(),
      ])
      if (!isErrorResponse(rolesResponse)) {
        const data = (rolesResponse as { data?: { roleNames?: string[] } }).data
        setAvailableRoles(data?.roleNames ?? [])
      } else {
        noteIfForbidden(rolesResponse)
      }
      if (!isErrorResponse(groupsResponse)) {
        const data = (groupsResponse as { data?: { groups?: AdminGroup[] } }).data
        setGroups(data?.groups ?? [])
      } else {
        noteIfForbidden(groupsResponse)
      }
    } catch (error) {
      console.error(error)
    } finally {
      setGroupsLoading(false)
    }
  }, [application, noteIfForbidden])

  useEffect(() => {
    void loadRoles()
    void loadCatalog()
    void loadGroups()
  }, [loadRoles, loadCatalog, loadGroups])

  // ---- Role editor ----------------------------------------------------------
  const beginEditingRole = useCallback((role: AdminRole) => {
    setEditingRoleUuid(role.uuid)
    setDraftPermissions([...role.permissionNames])
    setEditorSearch('')
  }, [])

  const saveRolePermissions = useCallback(
    async (role: AdminRole) => {
      setSavingRole(true)
      try {
        const response = await application.legacyApi.adminSetRolePermissions(role.uuid, draftPermissions)
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          const reason = response.data?.error?.message
          addLocalizedToast({ type: ToastType.Error }, () => {
            if (response.status === 403) {
              return { message: notificationText('adminUserActionRequiresAdmin') }
            }
            if (reason === 'Could not set role permissions: role not found.') {
              return {
                message: notificationText('adminGroupUnknownRoles', {
                  roles: canonicalRoleLabel(role.name, notificationText, role.label || role.name),
                }),
              }
            }
            const key = reason?.startsWith('Could not set role permissions: unknown permission(s):')
              ? 'adminGroupRoleUnknownPermissions'
              : 'adminGroupRoleSaveError'
            return { message: notificationText(key) }
          })
          return
        }
        addLocalizedToast({ type: ToastType.Success }, () => ({
          message: notificationText('adminGroupRoleSaved', {
            role: canonicalRoleLabel(role.name, notificationText, role.label || role.name),
          }),
        }))
        setEditingRoleUuid(null)
        await Promise.all([loadRoles(), loadCatalog()])
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupRoleSaveError') }))
      } finally {
        setSavingRole(false)
      }
    },
    [application, draftPermissions, loadRoles, loadCatalog, noteIfForbidden],
  )

  // Load holder counts for every role in parallel so the Roles table can show a
  // "who has it" column without a per-row click. Best-effort: a failed role is
  // simply left without counts. Merges into the same `holders` map the inspector
  // uses, so the group chips stay available.
  const loadAllRoleHolders = useCallback(
    async (rolesToLoad: AdminRole[]) => {
      try {
        const results = await Promise.all(
          rolesToLoad.map(async (role) => {
            const response = await application.legacyApi.adminGetRoleHolders(role.uuid)
            if (isErrorResponse(response)) {
              return null
            }
            const data = (response as { data?: RoleHolders }).data
            return data ? { uuid: role.uuid, holders: data } : null
          }),
        )
        setHolders((current) => {
          const next = { ...current }
          for (const result of results) {
            if (result) {
              next[result.uuid] = result.holders
            }
          }
          return next
        })
      } catch (error) {
        console.error(error)
      }
    },
    [application],
  )

  // Refresh holder counts whenever the role list (re)loads.
  useEffect(() => {
    if (roles.length > 0) {
      void loadAllRoleHolders(roles)
    }
  }, [roles, loadAllRoleHolders])

  // ---- Simulator ------------------------------------------------------------
  const runSimulation = useCallback(
    async (nextRoles: string[]) => {
      if (nextRoles.length === 0) {
        setSimResult(null)
        return
      }
      setSimLoading(true)
      try {
        const response = await application.legacyApi.adminResolveRoleSetPermissions(nextRoles)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupResolveError') }))
          return
        }
        const data = response as { data?: RoleSetResolution }
        setSimResult(data.data ?? null)
      } catch (error) {
        console.error(error)
      } finally {
        setSimLoading(false)
      }
    },
    [application],
  )

  const toggleSimRole = useCallback(
    (roleName: string) => {
      setSimRoles((current) => {
        const next = current.includes(roleName) ? current.filter((name) => name !== roleName) : [...current, roleName]
        void runSimulation(next)
        return next
      })
    },
    [runSimulation],
  )

  const testUser = useCallback(async () => {
    const email = testEmail.trim()
    if (!email) {
      return
    }
    setTestLoading(true)
    setTestResult(null)
    try {
      const lookup = await application.legacyApi.adminLookupUser(email)
      if (isErrorResponse(lookup)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserLookupMissing') }))
        return
      }
      const uuid = (lookup as { data?: { uuid?: string } }).data?.uuid
      if (!uuid) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminUserLookupMissing') }))
        return
      }
      const response = await application.legacyApi.adminGetUserEffectivePermissions(uuid)
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupEffectiveError') }))
        return
      }
      const data = response as { data?: EffectivePermissions }
      setTestResult(data.data ?? null)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupUserTestError') }))
    } finally {
      setTestLoading(false)
    }
  }, [application, testEmail])

  // ---- Group handlers (unchanged behaviour) --------------------------------
  const createGroup = useCallback(async () => {
    if (!newGroupName.trim()) {
      return
    }
    setCreatingGroup(true)
    try {
      const response = await application.legacyApi.adminCreateGroup(
        newGroupName.trim(),
        newGroupDescription.trim() === '' ? null : newGroupDescription.trim(),
        newGroupRoles,
      )
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupCreateError') }))
        return
      }
      setNewGroupName('')
      setNewGroupDescription('')
      setNewGroupRoles([])
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: notificationText('adminGroupCreated') }))
      await loadGroups()
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupCreateError') }))
    } finally {
      setCreatingGroup(false)
    }
  }, [application, newGroupName, newGroupDescription, newGroupRoles, loadGroups])

  const deleteGroup = useCallback(
    async (group: AdminGroup) => {
      const confirmed = await confirmDialog({
        title: () => i18n.t('settings:adminGroupDelete'),
        text: () => i18n.t('settings:adminGroupDeleteConfirm', { group: escapeHtmlString(group.name) }),
        confirmButtonText: () => i18n.t('settings:adminGroupDelete'),
        cancelButtonText: () => i18n.t('common:cancel'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed) {
        return
      }
      try {
        const response = await application.legacyApi.adminDeleteGroup(group.uuid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupDeleteError') }))
          return
        }
        if (selectedGroupUuid === group.uuid) {
          setSelectedGroupUuid(null)
          setGroupMembers([])
        }
        if (editingRolesUuid === group.uuid) {
          setEditingRolesUuid(null)
        }
        await loadGroups()
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupDeleteError') }))
      }
    },
    [application, loadGroups, selectedGroupUuid, editingRolesUuid, i18n],
  )

  const toggleGroupRole = useCallback(
    async (group: AdminGroup, roleName: string, enabled: boolean) => {
      const nextRoles = toggleRoleName(group.roleNames, roleName, enabled)
      setGroups((current) => current.map((g) => (g.uuid === group.uuid ? { ...g, roleNames: nextRoles } : g)))
      try {
        const response = await application.legacyApi.adminSetGroupRoles(group.uuid, nextRoles)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminGroupRolesSaveError'),
          }))
          await loadGroups()
        }
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupRolesSaveError') }))
        await loadGroups()
      }
    },
    [application, loadGroups],
  )

  const loadGroupMembers = useCallback(
    async (groupUuid: string) => {
      setSelectedGroupUuid(groupUuid)
      setMembersLoading(true)
      try {
        const response = await application.legacyApi.adminListGroupMembers(groupUuid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminGroupMembersLoadError'),
          }))
          return
        }
        const data = (response as { data?: { members?: GroupMember[] } }).data
        setGroupMembers(data?.members ?? [])
      } catch (error) {
        console.error(error)
      } finally {
        setMembersLoading(false)
      }
    },
    [application],
  )

  const addMember = useCallback(async () => {
    if (!selectedGroupUuid || !newMemberUuid.trim()) {
      return
    }
    try {
      const response = await application.legacyApi.adminAddUserToGroup(selectedGroupUuid, newMemberUuid.trim())
      if (isErrorResponse(response)) {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupMemberInvalid') }))
        return
      }
      setNewMemberUuid('')
      await loadGroupMembers(selectedGroupUuid)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: notificationText('adminGroupMemberAddError') }))
    }
  }, [application, selectedGroupUuid, newMemberUuid, loadGroupMembers])

  const removeMember = useCallback(
    async (memberUuid: string) => {
      if (!selectedGroupUuid) {
        return
      }
      try {
        const response = await application.legacyApi.adminRemoveUserFromGroup(selectedGroupUuid, memberUuid)
        if (isErrorResponse(response)) {
          addLocalizedToast({ type: ToastType.Error }, () => ({
            message: notificationText('adminGroupMemberRemoveError'),
          }))
          return
        }
        await loadGroupMembers(selectedGroupUuid)
      } catch (error) {
        console.error(error)
        addLocalizedToast({ type: ToastType.Error }, () => ({
          message: notificationText('adminGroupMemberRemoveError'),
        }))
      }
    },
    [application, selectedGroupUuid, loadGroupMembers],
  )

  // ---- Derived values -------------------------------------------------------
  const groupRolePickerBase = useMemo(() => conferrableRoleNames(availableRoles, roles), [availableRoles, roles])

  const catalogCategories = useMemo(() => {
    const set = new Set<string>()
    for (const entry of catalog) {
      set.add(entry.category)
    }
    return Array.from(set).sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), language))
  }, [catalog, categoryLabel, language])

  const filteredCatalog = useMemo(() => {
    const needle = catalogSearch.trim().toLowerCase()
    return catalog.filter((entry) => {
      if (catalogCategory && entry.category !== catalogCategory) {
        return false
      }
      if (needle.length === 0) {
        return true
      }
      return (
        entry.name.toLowerCase().includes(needle) ||
        permissionLabel(entry.name).toLowerCase().includes(needle) ||
        entry.grantedByRoleNames.some(
          (roleName) =>
            internalRoleName(roleName).toLowerCase().includes(needle) ||
            roleLabel(roleName).toLowerCase().includes(needle),
        )
      )
    })
  }, [catalog, catalogSearch, catalogCategory, roleLabel])

  const groupedCatalog = useMemo(
    () => groupPermissionsByCategory(filteredCatalog.map((entry) => entry.name)),
    [filteredCatalog],
  )
  const grantedByLookup = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const entry of catalog) {
      map.set(entry.name, entry.grantedByRoleNames)
    }
    return map
  }, [catalog])

  // The role currently open in the permission editor (rendered below the table).
  const editingRole = roles.find((role) => role.uuid === editingRoleUuid) ?? null
  // Groups whose expandable panels are open (rendered below the groups table).
  const editingRolesGroup = groups.find((group) => group.uuid === editingRolesUuid) ?? null
  const membersGroup = groups.find((group) => group.uuid === selectedGroupUuid) ?? null

  return (
    <>
      {/* ================= SECOND-LEVEL TABS ================= */}
      <PreferencesSegment>
        <Title>{t('adminGroups')}</Title>
        <Text>{t('adminGroupIntro')}</Text>
        <div className="border-border mt-3 overflow-x-auto border-b">
          <TabList state={subTab} className="flex min-w-max whitespace-nowrap">
            <Tab id="roles" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="accessibility" size="medium" />
              {t('adminGroupRoles')}
            </Tab>
            <Tab id="catalog" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="list-check" size="medium" />
              {t('adminGroupCatalog')}
            </Tab>
            <Tab id="effective" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="user-switch" size="medium" />
              {t('adminGroupEffective')}
            </Tab>
            <Tab id="groups" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="group" size="medium" />
              {t('adminGroupGroups')}
            </Tab>
            <Tab id="access-policies" className="inline-flex items-center gap-1.5 !text-xs">
              <Icon type="security" size="medium" />
              {t('policyTab')}
            </Tab>
          </TabList>
        </div>
      </PreferencesSegment>

      {/* ================= POLICIES TAB ================= */}
      <TabPanel state={subTab} id="access-policies">
        <AdminPoliciesTab
          application={application}
          noteIfForbidden={noteIfForbidden}
          groups={groups}
          roles={Array.from(new Set([...availableRoles, ...roles.map((role) => role.name)]))}
        />
      </TabPanel>

      {/* ================= ROLES TAB ================= */}
      <TabPanel state={subTab} id="roles">
        {/* ---- Roles table ---- */}
        <PreferencesSegment>
          <Title>{t('adminGroupRoles')}</Title>
          <Text>{t('adminGroupRolesIntro')}</Text>

          <div className="mt-3 flex items-center gap-2">
            <Button
              small
              label={t('adminUserDirectoryRefresh')}
              onClick={() => void Promise.all([loadRoles(), loadCatalog()])}
            />
          </div>

          {rolesLoading ? (
            <Spinner label={t('common:loading')} className="mt-3 h-5 w-5" />
          ) : roles.length === 0 ? (
            <Text className="mt-3">{t('adminGroupNoRoles')}</Text>
          ) : (
            <div className="border-border mt-3 overflow-auto rounded-md border">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr>
                    <th className="border-border bg-contrast border-b px-3 py-2 font-semibold">
                      {t('adminUserFilterRole')}
                    </th>
                    <th className="border-border bg-contrast border-b px-3 py-2 font-semibold">
                      {t('adminGroupPermissions')}
                    </th>
                    <th className="border-border bg-contrast border-b px-3 py-2 font-semibold">
                      {t('adminGroupHolders')}
                    </th>
                    <th className="border-border bg-contrast border-b px-3 py-2 text-end font-semibold">
                      {t('adminGroupActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {roles.map((role) => {
                    const isEditing = editingRoleUuid === role.uuid
                    const holderInfo = holders[role.uuid]
                    const internalName = role.internalName ?? internalRoleName(role.name)
                    const defaultDescription = role.isCustom ? '' : canonicalRoleDescription(internalName)
                    // Older servers can still return retired Full user wording.
                    const useFullUserDescription = internalName === 'FULL_USER' && role.isCustom !== true
                    const description =
                      !useFullUserDescription && role.description && role.description !== defaultDescription
                        ? role.description
                        : defaultDescription
                          ? t(roleDescriptionKeys[internalName], { defaultValue: defaultDescription })
                          : undefined
                    return (
                      <tr key={role.uuid} className={isEditing ? 'bg-info-backdrop' : ''}>
                        <td className="px-3 py-2.5">
                          <div className="flex min-w-0 flex-col">
                            <Subtitle>
                              {role.isCustom ? role.label || role.name : roleLabel(role.name, role.label)}
                            </Subtitle>
                            <Text className="text-passive-1 text-xs">{internalName}</Text>
                            {description && <Text className="text-passive-1 mt-0.5 text-xs">{description}</Text>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                          {t('adminGroupPermissionCount', { count: role.permissionNames.length })}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {holderInfo ? (
                            <span className="tabular-nums">
                              {t('adminGroupHolderCount', {
                                users: holderInfo.directUserCount,
                                groups: holderInfo.groups.length,
                              })}
                            </span>
                          ) : (
                            <span className="text-passive-1">…</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-end whitespace-nowrap">
                          <Button
                            small
                            label={isEditing ? t('common:close') : t('adminGroupEditPermissions')}
                            onClick={() => (isEditing ? setEditingRoleUuid(null) : beginEditingRole(role))}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Permission editor + role inspector for the role being edited. */}
          {editingRole &&
            (() => {
              const pickerOptions = permissionPickerOptions(permissionCatalogNames, draftPermissions)
              const visibleOptions = filterPermissionNames(pickerOptions, editorSearch)
              const groupedOptions = groupPermissionsByCategory(visibleOptions)
              const unchanged = permissionSetsEqual(draftPermissions, editingRole.permissionNames)
              const holderInfo = holders[editingRole.uuid]
              return (
                <div className="border-info mt-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Subtitle>
                      {t('adminGroupEditingRole', { role: roleLabel(editingRole.name, editingRole.label) })}{' '}
                      <span className="text-passive-1 text-xs font-normal">{editingRole.name}</span>
                    </Subtitle>
                    <Button small label={t('common:close')} onClick={() => setEditingRoleUuid(null)} />
                  </div>

                  {/* Role inspector: who has it (group chips) */}
                  {holderInfo && holderInfo.groups.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Text className="text-passive-1 text-xs">{t('adminGroupRoleGroups')}</Text>
                      {holderInfo.groups.map((group) => (
                        <Chip key={group.uuid} name={group.name} />
                      ))}
                    </div>
                  )}

                  <div className="border-border mt-3 rounded border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Text className="text-passive-1 text-xs">
                        {t('adminGroupEditorHelp', { count: draftPermissions.length })}
                        {!unchanged && <> · {t('adminGroupUnsaved')}</>}
                      </Text>
                      <LabeledInput
                        className={{ container: 'min-w-[180px]' }}
                        placeholder={t('adminGroupFilterPermissions')}
                        value={editorSearch}
                        onChange={setEditorSearch}
                      />
                    </div>
                    {groupedOptions.length === 0 ? (
                      <Text className="mt-2">{t('adminGroupNoMatching')}</Text>
                    ) : (
                      <div className="mt-2 flex flex-col gap-3">
                        {groupedOptions.map(({ category, permissions }) => {
                          const allSelected = permissions.every((p) => draftPermissions.includes(p))
                          return (
                            <div key={category}>
                              <div className="flex items-center gap-2">
                                <Text className="text-passive-1 text-xs font-semibold uppercase">
                                  {categoryLabel(category)}
                                </Text>
                                <button
                                  type="button"
                                  className="text-info cursor-pointer text-xs hover:underline"
                                  onClick={() =>
                                    setDraftPermissions((current) => {
                                      let next = current
                                      for (const permission of permissions) {
                                        next = togglePermissionName(next, permission, !allSelected)
                                      }
                                      return next
                                    })
                                  }
                                >
                                  {allSelected ? t('common:clear') : t('editor:selectAll')}
                                </button>
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {permissions.map((permission) => {
                                  const selected = draftPermissions.includes(permission)
                                  return (
                                    <ToggleChip
                                      key={permission}
                                      name={permission}
                                      selected={selected}
                                      onToggle={() =>
                                        setDraftPermissions((current) =>
                                          togglePermissionName(current, permission, !selected),
                                        )
                                      }
                                    />
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                    <div className="mt-3 flex items-center gap-2">
                      <Button
                        small
                        label={savingRole ? t('adminGroupSaving') : t('common:save')}
                        disabled={savingRole || unchanged}
                        onClick={() => void saveRolePermissions(editingRole)}
                      />
                      <Button small label={t('common:cancel')} onClick={() => setEditingRoleUuid(null)} />
                    </div>
                  </div>
                </div>
              )
            })()}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= PERMISSION CATALOG TAB ================= */}
      <TabPanel state={subTab} id="catalog">
        <PreferencesSegment>
          <Title>{t('adminGroupCatalog')}</Title>
          <Text>{t('adminGroupCatalogIntro')}</Text>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <LabeledInput
              className={{ container: 'min-w-[220px] flex-grow' }}
              placeholder={t('adminGroupSearchCatalog')}
              value={catalogSearch}
              onChange={setCatalogSearch}
            />
            <select
              className="border-border bg-default text-text rounded border px-2 py-1.5 text-sm"
              aria-label={t('adminGroupCategoryLabel')}
              value={catalogCategory}
              onChange={(event) => setCatalogCategory(event.target.value)}
            >
              <option value="">{t('adminGroupAllCategories', { count: catalog.length })}</option>
              {catalogCategories.map((category) => (
                <option key={category} value={category}>
                  {categoryLabel(category)}
                </option>
              ))}
            </select>
          </div>

          {catalogLoading ? (
            <Spinner label={t('common:loading')} className="mt-3 h-5 w-5" />
          ) : catalog.length === 0 ? (
            <Text className="mt-3">{t('adminGroupNoCatalog')}</Text>
          ) : groupedCatalog.length === 0 ? (
            <Text className="mt-3">{t('adminGroupNoMatching')}</Text>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {groupedCatalog.map(({ category, permissions }) => (
                <div key={category} className="border-border rounded-md border p-3">
                  <Subtitle>
                    {t('adminGroupCategoryCount', { category: categoryLabel(category), count: permissions.length })}
                  </Subtitle>
                  <div className="divide-border mt-2 divide-y">
                    {permissions.map((permission) => {
                      const grantedBy = grantedByLookup.get(permission) ?? []
                      return (
                        <div key={permission} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <Text className="min-w-0">{permission}</Text>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {grantedBy.length > 0 ? (
                              grantedBy.map((roleName) => (
                                <Chip key={roleName} name={roleLabel(roleName)} title={internalRoleName(roleName)} />
                              ))
                            ) : (
                              <Text className="text-passive-1 text-xs italic">{t('adminGroupNotGranted')}</Text>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>

      {/* ================= EFFECTIVE PERMISSIONS TAB ================= */}
      <TabPanel state={subTab} id="effective">
        <PreferencesSegment>
          <Title>{t('adminGroupSimulator')}</Title>
          <Text>{t('adminGroupSimulatorIntro')}</Text>

          <div className="border-border mt-3 rounded-md border p-3">
            <Subtitle>{t('adminGroupResolve')}</Subtitle>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {groupRolePickerBase.map((roleName) => (
                <ToggleChip
                  key={roleName}
                  name={roleLabel(roleName)}
                  title={internalRoleName(roleName)}
                  selected={simRoles.includes(roleName)}
                  onToggle={() => toggleSimRole(roleName)}
                />
              ))}
            </div>
            {simLoading ? (
              <Spinner label={t('common:loading')} className="mt-3 h-5 w-5" />
            ) : simResult ? (
              <div className="mt-3">
                <Text className="text-passive-1 text-xs">
                  {t('adminGroupResolvedCounts', {
                    permissions: simResult.effectivePermissionNames.length,
                    roles: simResult.roleNames.length,
                  })}
                  {simResult.unknownRoleNames.length > 0 && (
                    <> · {t('adminGroupUnknownRoles', { roles: formatNames.format(simResult.unknownRoleNames) })}</>
                  )}
                </Text>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {simResult.effectivePermissionNames.map((permission) => (
                    <Chip key={permission} name={permission} />
                  ))}
                </div>
              </div>
            ) : (
              <Text className="text-passive-1 mt-2 text-xs italic">{t('adminGroupPickRoles')}</Text>
            )}
          </div>

          <div className="border-border mt-3 rounded-md border p-3">
            <Subtitle>{t('adminGroupTestUser')}</Subtitle>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <LabeledInput
                label={t('account:email')}
                className={{ container: 'min-w-[220px] flex-grow' }}
                placeholder="user@example.com"
                type="email"
                value={testEmail}
                onChange={setTestEmail}
                onEnter={() => void testUser()}
              />
              <Button
                loading={testLoading}
                label={testLoading ? t('adminGroupTesting') : t('adminGroupTestUser')}
                disabled={testLoading}
                onClick={() => void testUser()}
              />
            </div>
            {testResult && (
              <div className="mt-3 flex flex-col gap-2">
                <div>
                  <Text className="text-passive-1 text-xs font-semibold uppercase">{t('adminGroupDirectRoles')}</Text>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {testResult.directRoleNames.length > 0 ? (
                      testResult.directRoleNames.map((roleName) => (
                        <Chip key={roleName} name={roleLabel(roleName)} title={internalRoleName(roleName)} />
                      ))
                    ) : (
                      <Text className="text-passive-1 text-xs italic">{t('adminGroupNoRolesAssigned')}</Text>
                    )}
                  </div>
                </div>
                <div>
                  <Text className="text-passive-1 text-xs font-semibold uppercase">
                    {t('adminGroupConferredRoles')}
                  </Text>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {testResult.groupRoleNames.length > 0 ? (
                      testResult.groupRoleNames.map((roleName) => (
                        <Chip key={roleName} name={roleLabel(roleName)} title={internalRoleName(roleName)} />
                      ))
                    ) : (
                      <Text className="text-passive-1 text-xs italic">{t('adminGroupNoRolesAssigned')}</Text>
                    )}
                  </div>
                </div>
                <div>
                  <Text className="text-passive-1 text-xs font-semibold uppercase">
                    {t('adminGroupEffectiveCount', { count: testResult.effectivePermissionNames.length })}
                  </Text>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {testResult.effectivePermissionNames.map((permission) => (
                      <Chip key={permission} name={permission} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </PreferencesSegment>
      </TabPanel>

      {/* ================= GROUPS TAB ================= */}
      <TabPanel state={subTab} id="groups">
        <PreferencesSegment>
          <Title>{t('adminGroupGroups')}</Title>
          <Text>{t('adminGroupGroupsIntro')}</Text>

          <div className="border-border mt-3 rounded-md border p-3">
            <Subtitle>{t('adminGroupCreate')}</Subtitle>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <LabeledInput
                className={{ container: 'min-w-[220px] flex-grow' }}
                placeholder={t('adminGroupName')}
                value={newGroupName}
                onChange={setNewGroupName}
                onEnter={() => void createGroup()}
              />
              <LabeledInput
                className={{ container: 'min-w-[220px] flex-grow' }}
                placeholder={t('adminGroupDescription')}
                value={newGroupDescription}
                onChange={setNewGroupDescription}
                onEnter={() => void createGroup()}
              />
              <Button
                label={t('adminGroupCreate')}
                onClick={() => void createGroup()}
                disabled={creatingGroup || newGroupName.trim() === ''}
              />
            </div>
            {groupRolePickerBase.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <Text className="text-passive-1 me-1 text-xs">{t('adminGroupConferredRoles')}</Text>
                {groupRolePickerBase.map((roleName) => (
                  <ToggleChip
                    key={roleName}
                    name={roleLabel(roleName)}
                    title={internalRoleName(roleName)}
                    selected={newGroupRoles.includes(roleName)}
                    onToggle={() =>
                      setNewGroupRoles((current) => toggleRoleName(current, roleName, !current.includes(roleName)))
                    }
                  />
                ))}
              </div>
            )}
          </div>

          <HorizontalSeparator classes="my-4" />

          {groupsLoading ? (
            <Spinner label={t('common:loading')} className="h-5 w-5" />
          ) : groups.length === 0 ? (
            <Text>{t('adminGroupEmpty')}</Text>
          ) : (
            <div className="border-border overflow-auto rounded-md border">
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr>
                    <th className="border-border bg-contrast border-b px-3 py-2 font-semibold">
                      {t('adminGroupGroup')}
                    </th>
                    <th className="border-border bg-contrast border-b px-3 py-2 font-semibold">
                      {t('adminGroupConferredRoles')}
                    </th>
                    <th className="border-border bg-contrast border-b px-3 py-2 text-end font-semibold">
                      {t('adminGroupActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {groups.map((group) => {
                    const isEditingRoles = editingRolesUuid === group.uuid
                    const isShowingMembers = selectedGroupUuid === group.uuid
                    return (
                      <tr key={group.uuid} className={isEditingRoles || isShowingMembers ? 'bg-info-backdrop' : ''}>
                        <td className="px-3 py-2.5">
                          <div className="flex min-w-0 flex-col">
                            <Subtitle>{group.name}</Subtitle>
                            {group.description && <Text className="text-passive-1">{group.description}</Text>}
                            <Text className="text-passive-1 mt-0.5 text-xs">{group.uuid}</Text>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {group.roleNames.length > 0 ? (
                              group.roleNames.map((roleName) => (
                                <Chip key={roleName} name={roleLabel(roleName)} title={internalRoleName(roleName)} />
                              ))
                            ) : (
                              <Text className="text-passive-1 text-xs italic">{t('adminGroupNoRolesAssigned')}</Text>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              small
                              label={isEditingRoles ? t('common:done') : t('adminGroupEditRoles')}
                              onClick={() => setEditingRolesUuid(isEditingRoles ? null : group.uuid)}
                            />
                            <Button
                              small
                              label={isShowingMembers ? t('adminGroupHideMembers') : t('adminGroupMembers')}
                              onClick={() => {
                                if (isShowingMembers) {
                                  setSelectedGroupUuid(null)
                                } else {
                                  void loadGroupMembers(group.uuid)
                                }
                              }}
                            />
                            <Button
                              small
                              colorStyle="danger"
                              label={t('common:delete')}
                              onClick={() => void deleteGroup(group)}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Edit-roles panel for the group whose roles are being edited. */}
          {editingRolesGroup &&
            (() => {
              const pickerOptions = rolePickerOptions(groupRolePickerBase, editingRolesGroup.roleNames)
              return (
                <div className="border-info mt-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Subtitle>{t('adminGroupRolesFor', { group: editingRolesGroup.name })}</Subtitle>
                    <Button small label={t('common:done')} onClick={() => setEditingRolesUuid(null)} />
                  </div>
                  <Text className="text-passive-1 mt-1 text-xs">{t('adminGroupGroupRolesHelp')}</Text>
                  {pickerOptions.length === 0 ? (
                    <Text className="mt-2">{t('adminGroupNoRoles')}</Text>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {pickerOptions.map((roleName) => {
                        const conferred = editingRolesGroup.roleNames.includes(roleName)
                        return (
                          <ToggleChip
                            key={roleName}
                            name={roleLabel(roleName)}
                            title={internalRoleName(roleName)}
                            selected={conferred}
                            onToggle={() => void toggleGroupRole(editingRolesGroup, roleName, !conferred)}
                          />
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })()}

          {/* Members panel for the group whose members are shown. */}
          {membersGroup && (
            <div className="border-info mt-3 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Subtitle>
                  {membersLoading
                    ? t('adminGroupMembersOf', { group: membersGroup.name })
                    : t('adminGroupMembersOfCount', { group: membersGroup.name, count: groupMembers.length })}
                </Subtitle>
                <Button small label={t('adminGroupHideMembers')} onClick={() => setSelectedGroupUuid(null)} />
              </div>
              {membersLoading ? (
                <Spinner label={t('common:loading')} className="mt-2 h-5 w-5" />
              ) : (
                <>
                  {groupMembers.length === 0 ? (
                    <Text className="text-passive-1 mt-2 italic">{t('adminGroupNoMembers')}</Text>
                  ) : (
                    <div className="divide-border mt-2 divide-y">
                      {groupMembers.map((member) => (
                        <div key={member.uuid} className="flex items-center justify-between gap-2 py-1.5">
                          <Text>{member.email ?? member.uuid}</Text>
                          <Button small label={t('common:remove')} onClick={() => void removeMember(member.uuid)} />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    <LabeledInput
                      className={{ container: 'flex-grow' }}
                      placeholder={t('adminGroupMemberUuid')}
                      value={newMemberUuid}
                      onChange={setNewMemberUuid}
                      onEnter={() => void addMember()}
                    />
                    <Button small label={t('common:add')} onClick={() => void addMember()} />
                  </div>
                </>
              )}
            </div>
          )}
        </PreferencesSegment>
      </TabPanel>
    </>
  )
}

export default AdminGroupsTab
