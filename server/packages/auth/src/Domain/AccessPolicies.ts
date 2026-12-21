import { type AccessPolicy, resolveAccessPolicies, RoleName, Uuid } from '@standardrednotes/domain-core'
import type { GroupRepositoryInterface } from './Group/GroupRepositoryInterface'
import type { User } from './User/User'
import type { UserRepositoryInterface } from './User/UserRepositoryInterface'
import { scimAllows, AuthentikDirectory } from '../Infra/FS/AuthentikDirectory'

export type ReadPolicies = () => Promise<AccessPolicy[] | null>
export type McpAllowed = (uuid: string, knownUser?: User, credential?: { createdAt: Date }) => Promise<boolean>

export async function checkMcpAccess(check: McpAllowed | undefined, ...args: Parameters<McpAllowed>): Promise<boolean> {
  return check ? check(...args) : !new AuthentikDirectory().enforced
}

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
  directoryGroups: string[] = [],
): Pick<ReturnType<typeof resolveAccessPolicies>, 'deny' | 'limits'> {
  if (policies?.length === 0) {
    return { deny: [], limits: {} }
  }
  if (!policies || (!groups && policies.some((p) => p.enabled && (p.groups.length || p.roles.length)))) {
    return unavailable
  }
  return resolveAccessPolicies(policies, {
    userUuid: user.uuid,
    email: user.email,
    groups: [...(groups?.ids ?? []), ...directoryGroups],
    roles,
  })
}

/** Credential endpoints run before a cross-service token exists. */
export function mcpAccessCheck(
  read: ReadPolicies,
  users: UserRepositoryInterface,
  repository: GroupRepositoryInterface,
  directory = new AuthentikDirectory(),
): McpAllowed {
  return async (uuid, knownUser, credential) => {
    try {
      const policies = await read()
      if (!policies) {
        return false
      }
      const needsPolicies = policies.some(
        (p) => p.enabled && (p.deny.includes('mcp') || p.groups.length || p.roles.length),
      )
      if (!needsPolicies && !directory.enforced) {
        return true
      }
      const user = knownUser ?? (await users.findOneByUuid(Uuid.create(uuid).getValue()))
      if (!user || user.uuid !== uuid) {
        return false
      }
      const member = await directory.member(user.email)
      if (member === null || (member && !member.active) || (credential && !scimAllows(member, credential.createdAt))) {
        return false
      }
      if (!needsPolicies) {
        return true
      }
      const groups = await accessGroups(uuid, repository)
      const roles = [RoleName.NAMES.FullUser, ...(await user.roles).map((role) => role.name), ...(groups?.roles ?? [])]
      return !effectiveRestrictions(policies, user, groups, roles, member?.groups).deny.includes('mcp')
    } catch {
      return false
    }
  }
}
