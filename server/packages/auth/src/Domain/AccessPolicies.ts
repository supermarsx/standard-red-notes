import { type AccessPolicy, resolveAccessPolicies, RoleName, Uuid } from '@standardrednotes/domain-core'
import type { GroupRepositoryInterface } from './Group/GroupRepositoryInterface'
import type { User } from './User/User'
import type { UserRepositoryInterface } from './User/UserRepositoryInterface'

export type ReadPolicies = () => Promise<AccessPolicy[] | null>
export type McpAllowed = (uuid: string, knownUser?: User) => Promise<boolean>

// Keep group identifiers and role names from the same read. A failed read is
// distinct from the user having no groups, including for inherited role rules.
export async function accessGroups(uuid: string, repository?: GroupRepositoryInterface) {
  if (!repository) {
    return undefined
  }
  try {
    const groups = await repository.findByUserUuid(Uuid.create(uuid).getValue())
    return {
      ids: groups.map((group) => group.id.toString()),
      roles: groups.flatMap((group) => group.props.roleNames),
    }
  } catch {
    return undefined
  }
}

const unavailable = {
  deny: ['ai', 'collaboration', 'liveSync', 'workflows', 'caldav', 'davBridge', 'ocr', 'mcp'],
  limits: {},
}

export function effectiveRestrictions(
  policies: AccessPolicy[] | null,
  user: User,
  groups: Awaited<ReturnType<typeof accessGroups>>,
  roles: string[],
): Pick<ReturnType<typeof resolveAccessPolicies>, 'deny' | 'limits'> {
  if (policies?.length === 0) {
    return { deny: [], limits: {} }
  }
  if (!policies || (!groups && policies.some((p) => p.enabled && (p.groups.length || p.roles.length)))) {
    return unavailable
  }
  return resolveAccessPolicies(policies, { userUuid: user.uuid, email: user.email, groups: groups?.ids ?? [], roles })
}

/** Credential endpoints run before a cross-service token exists. */
export function mcpAccessCheck(
  read: ReadPolicies,
  users: UserRepositoryInterface,
  repository: GroupRepositoryInterface,
): McpAllowed {
  return async (uuid, knownUser) => {
    try {
      const policies = await read()
      if (!policies) {
        return false
      }
      if (!policies.some((p) => p.enabled && (p.deny.includes('mcp') || p.groups.length || p.roles.length))) {
        return true
      }
      const user = knownUser ?? (await users.findOneByUuid(Uuid.create(uuid).getValue()))
      if (!user || user.uuid !== uuid) {
        return false
      }
      const groups = await accessGroups(uuid, repository)
      const roles = [RoleName.NAMES.FullUser, ...(await user.roles).map((role) => role.name), ...(groups?.roles ?? [])]
      return !effectiveRestrictions(policies, user, groups, roles).deny.includes('mcp')
    } catch {
      return false
    }
  }
}
